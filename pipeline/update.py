"""Refresh the site's data on this computer (never on the server), then list what needs judgment.

    python -I pipeline/update.py              # fetch new data, rebuild, validate, print the to-do list
    python -I pipeline/update.py --rebuild    # only rebuild + validate (after the to-dos are handled)

The whole procedure, including the to-dos and the upload, is in pipeline/UPDATE.md.

Steps that need no judgment:
  1. HN: new comments for every course (fetch_hn.py --new, by date), then sample_mentions.py.
  2. YouTube: refresh every course playlist (fetch_youtube.py), then check_videos.py --fix
     (drops deleted videos, marks ones whose uploader turned off embedding).
  3. Course pages: for courses in this year's terms, download the schedule page (sourceUrl)
     to memory and compare it with the cached copy. The cache is not touched, so the
     validator's evidence stays as it was until a page is re-fetched on purpose.
  4. Rebuild: build_reviews, build_related, build_catalog, build_graph, build_embeddings.
  5. validate_course.py --all.
To-dos printed at the end (and saved to pipeline/cache/update-report.json):
  - comments to label, per course;
  - playlist videos that appeared since the last update and sit on no lecture;
  - course pages whose content changed.
"""
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PIPE = ROOT / "pipeline"
COURSES = ROOT / "data" / "courses"
PAGES = PIPE / "cache" / "pages"
STATE = PIPE / "cache" / "update-state.json"
REPORT = PIPE / "cache" / "update-report.json"
STUDY = ROOT / "data" / "study"
VENV_PY = next((p for p in (ROOT / ".venv" / "Scripts" / "python.exe", ROOT / ".venv" / "bin" / "python") if p.exists()), None)

sys.path.insert(0, str(PIPE))
import fetch  # noqa: E402  (reuse its user agent and charset handling)


sys.stdout.reconfigure(errors="replace")  # a GBK console can't print everything the child scripts output


def run(script, *args, python=None, show=3):
    cmd = [str(python or sys.executable), "-I", str(PIPE / script), *args]
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = (r.stdout or "") + (r.stderr or "")
    tail = [l for l in out.strip().splitlines() if l.strip()][-show:] if show else []
    print(f"  {script} {' '.join(args)}".rstrip() + ("" if r.returncode == 0 else f"  (exit {r.returncode})"))
    for line in tail:
        print(f"    {line}")
    return r.returncode, out


def in_progress(c, year):
    return bool(re.search(rf"\b{year}\b", str(c.get("term") or "")))


def cached_copy(cid, url):
    index = PAGES / cid / "_sources.json"
    if not index.exists():
        return None
    for name, meta in json.loads(index.read_text("utf-8")).items():
        if meta.get("url") == url and (PAGES / cid / name).exists():
            return (PAGES / cid / name).read_bytes()
    return None


def digest(body: bytes) -> str:
    text = re.sub(rb"\s+", b" ", body)  # whitespace-only edits don't count
    return hashlib.sha1(text).hexdigest()


