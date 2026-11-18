"""Merge a course's study drafts into data/study/<course-id>.json.

    python -I pipeline/build_study.py <course-id>

Reads pipeline/cache/study/<id>/overview.json and every <lid>.plan.json there. Plans already in
data/study/<id>.json that have no draft are kept, so the cache can be cleaned between runs. Lectures are
written in teaching order. Run validate_study.py <id> afterwards.
"""
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "pipeline" / "cache" / "study"
STUDY = ROOT / "data" / "study"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    cid = sys.argv[1]
    course = json.loads((ROOT / "data" / "courses" / f"{cid}.json").read_text("utf-8"))
    out = STUDY / f"{cid}.json"
    old = json.loads(out.read_text("utf-8")) if out.exists() else {}
    plans = dict(old.get("lectures") or {})
    drafts = sorted((CACHE / cid).glob("*.plan.json"))
    for f in drafts:
        plans[f.name.split(".")[0]] = json.loads(f.read_text("utf-8"))
    ov = CACHE / cid / "overview.json"
    overview = json.loads(ov.read_text("utf-8")) if ov.exists() else old.get("overview")
    if not overview:
        sys.exit(f"{cid}: no overview (write {ov.relative_to(ROOT)})")
    order = [i["id"] for m in course["modules"] for i in m["items"] if i.get("type") == "lecture"]
    study = {"course": cid, "updated": dt.date.today().isoformat(), "overview": overview,
             "lectures": {lid: plans[lid] for lid in order if lid in plans}}
    STUDY.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(study, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"{cid}: {len(study['lectures'])} lecture plans ({len(drafts)} from drafts) -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
