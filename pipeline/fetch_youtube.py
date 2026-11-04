"""Resolve course playlists to per-video ids and titles with the YouTube Data API v3.

    python -I pipeline/fetch_youtube.py                # every course whose video.playlist is set
    python -I pipeline/fetch_youtube.py <id> [<id> ...]
    python -I pipeline/fetch_youtube.py --playlist <course-id> <playlist-id>

Reads YOUTUBE_API_KEY from .env in the project root (or from the environment).
For each playlist it saves the items to
pipeline/cache/pages/<id>/youtube-playlist-<list>.json and lists the file in
_sources.json, so validate_course.py accepts the video ids. The key is never
written to disk anywhere else. Quota: playlistItems.list costs 1 unit per 50 videos.
"""
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
CACHE = ROOT / "pipeline" / "cache" / "pages"
API = "https://www.googleapis.com/youtube/v3/playlistItems"


def api_key() -> str:
    key = os.environ.get("YOUTUBE_API_KEY", "")
    env = ROOT / ".env"
    if not key and env.exists():
        for line in env.read_text("utf-8").splitlines():
            if line.strip().startswith("YOUTUBE_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"').strip("'")
    if not key:
        sys.exit("No key: put YOUTUBE_API_KEY=... in .env at the project root.")
    return key


def playlist_items(list_id: str, key: str):
    items, token = [], None
    while True:
        params = {"part": "snippet,contentDetails", "maxResults": 50, "playlistId": list_id, "key": key}
        if token:
            params["pageToken"] = token
        try:
            with urllib.request.urlopen(f"{API}?{urllib.parse.urlencode(params)}", timeout=30) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            sys.exit(f"YouTube API error {e.code} for {list_id}: {body[:300]}")
        for it in data.get("items", []):
            sn, cd = it.get("snippet", {}), it.get("contentDetails", {})
            if sn.get("title") in ("Private video", "Deleted video"):
                continue
            items.append({"position": sn.get("position", 0) + 1, "videoId": cd.get("videoId"),
                          "title": sn.get("title"), "published": (cd.get("videoPublishedAt") or "")[:10]})
        token = data.get("nextPageToken")
        if not token:
            return items


def save(cid: str, list_id: str, items) -> Path:
    folder = CACHE / cid
    folder.mkdir(parents=True, exist_ok=True)
    name = f"youtube-playlist-{list_id}.json"
    (folder / name).write_text(json.dumps(items, ensure_ascii=False, indent=1), "utf-8")
    index_path = folder / "_sources.json"
    index = json.loads(index_path.read_text("utf-8")) if index_path.exists() else {}
    url = f"https://www.youtube.com/playlist?list={list_id}"
    index[name] = {"url": url, "final": url, "status": 200, "type": "application/json",
                   "fetched": dt.date.today().isoformat(), "via": "YouTube Data API v3 playlistItems"}
    index_path.write_text(json.dumps(index, indent=1), "utf-8")
    return folder / name


def main():
    key = api_key()
    sys.stdout.reconfigure(encoding="utf-8")
    if sys.argv[1:2] == ["--playlist"]:  # fetch a playlist found elsewhere (e.g. on an official channel) for one course
        cid, list_id = sys.argv[2], sys.argv[3]
        items = playlist_items(list_id, key)
        path = save(cid, list_id, items)
        print(f"{cid}: {len(items)} videos in playlist {list_id} -> {path.relative_to(ROOT)}")
        for it in items:
            print(f"  {it['position']:3d}  {it['videoId']}  {it['published']}  {it['title']}")
        return
    ids = sys.argv[1:] or sorted(p.stem for p in COURSES.glob("*.json"))
    sys.stdout.reconfigure(encoding="utf-8")
    for cid in ids:
        c = json.loads((COURSES / f"{cid}.json").read_text("utf-8"))
        list_id = (c.get("video") or {}).get("playlist")
        if not list_id:
            if sys.argv[1:]:
                print(f"{cid}: no video.playlist, skipped")
            continue
        items = playlist_items(list_id, key)
        path = save(cid, list_id, items)
        print(f"\n{cid}: {len(items)} videos in playlist {list_id} -> {path.relative_to(ROOT)}")
        for it in items:
            print(f"  {it['position']:3d}  {it['videoId']}  {it['title']}")


if __name__ == "__main__":
    main()
