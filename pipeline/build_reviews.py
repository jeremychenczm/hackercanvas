"""Build data/reviews/<id>.json from HN mentions and their labels (HackerTube-style).

    python -I pipeline/build_reviews.py [<course-id> ...]   # no ids = every course

Inputs: pipeline/cache/hn/<id>.mentions.json (every qualifying comment, from
sample_mentions.py) and data/reviews/<id>.labels.json (stances, see LABELING_PROMPT.md).
Run build_catalog.py afterwards.

Numbers:
  hnScore  = months with a recommendation + 0.5 x months with a strong recommendation
             (HackerTube's score; used to rank "most recommended").
  grade    = letter from the share of reviewers who recommend: strong_rec/rec = 1,
             mixed = 0.5, critical = 0, plus PRIOR neutral votes. Each person counts once
             (their latest review). Only shown with 3+ reviewers in 3+ distinct months.
"""
import datetime as dt
import json
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HN = ROOT / "pipeline" / "cache" / "hn"
DUMP = ROOT / "pipeline" / "cache" / "hn_dump"  # courses covered by the full-archive scan
REVIEWS = ROOT / "data" / "reviews"
PRIOR = 2
REC = ("strong_rec", "rec")
REVIEW = ("strong_rec", "rec", "mixed", "critical")
SCALE = [(0.94, "A"), (0.90, "A-"), (0.87, "B+"), (0.84, "B"), (0.80, "B-"), (0.77, "C+"),
         (0.74, "C"), (0.70, "C-"), (0.67, "D+"), (0.64, "D"), (0.61, "D-"), (0.0, "F")]


def letter(score):
    return next(g for cut, g in SCALE if score >= cut)


def build(cid):
    mentions = json.loads((HN / f"{cid}.mentions.json").read_text("utf-8"))
    by_id = {m["id"]: m for m in mentions}
    lab_path = REVIEWS / f"{cid}.labels.json"
    labels = json.loads(lab_path.read_text("utf-8"))["labels"] if lab_path.exists() else []
    labeled = [{**by_id[l["id"]], **{k: l.get(k) for k in ("stance", "why", "liked", "caveats", "hours", "background", "quote")}}
               for l in labels if l["id"] in by_id]  # labels for comments that no longer qualify are dropped
    reviews = [r for r in labeled if r["stance"] in REVIEW]
    latest = {}
    for r in sorted(reviews, key=lambda r: r["date"]):
        latest[r["author"]] = r
    tally = Counter(r["stance"] for r in latest.values())
    people = len(latest)
    months = {r["date"][:7] for r in reviews}
    rec_months = {r["date"][:7] for r in reviews if r["stance"] in REC}
    strong_months = {r["date"][:7] for r in reviews if r["stance"] == "strong_rec"}
    share = (tally["strong_rec"] + tally["rec"] + 0.5 * tally["mixed"] + 0.5 * PRIOR) / (people + PRIOR) if people else 0
    graded = people >= 3 and len(months) >= 3
    by_author = defaultdict(list)
    for r in reviews:
        by_author[r["author"]].append(r)
    liked = Counter(p for rs in by_author.values() for p in sorted({x for r in rs for x in (r["liked"] or [])}))  # sorted: stable tie order
    caveats = Counter(p for rs in by_author.values() for p in sorted({x for r in rs for x in (r["caveats"] or [])}))
    hours = [r["hours"] for r in reviews if isinstance(r.get("hours"), (int, float))]
    out = {
        "course": cid,
        "generated": dt.date.today().isoformat(),
        "method": ("Full Hacker News archive (open-index/hacker-news) scanned for the course's match rule, plus HN Algolia for newer comments; "
                   if (DUMP / f"{cid}.json").exists() else
                   "HN Algolia search (all years) for the course's names, filtered by its match rule; ")
                  + "comments with 100+ characters of own text; one per commenter, up to 60 spread over time, labeled by an LLM.",
        "counts": {
            "mentions": len(mentions), "mentionPeople": len({m["author"] for m in mentions}),
            "mentionMonths": len({m["date"][:7] for m in mentions}), "labeled": len(labeled),
            "people": people, "reviewMonths": len(months),
            **{s: tally[s] for s in REVIEW},
            "joke": sum(1 for r in labeled if r["stance"] == "joke"),
            "reference": sum(1 for r in labeled if r["stance"] == "reference"),
        },
        "hnScore": len(rec_months) + 0.5 * len(strong_months),
        "recMonths": len(rec_months), "strongMonths": len(strong_months),
        "score": round(share, 4),
        "grade": letter(share) if graded else None,
        "liked": [{"phrase": p, "count": n} for p, n in liked.most_common(10)],
        "caveats": [{"phrase": p, "count": n} for p, n in caveats.most_common(10)],
        "hours": hours, "hoursMedian": statistics.median(hours) if hours else None,
        "byYear": dict(sorted(Counter(m["date"][:4] for m in mentions).items())),
        "reviews": sorted([r for r in labeled if r["stance"] != "other"], key=lambda r: r["date"], reverse=True),
    }
    path = REVIEWS / f"{cid}.json"
    old = json.loads(path.read_text("utf-8")) if path.exists() else None
    if old and {**old, "generated": None} == {**out, "generated": None}:
        out["generated"] = old.get("generated")  # nothing changed: keep the date, so updates don't touch every file
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    return out


def main():
    only = set(sys.argv[1:])  # course ids; none = every course
    rows = []
    for p in sorted(HN.glob("*.mentions.json")):
        cid = p.name[: -len(".mentions.json")]
        if only and cid not in only:
            continue
        r = build(cid)
        if r["counts"]["mentions"]:
            rows.append((cid, r))
    for cid, r in sorted(rows, key=lambda kv: -kv[1]["hnScore"])[:15]:
        c = r["counts"]
        print(f"{cid:24s} hnScore={r['hnScore']:5.1f} grade={r['grade'] or '-':2s} reviewers={c['people']:3d} months={c['reviewMonths']:3d} mentions={c['mentions']}")
    print(f"{len(rows)} courses with mentions; now run: python -I pipeline/build_catalog.py")


if __name__ == "__main__":
    main()
