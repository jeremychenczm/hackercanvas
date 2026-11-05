"""Check that every YouTube video in the course data still plays in an embed.

    python -I pipeline/check_videos.py          # report only
    python -I pipeline/check_videos.py --fix    # also drop unavailable videos from lectures
    python -I pipeline/check_videos.py --fix <course-id> ...   # just these courses

Uses videos.list (1 quota unit per 50 ids).
- Unavailable (not returned = deleted, or private): --fix removes it from the lecture.
- Not embeddable (the uploader turned off playing on other sites, e.g. Stanford Online):
  --fix sets the lecture's "embed": false, so the page opens it on YouTube instead.
Only these decisions are stored; no API metadata goes into the course files
(YouTube's API terms forbid redistributing it). Run it again from time to time.
"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"


def key():
    for line in (ROOT / ".env").read_text("utf-8").splitlines():
        if line.startswith("YOUTUBE_API_KEY="):
            return line.split("=", 1)[1].strip()
    sys.exit("no YOUTUBE_API_KEY in .env")


def main():
    k, fix = key(), "--fix" in sys.argv
    only = {a for a in sys.argv[1:] if not a.startswith("--")}  # course ids; none = every course
    files = sorted(p for p in COURSES.glob("*.json") if not only or p.stem in only)
    where = {}
    for p in files:
        c = json.loads(p.read_text("utf-8"))
        for lid, l in c["lectures"].items():
            for v in [l.get("youtube")] + (l.get("videoParts") or []):
                if v:
                    where.setdefault(v, []).append((p, lid))
    ids, ok, no_embed = list(where), set(), set()
    for i in range(0, len(ids), 50):
        q = urllib.parse.urlencode({"part": "status", "id": ",".join(ids[i:i + 50]), "maxResults": 50, "key": k})
        with urllib.request.urlopen(f"https://www.googleapis.com/youtube/v3/videos?{q}", timeout=40) as r:
            for it in json.load(r).get("items", []):
                st = it.get("status", {})
                if st.get("privacyStatus") in ("public", "unlisted"):
                    ok.add(it["id"])
                    if st.get("embeddable") is False:
                        no_embed.add(it["id"])
    bad = [v for v in ids if v not in ok]
    print(f"{len(ids)} videos checked: {len(bad)} unavailable, {len(no_embed)} playable only on YouTube")
    for v in bad:
        print(f"  {v}  in " + ", ".join(f"{p.stem}/{lid}" for p, lid in where[v]))
    if fix:
        badset = set(bad)
        for p in files:
            c = json.loads(p.read_text("utf-8"))
            for l in c["lectures"].values():
                parts = [x for x in [l.get("youtube")] + (l.get("videoParts") or []) if x and x not in badset]
                if parts != [x for x in [l.get("youtube")] + (l.get("videoParts") or []) if x]:
                    l["youtube"], l["videoParts"] = (parts[0], parts[1:]) if parts else (None, [])
                    if not parts:
                        l["videoTerm"] = None
                if l.get("youtube"):
                    l["embed"] = l["youtube"] not in no_embed
                else:
                    l.pop("embed", None)
            p.write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")
        print("course files updated; run build_catalog.py")


if __name__ == "__main__":
    main()
