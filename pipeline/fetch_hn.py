"""Collect Hacker News comments that name each course, via the public HN Algolia API.

    python -I pipeline/fetch_hn.py                 # every course without cached comments
    python -I pipeline/fetch_hn.py <id> [<id> ...]  # just these
    python -I pipeline/fetch_hn.py --refresh ...    # fetch again even if cached
    python -I pipeline/fetch_hn.py --new [<id> ...] # only comments newer than the cache, merged in
                                                    # (by date, so busy courses miss nothing; for weekly updates)

Search terms come from each course file: "hnAliases" (what people type) and
"hnMatch" (a regex the comment text must match, to drop fuzzy search hits).

Writes pipeline/cache/hn/<id>.json (all matches) and <id>.batch.json (the
comments to label: 100+ characters, newest first, at most 220).
"""
import datetime as dt
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "cache" / "hn"
COURSES = ROOT / "data" / "courses"
API = "https://hn.algolia.com/api/v1/search"
API_BY_DATE = "https://hn.algolia.com/api/v1/search_by_date"
UA = "HackerCanvas course index (personal project)"
BATCH_MIN_CHARS, BATCH_MAX = 100, 220


def clean(raw: str) -> str:
    s = re.sub(r"<p>", "\n\n", raw or "")
    s = re.sub(r"<[^>]+>", "", s)
    return html.unescape(s).strip()


def search(query: str, page: int, since: int = 0):
    params = {"query": query, "tags": "comment", "hitsPerPage": 100, "page": page}
    if since:  # newest first, only after this unix time
        params["numericFilters"] = f"created_at_i>{since}"
    req = urllib.request.Request(f"{API_BY_DATE if since else API}?{urllib.parse.urlencode(params)}", headers={"User-Agent": UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 + attempt * 3)
    return {"hits": [], "nbPages": 0}


def collect(aliases, pattern, max_pages=5, since=0):
    rx = re.compile(pattern, re.I)
    found = {}
    for alias in aliases:
        q = f'"{alias}"' if " " in alias else alias
        for page in range(max_pages):
            data = search(q, page, since)
            for h in data["hits"]:
                text = clean(h.get("comment_text"))
                if not rx.search(text):
                    continue
                found[h["objectID"]] = {
                    "id": h["objectID"], "author": h.get("author"), "date": (h.get("created_at") or "")[:10],
                    "story": h.get("story_title"), "storyId": h.get("story_id"),
                    "url": f"https://news.ycombinator.com/item?id={h['objectID']}", "text": text,
                }
            if page + 1 >= data.get("nbPages", 0):
                break
            time.sleep(0.3)
    return sorted(found.values(), key=lambda c: c["date"], reverse=True)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    refresh = "--refresh" in sys.argv
    new_only = "--new" in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    ids = args or sorted(p.stem for p in COURSES.glob("*.json"))
    for cid in ids:
        cached = OUT / f"{cid}.json"
        if not refresh and not new_only and cached.exists() and not args:
            continue
        c = json.loads((COURSES / f"{cid}.json").read_text("utf-8"))
        aliases = c.get("hnAliases") or []
        pattern = c.get("hnMatch") or "|".join(re.escape(a) for a in aliases)
        if not aliases:
            print(f"{cid}: no hnAliases, skipped")
            continue
        if new_only and cached.exists():
            old = json.loads(cached.read_text("utf-8"))
            last = max((x["date"] for x in old if x.get("date")), default="2007-01-01")
            since = int(dt.datetime.fromisoformat(last).replace(tzinfo=dt.timezone.utc).timestamp()) - 86400
            fresh = collect(aliases, pattern, max_pages=10, since=since)
            merged = {x["id"]: x for x in old} | {x["id"]: x for x in fresh}
            added = len(merged) - len(old)
            comments = sorted(merged.values(), key=lambda c: c["date"], reverse=True)
            if not added:
                continue
            print(f"{cid:28s} +{added} new comments")
        else:
            comments = collect(aliases, pattern)
        (OUT / f"{cid}.json").write_text(json.dumps(comments, ensure_ascii=False, indent=1), "utf-8")
        batch = [{"id": x["id"], "date": x["date"], "author": x["author"], "story": x["story"], "text": x["text"][:1500]}
                 for x in comments if len(x["text"]) >= BATCH_MIN_CHARS][:BATCH_MAX]
        (OUT / f"{cid}.batch.json").write_text(json.dumps(batch, ensure_ascii=False, indent=1), "utf-8")
        print(f"{cid:28s} {len(comments):4d} comments from {len({x['author'] for x in comments}):4d} people; {len(batch)} to label")


if __name__ == "__main__":
    main()
