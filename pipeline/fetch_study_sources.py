"""Gather what a study plan is written from: the video's transcript and chapters, and the slides' text.

    .venv/Scripts/python.exe -I pipeline/fetch_study_sources.py <course-id> [<lecture-id> ...]
    .venv/Scripts/python.exe -I pipeline/fetch_study_sources.py <course-id> --clean   # delete the PDFs only

Writes to pipeline/cache/study/<course-id>/ (git-ignored; nothing here is published):
  <lid>.transcript.txt  the YouTube captions, one line per ~20 s: "[h:mm:ss] text"
  <lid>.chapters.txt    the video's chapter list from its description, if it has one
  <lid>.slides.txt      the slides' text, page by page: "=== p.12 ===" markers
  <lid>.slides.pdf      the slides themselves, to look at diagram pages; --clean deletes them
  <lid>.meta.json       video id, duration (s), slide page count, caption language

Lectures with no YouTube video or no PDF slides get whatever exists. Transcripts need the
youtube-transcript-api package in .venv; chapters and durations use the YouTube Data API key in .env.
"""
import json
import os
import re
import shutil
import ssl
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
OUT = ROOT / "pipeline" / "cache" / "study"
GIT_CA = Path(r"C:\Develop\Git\mingw64\etc\ssl\certs\ca-bundle.crt")  # web.stanford.edu chains to roots Windows lacks
PDFTOTEXT = shutil.which("pdftotext") or r"C:\Develop\Git\mingw64\bin\pdftotext.exe"  # ships with Git for Windows


def ssl_context():
    ca = os.environ.get("SSL_CERT_FILE") or (str(GIT_CA) if GIT_CA.exists() else None)
    return ssl.create_default_context(cafile=ca) if ca else ssl.create_default_context()


def get(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (HackerCanvas study pipeline)"})
    with urllib.request.urlopen(req, timeout=timeout, context=ssl_context()) as r:
        return r.read()


def api_key():
    key = os.environ.get("YOUTUBE_API_KEY", "")
    env = ROOT / ".env"
    if not key and env.exists():
        for line in env.read_text("utf-8").splitlines():
            if line.startswith("YOUTUBE_API_KEY="):
                key = line.split("=", 1)[1].strip()
    return key


def iso_duration(s):
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s or "")
    if not m:
        return None
    d, h, mi, se = (int(x or 0) for x in m.groups())
    return ((d * 24 + h) * 60 + mi) * 60 + se


def hms(t):
    t = int(t)
    return f"{t // 3600}:{t // 60 % 60:02d}:{t % 60:02d}"


def chapters_from(description):
    """YouTube chapters: lines that start with a timestamp, the first one at 0:00."""
    out = []
    for line in (description or "").splitlines():
        m = re.match(r"\s*\(?((?:\d+:)?\d{1,2}:\d{2})\)?\s*[-–—:]?\s*(.+)", line)
        if m:
            parts = [int(x) for x in m.group(1).split(":")]
            secs = parts[-1] + 60 * parts[-2] + (3600 * parts[-3] if len(parts) == 3 else 0)
            out.append((secs, m.group(2).strip()))
    return out if len(out) >= 3 and out[0][0] == 0 else []


def video_info(vid):
    key = api_key()
    if not key:
        return None, []
    q = urllib.parse.urlencode({"part": "snippet,contentDetails", "id": vid, "key": key})
    data = json.loads(get(f"https://www.googleapis.com/youtube/v3/videos?{q}"))
    if not data.get("items"):
        return None, []
    it = data["items"][0]
    return iso_duration(it["contentDetails"]["duration"]), chapters_from(it["snippet"].get("description"))


