"""Combine raw HN comments + LLM labels into data/reviews/<course>.json,
(run build_catalog.py afterwards to put the grades into data/catalog.json).

    python -I pipeline/build_reviews.py

Grade: each reviewer counts once (their latest review comment decides).
recommend = 1, mixed = 0.5, warn = 0, plus PRIOR neutral votes worth 0.5
so that a course with 3 glowing comments does not get an automatic A+.
"""
import datetime as dt
import json
import statistics
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HN = ROOT / "pipeline" / "cache" / "hn"
REVIEWS = ROOT / "data" / "reviews"
PRIOR = 2
REVIEW_LABELS = ("recommend", "mixed", "warn")
SCALE = [(0.94, "A"), (0.90, "A-"), (0.87, "B+"), (0.84, "B"), (0.80, "B-"), (0.77, "C+"),
         (0.74, "C"), (0.70, "C-"), (0.67, "D+"), (0.64, "D"), (0.61, "D-"), (0.0, "F")]


def letter(score: float) -> str:
    return next(g for cut, g in SCALE if score >= cut)


def build(cid: str):
    batch = {c["id"]: c for c in json.loads((HN / f"{cid}.batch.json").read_text("utf-8"))}
    raw = {c["id"]: c for c in json.loads((HN / f"{cid}.json").read_text("utf-8"))}
    labels = json.loads((REVIEWS / f"{cid}.labels.json").read_text("utf-8"))["labels"]

    reviews = []
    for lab in labels:
        c = raw[lab["id"]]
        reviews.append({
            "id": c["id"], "author": c["author"], "date": c["date"], "story": c["story"], "url": c["url"],
            "text": batch[c["id"]]["text"], "label": lab["label"], "strong": bool(lab.get("strong")),
            "liked": lab.get("liked") or [], "caveats": lab.get("caveats") or [],
            "hours": lab.get("hours"), "background": lab.get("background"), "quote": lab.get("quote"),
        })

    by_author = defaultdict(list)
    for r in reviews:
        if r["label"] in REVIEW_LABELS:
            by_author[r["author"]].append(r)
    latest = {a: max(rs, key=lambda r: r["date"]) for a, rs in by_author.items()}
    people = len(latest)
    tally = Counter(r["label"] for r in latest.values())
    strong = sum(1 for rs in by_author.values() if any(r["strong"] for r in rs))
    liked = Counter(p for rs in by_author.values() for p in {x for r in rs for x in r["liked"]})
    caveats = Counter(p for rs in by_author.values() for p in {x for r in rs for x in r["caveats"]})
    hours = [r["hours"] for r in reviews if r["label"] in REVIEW_LABELS and isinstance(r["hours"], (int, float))]
    by_year = Counter(r["date"][:4] for r in reviews if r["label"] in REVIEW_LABELS)

    score = (tally["recommend"] + 0.5 * tally["mixed"] + 0.5 * PRIOR) / (people + PRIOR) if people else 0
    out = {
        "course": cid,
        "generated": dt.date.today().isoformat(),
        "scanned": len(labels),
        "score": round(score, 4),
        "grade": letter(score) if people >= 3 else None,
        "counts": {
            "people": people, "recommend": tally["recommend"], "mixed": tally["mixed"], "warn": tally["warn"],
            "strong": strong,
            "reviews": sum(1 for r in reviews if r["label"] in REVIEW_LABELS),
            "mention": sum(1 for r in reviews if r["label"] == "mention"),
            "other": sum(1 for r in reviews if r["label"] == "other"),
        },
        "liked": [{"phrase": p, "count": n} for p, n in liked.most_common(10)],
        "caveats": [{"phrase": p, "count": n} for p, n in caveats.most_common(10)],
        "hours": hours,
        "hoursMedian": statistics.median(hours) if hours else None,
        "byYear": dict(sorted(by_year.items())),
        # Only reviews and mentions are shown on the site; "other" (not about the course) is dropped.
        "reviews": [r for r in reviews if r["label"] != "other"],
    }
    (REVIEWS / f"{cid}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    c = out["counts"]
    print(f"{cid:15s} grade={out['grade']} score={score:.2f} people={people} rec={c['recommend']} mixed={c['mixed']} warn={c['warn']}")
    return out


def main():
    for labels in sorted(REVIEWS.glob("*.labels.json")):
        build(labels.name[: -len(".labels.json")])
    print("now run: python -I pipeline/build_catalog.py")


if __name__ == "__main__":
    main()
