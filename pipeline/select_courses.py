"""Merge discovery candidates, rank them, and write the extraction order.

    python -I pipeline/select_courses.py [--target 100]

Selection rule:
  * every course first offered in 2024 or later is in;
  * the remaining places go to older courses with the strongest Hacker News
    signal: comments that name them (HN Algolia comment hits for their best
    alias) plus a tenth of the points of the best stories about them (stories
    that name them, or that link the official course site). Counting stories
    matters: some famous courses (MIT 6.S191, 6.851) are mostly shared as
    links with few comments naming them.
Order: newest first-offered date first. Output: pipeline/selected.json.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DISC = ROOT / "pipeline" / "discovery"
CACHE = ROOT / "pipeline" / "cache" / "hn_counts.json"
API = "https://hn.algolia.com/api/v1/search"
# Courses that already have reviews keep their ids.
KEEP_IDS = [("mit", "name", "missing semester", "mit-missing"), ("harvard", "code", "cs50", "harvard-cs50x")]
SCHOOL_SLUG = {"uc berkeley": "berkeley", "berkeley": "berkeley", "ucb": "berkeley", "carnegie mellon": "cmu", "georgia tech": "gatech"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def course_id(c):
    school = SCHOOL_SLUG.get(c["schoolShort"].lower(), slug(c["schoolShort"]))
    for sch, field, value, cid in KEEP_IDS:
        if school == sch and (c["code"].lower() == value if field == "code" else value in c["name"].lower()):
            return cid
    code = re.split(r"[/,]| and ", c["code"])[0]
    if slug(code) in ("", "tbd", "na", "none"):
        code = "".join(w[0] for w in re.findall(r"[A-Za-z]+", c["name"]))  # initials of the name
    return f"{school}-{slug(code)}"[:40]


def full_code_id(c):
    school = SCHOOL_SLUG.get(c["schoolShort"].lower(), slug(c["schoolShort"]))
    return f"{school}-{slug(c['code'])}"[:40]


def hn_hits(alias, cache):
    if alias in cache:
        return cache[alias]
    q = f'"{alias}"'  # exact phrase; unquoted queries split "15-213" into "15" and "213"
    url = f"{API}?{urllib.parse.urlencode({'query': q, 'tags': 'comment', 'hitsPerPage': 0})}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "HackerCanvas"}), timeout=30) as r:
            n = json.load(r).get("nbHits", 0)
    except Exception:
        n = 0
    cache[alias] = n
    time.sleep(0.2)
    return n


def story_points(query, cache, url=False):
    """Points of the 5 best HN stories whose title (or, with url=True, link) matches."""
    key = f"stories:{'url' if url else 'title'}:{query}"
    if key in cache:
        return cache[key]
    params = {"query": query if url else f'"{query}"', "tags": "story", "hitsPerPage": 20,
              "restrictSearchableAttributes": "url" if url else "title"}
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{API}?{urllib.parse.urlencode(params)}", headers={"User-Agent": "HackerCanvas"}), timeout=30) as r:
            hits = json.load(r).get("hits", [])
        n = sum(sorted((h.get("points") or 0 for h in hits), reverse=True)[:5])
    except Exception:
        n = 0
    cache[key] = n
    time.sleep(0.2)
    return n


def site_key(url):
    """'https://www.cs.cmu.edu/~213/schedule.html' -> 'cs.cmu.edu/~213': host plus up to two path parts, no term folders."""
    u = re.sub(r"^https?://(www\.)?", "", url or "").split("?")[0].split("#")[0]
    host, *path = [x for x in u.split("/") if x]
    path = [x for x in path if not re.search(r"(?i)\.(s?html?|php|aspx?|jsp)$", x) and not re.fullmatch(r"(?i)(fall|spring|winter|summer|autumn|sp|fa|wi|su|[fsw])?[-_]?\d{2,4}", x)]
    return "/".join([host] + path[:2])


def usable_alias(a):
    # Very short or purely numeric aliases ("6.006", "CS 50") match unrelated text; skip them for ranking.
    a = a.strip()
    if re.fullmatch(r"\d+\.\d{3,4}|\d{2}-\d{3}", a):  # MIT "6.5840", CMU "15-445"
        return True
    # Generic phrases ("Modern AI", "Deep Learning") match unrelated comments.
    if len(a.split()) >= 2 and not re.search(r"\d", a) and not re.search(r"\b(MIT|CMU|Stanford|Berkeley|Harvard|Princeton)\b", a):
        return False
    return len(a) >= 4 and not re.fullmatch(r"[\d.\- ]+", a)


def main():
    target = int(sys.argv[sys.argv.index("--target") + 1]) if "--target" in sys.argv else 100
    pool = {}
    for f in sorted(DISC.glob("*.json")):
        for c in json.loads(f.read_text("utf-8"))["candidates"]:
            if c.get("latestUrlStatus") not in (200, "200"):
                continue
            cid = course_id(c)
            if cid in pool and pool[cid]["name"].lower() != c["name"].lower() and full_code_id(c) != full_code_id(pool[cid]):
                cid = full_code_id(c)  # two different courses share a number prefix (Berkeley CS294-xxx)
            c["id"] = cid
            c["source"] = f.stem
            # On duplicates keep the entry with the newer first-offered year (new-course list wins).
            if cid not in pool or (c.get("firstOfferedYear") or 0) > (pool[cid].get("firstOfferedYear") or 0):
                pool[cid] = c
    cache = json.loads(CACHE.read_text("utf-8")) if CACHE.exists() else {}
    for c in pool.values():
        aliases = [a for a in (c.get("hnAliases") or []) if usable_alias(a)] or [c["code"]]
        c["hnHits"] = max(hn_hits(a, cache) for a in aliases[:4])
        named = max(story_points(a, cache) for a in aliases[:4])
        linked = story_points(site_key(c.get("latestUrl") or c.get("url") or ""), cache, url=True) if (c.get("latestUrl") or c.get("url")) else 0
        c["hnStoryPoints"] = max(named, linked)
        c["hnSignal"] = c["hnHits"] + c["hnStoryPoints"] / 10
    CACHE.write_text(json.dumps(cache, indent=1), "utf-8")

    new = [c for c in pool.values() if (c.get("firstOfferedYear") or 0) >= 2024]
    old = sorted((c for c in pool.values() if (c.get("firstOfferedYear") or 0) < 2024), key=lambda c: -c["hnSignal"])
    chosen = new + old[: max(0, target - len(new))]
    chosen.sort(key=lambda c: (-(c.get("firstOfferedYear") or 0), -(c.get("firstOfferedMonth") or 0), -c["hnSignal"]))
    for i, c in enumerate(chosen):
        c["order"] = i + 1
        c["wave"] = i // 20 + 1
    out = ROOT / "pipeline" / "selected.json"
    out.write_text(json.dumps(chosen, ensure_ascii=False, indent=1), "utf-8")
    print(f"pool {len(pool)} → selected {len(chosen)} ({len(new)} new since 2024, {len(chosen) - len(new)} established by HN signal)")
    for c in chosen:
        print(f"{c['order']:3d} w{c['wave']} {c['id']:24s} {str(c.get('firstOffered'))[:22]:22s} hn={c['hnHits']:<5d} stories={c['hnStoryPoints']:<5d} {c['name'][:48]}")


if __name__ == "__main__":
    main()