def transcript(vid):
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
    except ImportError:
        return None, "youtube-transcript-api is not installed in .venv"
    api = YouTubeTranscriptApi()
    try:
        listing = api.list(vid)
        tracks = list(listing)
        manual = [t for t in tracks if not t.is_generated and t.language_code.startswith("en")]
        auto = [t for t in tracks if t.is_generated and t.language_code.startswith("en")]
        track = (manual or auto or tracks)[0]
        snippets = list(track.fetch())
    except Exception as e:  # no captions, blocked, private ...
        return None, f"{type(e).__name__}: {str(e).splitlines()[0][:160]}"
    lang = track.language_code + (" (auto)" if track.is_generated else "")
    return [(s.start, s.text.replace("\n", " ").strip()) for s in snippets if s.text.strip()], lang


def merge_lines(snips, every=20):
    lines, start, buf = [], None, []
    for t, text in snips:
        if start is None:
            start = t
        buf.append(text)
        if t - start >= every:
            lines.append(f"[{hms(start)}] {' '.join(buf)}")
            start, buf = None, []
    if buf:
        lines.append(f"[{hms(start)}] {' '.join(buf)}")
    return "\n".join(lines) + "\n"


def slides(url, dest_pdf):
    if not url or not re.search(r"\.pdf($|[?#])", url, re.I):
        return None, "slides are not a PDF"
    if not dest_pdf.exists():
        dest_pdf.write_bytes(get(url, timeout=180))
    txt = subprocess.run([PDFTOTEXT, "-layout", str(dest_pdf), "-"], capture_output=True)
    if txt.returncode:
        return None, "pdftotext failed: " + txt.stderr.decode("utf-8", "replace")[:160]
    pages = txt.stdout.decode("utf-8", "replace").split("\f")
    if pages and not pages[-1].strip():
        pages = pages[:-1]
    squeeze = lambda p: re.sub(r"[ \t]+", " ", p).strip()
    body = "".join(f"=== p.{i} ===\n{squeeze(p)}\n" for i, p in enumerate(pages, 1))
    return (len(pages), body), None


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    cid, rest = args[0], args[1:]
    out = OUT / cid
    if rest == ["--clean"]:
        n = 0
        for p in out.glob("*.slides.pdf"):
            p.unlink()
            n += 1
        print(f"{cid}: deleted {n} PDFs")
        return
    course = json.loads((COURSES / f"{cid}.json").read_text("utf-8"))
    lids = rest or [i["id"] for m in course["modules"] for i in m["items"] if i.get("type") == "lecture"]
    out.mkdir(parents=True, exist_ok=True)
    for lid in lids:
        l = course["lectures"][lid]
        meta, notes = {"lecture": lid, "title": l["title"], "youtube": l.get("youtube"), "slides": l.get("slides")}, []
        if l.get("videoParts"):
            notes.append("multi-part video: only part 1 is used")
        if l.get("youtube"):
            dur, chapters = video_info(l["youtube"])
            meta["duration"] = dur
            if chapters:
                (out / f"{lid}.chapters.txt").write_text("".join(f"[{hms(t)}] {name}\n" for t, name in chapters), "utf-8")
                meta["chapters"] = len(chapters)
            snips, lang = transcript(l["youtube"])
            if snips:
                (out / f"{lid}.transcript.txt").write_text(merge_lines(snips), "utf-8")
                meta["captions"] = lang
                meta["words"] = sum(len(t.split()) for _, t in snips)
            else:
                notes.append(f"no transcript ({lang})")
        else:
            notes.append("no YouTube video")
        if l.get("slides"):
            try:
                res, err = slides(l["slides"], out / f"{lid}.slides.pdf")
            except Exception as e:
                res, err = None, f"download failed: {type(e).__name__}"
            if res:
                meta["pages"], body = res
                (out / f"{lid}.slides.txt").write_text(body, "utf-8")
            else:
                notes.append(err)
        else:
            notes.append("no slides")
        meta["notes"] = notes
        (out / f"{lid}.meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), "utf-8")
        print(f"{cid} {lid}: {hms(meta['duration']) if meta.get('duration') else '-'} video, "
              f"{meta.get('chapters', 0)} chapters, {meta.get('words', 0)} transcript words, "
              f"{meta.get('pages', 0)} slide pages" + (f"  ({'; '.join(notes)})" if notes else ""))


if __name__ == "__main__":
    main()