def changed_pages(courses):
    out = []
    year = dt.date.today().year
    for c in courses:
        url = c.get("sourceUrl") or ""
        if not in_progress(c, year) or not url.startswith("http") or "youtube.com" in url:
            continue
        old = cached_copy(c["id"], url)
        if old is None:
            continue
        try:
            req = urllib.request.Request(url, headers={"User-Agent": fetch.UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                new = fetch.to_utf8(r.read(fetch.MAX_BYTES), (r.headers.get("Content-Type") or "").lower())
        except Exception as e:  # report, don't stop the update
            out.append({"course": c["id"], "url": url, "change": f"could not fetch ({type(e).__name__})"})
            continue
        if digest(new) != digest(old):
            out.append({"course": c["id"], "url": url, "change": "content changed since it was cached"})
    return out


def missing_plans():
    """Courses with a study guide whose lectures gained a YouTube video and slides but have no plan yet."""
    todo = []
    for path in sorted(STUDY.glob("*.json")):
        plans = json.loads(path.read_text("utf-8"))["lectures"]
        course = json.loads((COURSES / path.name).read_text("utf-8"))
        lids = [lid for lid, l in course["lectures"].items() if l.get("youtube") and l.get("slides") and lid not in plans]
        if lids:
            todo.append({"course": path.stem, "lectures": lids})
    return todo


def new_playlist_videos(courses, state):
    """Playlist videos not seen at the last update and not on any lecture."""
    todo, seen_now = [], {}
    for c in courses:
        list_id = (c.get("video") or {}).get("playlist")
        f = PAGES / c["id"] / f"youtube-playlist-{list_id}.json"
        if not list_id or not f.exists():
            continue
        items = json.loads(f.read_text("utf-8"))
        items = items.get("items", items) if isinstance(items, dict) else items
        ids = [it["videoId"] for it in items if it.get("videoId")]
        seen_now[c["id"]] = ids
        on_lectures = {v for l in c["lectures"].values() for v in [l.get("youtube"), *(l.get("videoParts") or [])] if v}
        known = set(state.get(c["id"], []))  # a playlist new to the state: only videos already on lectures count as known
        fresh = [it for it in items if it.get("videoId") not in known and it.get("videoId") not in on_lectures]
        if fresh:
            todo.append({"course": c["id"], "playlist": list_id,
                         "videos": [{"position": it.get("position"), "id": it["videoId"], "title": it.get("title")} for it in fresh]})
    return todo, seen_now


def main():
    rebuild_only = "--rebuild" in sys.argv
    courses = [json.loads(p.read_text("utf-8")) for p in sorted(COURSES.glob("*.json"))]
    report = {"date": dt.date.today().isoformat(), "label": [], "videos": [], "pages": [], "study": [], "errors": []}
    if not rebuild_only:
        print("1. Hacker News")
        run("fetch_hn.py", "--new", show=0)
        code, out = run("sample_mentions.py", show=1)
        for m in re.finditer(r"^(\S+)\s+mentions=.*new_to_label=\s*(\d+)", out, re.M):
            if int(m.group(2)):
                report["label"].append({"course": m.group(1), "comments": int(m.group(2))})
        print("2. YouTube")
        code, _ = run("fetch_youtube.py", show=0)
        if code:
            report["errors"].append("fetch_youtube.py failed (quota or network?)")
        run("check_videos.py", "--fix", show=2)
        state = json.loads(STATE.read_text("utf-8")) if STATE.exists() else {}
        report["videos"], seen = new_playlist_videos(courses, state)
        STATE.write_text(json.dumps({**state, **seen}, indent=1), "utf-8")
        print("3. Course pages in this year's terms")
        report["pages"] = changed_pages(courses)
        print(f"  {len(report['pages'])} changed or unreachable")
    print("4. Rebuild")
    for script in ("build_reviews.py", "build_related.py", "build_catalog.py", "build_graph.py"):
        run(script, show=1)
    if VENV_PY:
        run("build_embeddings.py", python=VENV_PY, show=1)
    else:
        report["errors"].append("no .venv: search index not rebuilt (pip install -r requirements.txt into .venv)")
    print("5. Validate")
    code, out = run("validate_course.py", "--all", show=0)
    bad = [l for l in out.splitlines() if l and not l.startswith("OK")]
    if code:
        report["errors"].append("validation failed")
    for line in bad[:20]:
        print(f"    {line}")
    if any(STUDY.glob("*.json")):
        code, out = run("validate_study.py", "--all", show=0)
        if code:
            report["errors"].append("study guide validation failed")
            for line in [l for l in out.splitlines() if l and not l.startswith("OK")][:20]:
                print(f"    {line}")
        report["study"] = missing_plans()
    diff = subprocess.run(["git", "diff", "--shortstat", "--", "data"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1), "utf-8")

    print("\n== To-do (needs judgment, see pipeline/UPDATE.md) ==")
    for x in report["label"]:
        print(f"  label   {x['course']}: {x['comments']} comments")
    for x in report["videos"]:
        print(f"  videos  {x['course']}: {len(x['videos'])} new in playlist {x['playlist']}")
        for v in x["videos"][:8]:
            print(f"            #{v['position']} {v['id']} {v['title']}")
    for x in report["pages"]:
        print(f"  page    {x['course']}: {x['change']}  {x['url']}")
    for x in report["study"]:
        print(f"  study   {x['course']}: no plan yet for {' '.join(x['lectures'])} (video and slides are up)")
    for e in report["errors"]:
        print(f"  ERROR   {e}")
    if not any(report[k] for k in ("label", "videos", "pages", "study", "errors")):
        print("  nothing")
    print(f"\ndata/ changes so far: {diff or 'none'}")
    sys.exit(1 if report["errors"] else 0)


if __name__ == "__main__":
    main()
