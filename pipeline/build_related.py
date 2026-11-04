"""Related courses from shared recommenders (HackerTube's related.jsonl idea).

    python -I pipeline/build_related.py

Two courses are related when the same Hacker News users recommend both
(stance strong_rec or rec). Keeps up to 6 related courses per course, each
shared by at least 2 people. Writes data/related.json.
"""
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    recommenders = {}
    for p in sorted((ROOT / "data" / "reviews").glob("*.json")):
        if p.name.endswith(".labels.json"):
            continue
        r = json.loads(p.read_text("utf-8"))
        people = {x["author"] for x in r.get("reviews", []) if x.get("stance") in ("strong_rec", "rec")}
        if people:
            recommenders[r["course"]] = people
    related = defaultdict(list)
    ids = sorted(recommenders)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            shared = len(recommenders[a] & recommenders[b])
            if shared >= 2:
                related[a].append({"id": b, "shared": shared})
                related[b].append({"id": a, "shared": shared})
    out = {cid: sorted(v, key=lambda x: -x["shared"])[:6] for cid, v in related.items()}
    (ROOT / "data" / "related.json").write_text(json.dumps(out, indent=1), "utf-8")
    print(f"{len(out)} courses have related courses; {sum(len(v) for v in out.values())} links")


if __name__ == "__main__":
    main()
