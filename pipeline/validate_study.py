"""Check study guides against pipeline/STUDY_PROMPT.md and the course file.

    python -I pipeline/validate_study.py <course-id> [<course-id> ...]   # data/study/<id>.json
    python -I pipeline/validate_study.py --all
    python -I pipeline/validate_study.py <course-id> --plans [<lid> ...] # drafts: pipeline/cache/study/<id>/<lid>.plan.json

Prints OK per course, or each error. Exit code 1 if anything has errors.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
STUDY = ROOT / "data" / "study"
CACHE = ROOT / "pipeline" / "cache" / "study"
SLACK = 90  # seconds the last unit may stop short of the video's end (outro, silence)


def text(v, lo=1, hi=600):
    return isinstance(v, str) and lo <= len(v.strip()) <= hi


def check_plan(cid, lid, p, course, titles):
    """Errors in one lecture plan (the object under lectures.<lid>)."""
    errs = []
    e = errs.append
    where = f"lectures.{lid}"
    if lid not in course["lectures"]:
        return [f"{where}: not a lecture of this course"]
    meta_path = CACHE / cid / f"{lid}.meta.json"
    meta = json.loads(meta_path.read_text("utf-8")) if meta_path.exists() else {}
    dur, pages = p.get("duration"), p.get("pages")
    if not isinstance(dur, int) or dur <= 0:
        return [f"{where}.duration: want seconds"]
    if meta.get("duration") and meta["duration"] != dur:
        e(f"{where}.duration {dur} != video length {meta['duration']}")
    if meta.get("pages") and meta["pages"] != pages:
        e(f"{where}.pages {pages} != slide pages {meta['pages']}")
    if not text(p.get("summary"), 40, 700):
        e(f"{where}.summary: missing or not 40–700 characters")
    if p.get("whyHard") is not None and not text(p["whyHard"], 10, 300):
        e(f"{where}.whyHard: null or 10–300 characters")
    if p.get("difficulty") not in (1, 2, 3, 4, 5):
        e(f"{where}.difficulty: want 1–5")
    if not isinstance(p.get("background"), list) or len(p["background"]) > 5:
        e(f"{where}.background: want a list of 0–5")
    cav = p.get("caveats", [])
    if not isinstance(cav, list) or len(cav) > 4 or not all(text(x, 10, 300) for x in cav):
        e(f"{where}.caveats: want a list of 0–4 sentences of at most 300 characters")
    if not 3 <= len(p.get("goals") or []) <= 6:
        e(f"{where}.goals: want 3–6")
    units = p.get("units") or []
    if not 4 <= len(units) <= 9:
        e(f"{where}.units: want 4–9, got {len(units)}")
    prev_end, prev_page = 0, 0
    for i, u in enumerate(units):
        w = f"{where}.units[{i}]"
        if not text(u.get("title"), 3, 90):
            e(f"{w}.title missing or over 90 characters")
        st, en = u.get("start"), u.get("end")
        if not (isinstance(st, int) and isinstance(en, int) and st < en):
            e(f"{w}: start/end must be integers with start < end")
            continue
        if st != prev_end:
            e(f"{w}: starts at {st}, previous unit ends at {prev_end}")
        prev_end = en
        pg = u.get("pages")
        if pg is not None:
            if not (isinstance(pg, list) and len(pg) == 2 and all(isinstance(x, int) for x in pg) and 1 <= pg[0] <= pg[1]):
                e(f"{w}.pages: want [first, last] or null")
            else:
                if pages and pg[1] > pages:
                    e(f"{w}.pages {pg} past the last slide page {pages}")
                if pg[0] < prev_page:
                    e(f"{w}.pages {pg} goes back before page {prev_page}")
                prev_page = pg[1]
        if u.get("depth") not in ("core", "skim"):
            e(f"{w}.depth: want core or skim")
        pts = u.get("points") or []
        if not 2 <= len(pts) <= 6 or not all(text(x, 3, 140) for x in pts):
            e(f"{w}.points: want 2–6 phrases of at most 140 characters")
        if u.get("use") is not None and not text(u["use"], 10, 300):
            e(f"{w}.use: null or one sentence")
    if units and not dur - SLACK <= prev_end <= dur:
        e(f"{where}: last unit ends at {prev_end}, video is {dur} s")
    return errs


def check_overview(o, course, titles):
    errs = []
    e = errs.append
    order = [i["id"] for m in course["modules"] for i in m["items"] if i.get("type") == "lecture"]
    for k in ("summary", "approach"):
        if not text(o.get(k), 40, 900):
            e(f"overview.{k}: missing or not 40–900 characters")
    bg = o.get("background") or []
    if not 3 <= len(bg) <= 8:
        e("overview.background: want 3–8 items")
    for b in bg:
        if not (text(b.get("topic"), 3, 120) and text(b.get("why"), 10, 300)):
            e(f"overview.background item needs topic and why: {b}")
        for lid in b.get("lectures") or []:
            if lid not in course["lectures"]:
                e(f"overview.background: unknown lecture {lid}")
    phases = o.get("phases") or []
    flat = [lid for p in phases for lid in p.get("lectures") or []]
    if flat != order:
        e(f"overview.phases must list every lecture once, in order ({len(flat)} listed, {len(order)} in the course)")
    if not 3 <= len(phases) <= 6:
        e("overview.phases: want 3–6 phases")
    for p in phases:
        if not (text(p.get("title"), 2, 80) and text(p.get("summary"), 10, 400)):
            e(f"overview.phases item needs title and summary: {p.get('title')}")
    for a in o.get("assignments") or []:
        if a.get("title") not in titles:
            e(f"overview.assignments: '{a.get('title')}' is not an assignment in the course file")
        if not a.get("lectures") or any(lid not in course["lectures"] for lid in a["lectures"]):
            e(f"overview.assignments '{a.get('title')}': lectures missing or unknown")
        if not text(a.get("note"), 10, 500):
            e(f"overview.assignments '{a.get('title')}': note missing")
    return errs


def load_course(cid):
    course = json.loads((COURSES / f"{cid}.json").read_text("utf-8"))
    return course, {a["title"] for a in course.get("assignments") or []}


def validate(cid):
    try:
        s = json.loads((STUDY / f"{cid}.json").read_text("utf-8"))
        course, titles = load_course(cid)
    except FileNotFoundError as x:
        return [f"missing file: {x.filename}"], 0
    errs = [] if s.get("course") == cid else ["course id does not match the file name"]
    errs += check_overview(s.get("overview") or {}, course, titles)
    plans = s.get("lectures") or {}
    if not plans:
        errs.append("no lecture plans")
    for lid, p in plans.items():
        errs += check_plan(cid, lid, p, course, titles)
    return errs, len(plans)


def validate_drafts(cid, lids):
    course, titles = load_course(cid)
    files = [CACHE / cid / f"{lid}.plan.json" for lid in lids] if lids else sorted((CACHE / cid).glob("*.plan.json"))
    errs = []
    for f in files:
        lid = f.name.split(".")[0]
        if not f.exists():
            errs.append(f"{lid}: no draft at {f}")
            continue
        try:
            p = json.loads(f.read_text("utf-8"))
        except json.JSONDecodeError as x:
            errs.append(f"{lid}: not valid JSON ({x})")
            continue
        errs += check_plan(cid, lid, p, course, titles)
    return errs, len(files)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if "--plans" in args:
        i = args.index("--plans")
        jobs = [(args[0], lambda cid=args[0]: validate_drafts(cid, args[i + 1:]))]
    else:
        ids = sorted(p.stem for p in STUDY.glob("*.json")) if "--all" in args else args
        jobs = [(cid, lambda cid=cid: validate(cid)) for cid in ids]
    if not jobs:
        sys.exit(__doc__)
    bad = 0
    for cid, job in jobs:
        errs, n = job()
        if errs:
            bad += 1
            print(f"FAIL {cid}")
            for x in errs:
                print("  -", x)
        else:
            print(f"OK  {cid}: {n} lecture plans")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
