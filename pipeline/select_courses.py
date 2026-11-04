"""Merge discovery candidates, rank them, and write the extraction order.

    python -I pipeline/select_courses.py [--target 100]

Selection rule:
  * every course first offered in 2024 or later is in;
  * the remaining places go to older courses with the most Hacker News
    comments that name them (HN Algolia comment hits for their best alias).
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
    CACHE.write_text(json.dumps(cache, indent=1), "utf-8")

    new = [c for c in pool.values() if (c.get("firstOfferedYear") or 0) >= 2024]
    old = sorted((c for c in pool.values() if (c.get("firstOfferedYear") or 0) < 2024), key=lambda c: -c["hnHits"])
    chosen = new + old[: max(0, target - len(new))]
    chosen.sort(key=lambda c: (-(c.get("firstOfferedYear") or 0), -(c.get("firstOfferedMonth") or 0), -c["hnHits"]))
    for i, c in enumerate(chosen):
        c["order"] = i + 1
        c["wave"] = i // 20 + 1
    out = ROOT / "pipeline" / "selected.json"
    out.write_text(json.dumps(chosen, ensure_ascii=False, indent=1), "utf-8")
    print(f"pool {len(pool)} → selected {len(chosen)} ({len(new)} new since 2024, {len(chosen) - len(new)} established by HN hits)")
    for c in chosen:
        print(f"{c['order']:3d} w{c['wave']} {c['id']:24s} {str(c.get('firstOffered'))[:22]:22s} hn={c['hnHits']:<5d} {c['name'][:48]}")


if __name__ == "__main__":
    main()
