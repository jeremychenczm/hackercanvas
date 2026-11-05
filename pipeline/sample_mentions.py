"""Pick which HN comments get labeled, following HackerTube's rules.

    python -I pipeline/sample_mentions.py [<course-id> ...] [--cap 60]   # no ids = every course

Inputs: pipeline/cache/hn_dump/<id>.json (full-archive scan, up to the last monthly
file) plus pipeline/cache/hn/<id>.json (HN Algolia: only comments newer than the archive
for courses the archive scan covered; every comment for courses added after the scan).
Rules:
  * a comment counts only with 100+ characters of the commenter's own text;
  * one comment per commenter (an already-labeled one if there is one, else the longest);
  * at most --cap commenters per course, spread evenly over time.
Writes pipeline/cache/hn/<id>.mentions.json (every qualifying comment, for counts) and
<id>.sample.json (the comments to label) and prints how many still need labels.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DUMP = ROOT / "pipeline" / "cache" / "hn_dump"
HN = ROOT / "pipeline" / "cache" / "hn"
REVIEWS = ROOT / "data" / "reviews"
MIN_OWN = 100


def archive_end():
    dates = [r["date"] for p in DUMP.glob("*.json") for r in json.loads(p.read_text("utf-8"))[:1]]
    return max(dates) if dates else "0000"


def main():
    cap = int(sys.argv[sys.argv.index("--cap") + 1]) if "--cap" in sys.argv else 60
    only = {a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and sys.argv[i - 1] != "--cap"}
    end = archive_end()
    todo_total = 0
    for p in sorted((ROOT / "data" / "courses").glob("*.json")):
        if only and p.stem not in only:
            continue
        c = json.loads(p.read_text("utf-8"))
        cid, rx = c["id"], re.compile(c.get("hnMatch") or r"(?!)", re.I)
        scanned = (DUMP / f"{cid}.json").exists()
        found = {r["id"]: r for r in json.loads((DUMP / f"{cid}.json").read_text("utf-8"))} if scanned else {}
        algolia = HN / f"{cid}.json"
        if algolia.exists():  # after an archive scan, only comments newer than the archive; otherwise all of them
            for r in json.loads(algolia.read_text("utf-8")):
                if (not scanned or r["date"] > end) and r["id"] not in found and rx.search(r["text"]):
                    own = re.sub(r"https?://\S+", "", r["text"])
                    found[r["id"]] = {**r, "text": r["text"][:1500], "ownChars": len(own.strip())}
        mentions = sorted((r for r in found.values() if r["ownChars"] >= MIN_OWN), key=lambda r: r["date"])
        labeled = set()
        lab_path = REVIEWS / f"{cid}.labels.json"
        if lab_path.exists():
            labeled = {l["id"] for l in json.loads(lab_path.read_text("utf-8"))["labels"]}
        by_author = {}
        for r in mentions:
            cur = by_author.get(r["author"])
            better = cur is None or (r["id"] in labeled and cur["id"] not in labeled) or \
                     ((r["id"] in labeled) == (cur["id"] in labeled) and r["ownChars"] > cur["ownChars"])
            if better:
                by_author[r["author"]] = r
        reps = sorted(by_author.values(), key=lambda r: r["date"])
        if len(reps) > cap:  # spread evenly over time
            step = len(reps) / cap
            reps = [reps[int(i * step)] for i in range(cap)]
        HN.mkdir(parents=True, exist_ok=True)
        (HN / f"{cid}.mentions.json").write_text(json.dumps(mentions, ensure_ascii=False, indent=1), "utf-8")
        (HN / f"{cid}.sample.json").write_text(json.dumps(reps, ensure_ascii=False, indent=1), "utf-8")
        todo = [r for r in reps if r["id"] not in labeled]
        todo_total += len(todo)
        if mentions:
            print(f"{cid:26s} mentions={len(mentions):4d} people={len(by_author):4d} sample={len(reps):3d} new_to_label={len(todo):3d}")
    print(f"\narchive ends {end}; {todo_total} comments need labels")


if __name__ == "__main__":
    main()
