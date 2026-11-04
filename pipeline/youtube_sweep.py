"""Find official YouTube playlists for each course, to catch newer recordings that
course sites do not link (e.g. Stanford Online's CS229 Spring 2026).

    python -I pipeline/youtube_sweep.py

1. Look up the channel of every video we already have (videos.list, 1 unit per 50).
2. List every playlist of those channels plus known official channels
   (playlists.list, 1 unit per 50 playlists).
3. Match playlist titles to course codes (former codes too), only on channels that
   belong to the course's school.
Writes pipeline/cache/youtube/sweep.json and prints one line per candidate.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
OUT = ROOT / "pipeline" / "cache" / "youtube"
API = "https://www.googleapis.com/youtube/v3/"
OFFICIAL = {"Stanford": ["UCBa5G_ESCn8Yd4vw5U-gIcg"]}  # Stanford Online
sys.path.insert(0, str(Path(__file__).resolve().parent))


def key():
    for line in (ROOT / ".env").read_text("utf-8").splitlines():
        if line.startswith("YOUTUBE_API_KEY="):
            return line.split("=", 1)[1].strip()
    sys.exit("no key in .env")


def get(endpoint, **params):
    params["key"] = KEY
    with urllib.request.urlopen(API + endpoint + "?" + urllib.parse.urlencode(params), timeout=40) as r:
        return json.load(r)


def norm(s):
    return re.sub(r"[^A-Z0-9]", "", s.upper())


def code_keys(c):
    raw = [c["code"]] + ([c["formerly"]] if c.get("formerly") else [])
    keys = set()
    for r in raw:
        for part in re.split(r"[/,;]| and ", r):
            part = part.strip()
            if not part or re.fullmatch(r"(?i)tbd", part):
                continue
            n = norm(part)
            if len(n) >= 3 and re.search(r"\d", n):
                keys.add(n)
                keys.add(norm(c["schoolShort"]) + n)  # "CMU15445"
    return keys


def has_key(title, k):
    t = norm(title)
    for m in re.finditer(re.escape(k), t):
        before = t[m.start() - 1] if m.start() else ""
        after = t[m.end()] if m.end() < len(t) else ""
        if not (before.isdigit() or after.isdigit()) and not (k[-1].isalpha() and after.isalpha() and False):
            # "CS229" must not match "CS2290"; "1806" must not match "18065"
            if not (k[0].isdigit() and before.isalpha() and len(before) == 1 and False):
                return True
    return False


def main():
    global KEY
    KEY = key()
    OUT.mkdir(parents=True, exist_ok=True)
    courses = [json.loads(p.read_text("utf-8")) for p in sorted(COURSES.glob("*.json"))]

    # 1. channels of the videos we already have
    vid_course = {}
    for c in courses:
        for l in c["lectures"].values():
            for v in [l.get("youtube")] + (l.get("videoParts") or []):
                if v:
                    vid_course[v] = c
    school_channels = defaultdict(set)
    channel_title = {}
    ids = list(vid_course)
    for i in range(0, len(ids), 50):
        for it in get("videos", part="snippet", id=",".join(ids[i:i + 50]), maxResults=50).get("items", []):
            ch = it["snippet"]["channelId"]
            channel_title[ch] = it["snippet"]["channelTitle"]
            school_channels[vid_course[it["id"]]["schoolShort"]].add(ch)
    for school, chans in OFFICIAL.items():
        school_channels[school].update(chans)

    # 2. every playlist of those channels
    playlists = {}
    for ch in sorted({c for s in school_channels.values() for c in s}):
        token = None
        while True:
            params = dict(part="snippet,contentDetails", channelId=ch, maxResults=50)
            if token:
                params["pageToken"] = token
            data = get("playlists", **params)
            for p in data.get("items", []):
                channel_title[ch] = p["snippet"]["channelTitle"]
                playlists[p["id"]] = {"id": p["id"], "channel": ch, "channelTitle": p["snippet"]["channelTitle"],
                                      "title": p["snippet"]["title"], "published": p["snippet"]["publishedAt"][:10],
                                      "items": p["contentDetails"]["itemCount"]}
            token = data.get("nextPageToken")
            if not token:
                break

    # 3. match playlists to courses on the course's own school channels
    result = {}
    for c in courses:
        chans = school_channels.get(c["schoolShort"], set())
        keys = code_keys(c)
        hits = [p for p in playlists.values() if p["channel"] in chans and p["items"] >= 3 and any(has_key(p["title"], k) for k in keys)]
        if hits:
            result[c["id"]] = sorted(hits, key=lambda p: p["published"], reverse=True)
    (OUT / "sweep.json").write_text(json.dumps({"channels": channel_title, "schoolChannels": {k: sorted(v) for k, v in school_channels.items()},
                                                 "playlistCount": len(playlists), "matches": result}, ensure_ascii=False, indent=1), "utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"{len(channel_title)} channels, {len(playlists)} playlists scanned; {len(result)} courses have candidate playlists\n")
    for c in courses:
        if c["id"] not in result:
            continue
        v = c.get("video") or {}
        have = f"{c['stats']['videos'] if c.get('stats') else '?'} videos, status={v.get('status')}, term={v.get('term') or c['term']}"
        print(f"{c['id']}  ({have})")
        for p in result[c["id"]][:5]:
            print(f"    {p['published']}  {p['items']:3d} items  {p['id']}  [{p['channelTitle']}]  {p['title']}")


if __name__ == "__main__":
    main()
