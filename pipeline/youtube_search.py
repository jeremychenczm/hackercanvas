"""Search YouTube for playlists of courses whose school channel we do not know yet.

    python -I pipeline/youtube_search.py <id> [<id> ...]

One search.list call per course (100 quota units each). Keeps only playlists whose
title names the course code. Results go to pipeline/cache/youtube/search-<id>.json;
whether a channel is official is decided afterwards, by reading the channel names.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "cache" / "youtube"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from youtube_sweep import code_keys, has_key  # noqa: E402  (same code matching as the channel sweep)


def key():
    for line in (ROOT / ".env").read_text("utf-8").splitlines():
        if line.startswith("YOUTUBE_API_KEY="):
            return line.split("=", 1)[1].strip()
    sys.exit("no key in .env")


def main():
    k = key()
    OUT.mkdir(parents=True, exist_ok=True)
    sys.stdout.reconfigure(encoding="utf-8")
    for cid in sys.argv[1:]:
        c = json.loads((ROOT / "data" / "courses" / f"{cid}.json").read_text("utf-8"))
        code = re.split(r"[/,]", c["code"])[0].strip()
        q = f"{c['schoolShort']} {code} lecture"
        params = {"part": "snippet", "q": q, "type": "playlist", "maxResults": 15, "key": k}
        with urllib.request.urlopen("https://www.googleapis.com/youtube/v3/search?" + urllib.parse.urlencode(params), timeout=40) as r:
            data = json.load(r)
        keys = code_keys(c)
        hits = [{"id": it["id"]["playlistId"], "title": it["snippet"]["title"], "channel": it["snippet"]["channelTitle"],
                 "channelId": it["snippet"]["channelId"], "published": it["snippet"]["publishedAt"][:10]}
                for it in data.get("items", []) if any(has_key(it["snippet"]["title"], kk) for kk in keys)]
        (OUT / f"search-{cid}.json").write_text(json.dumps({"query": q, "hits": hits}, ensure_ascii=False, indent=1), "utf-8")
        print(f"{cid}  (query: {q})")
        for h in hits:
            print(f"    {h['published']}  {h['id']}  [{h['channel']}]  {h['title'][:90]}")


if __name__ == "__main__":
    main()
