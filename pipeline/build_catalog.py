"""Build data/catalog.json from every data/courses/<id>.json (+ reviews if present).

    python -I pipeline/build_catalog.py

Also gives each course a card color if it has none, and computes stats.
The catalog is sorted newest course first (by first-offered date).
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
REVIEWS = ROOT / "data" / "reviews"
PALETTE = ["#C0392B", "#7D3C98", "#1E8449", "#A93226", "#1F618D", "#B9770E", "#117A65", "#6C3483",
           "#CA6F1E", "#2E4053", "#922B21", "#148F77", "#2874A6", "#7B241C", "#5B2C6F", "#196F3D",
           "#AF601A", "#21618C", "#943126", "#0E6655"]


def has_video(l):
    return bool(l.get("youtube") or l.get("playlist") or l.get("panopto"))


def panopto_thumb(p):
    # Panopto's frame grabber redirects to a public CDN image for public sessions.
    return f"https://{p['host']}/Panopto/Services/FrameGrabber.svc/FrameRedirect?objectId={p['id']}&mode=Delivery"


def stats(c):
    ls = list(c["lectures"].values())
    study = ROOT / "data" / "study" / f"{c['id']}.json"  # written per pipeline/STUDY_PROMPT.md
    s = {
        "lectures": len(ls),
        "videos": sum(1 for l in ls if has_video(l)),
        "olderVideos": sum(1 for l in ls if has_video(l) and l.get("videoTerm")),
        "slides": sum(1 for l in ls if l.get("slides")),
        "assignments": len(c.get("assignments") or []),
    }
    if study.exists():
        s["study"] = len(json.loads(study.read_text("utf-8"))["lectures"])
    return s


def main():
    catalog = []
    for path in sorted(COURSES.glob("*.json")):
        c = json.loads(path.read_text("utf-8"))
        changed = False
        card_path = ROOT / "pipeline" / "cards" / f"{c['id']}.json"  # written by the card pass (see pipeline/CARD_PROMPT.md)
        if card_path.exists():
            card = {k: v for k, v in json.loads(card_path.read_text("utf-8")).items() if k != "course"}
            if c.get("card") != card:
                c["card"], changed = card, True
        if not c.get("color"):
            c["color"] = PALETTE[int(hashlib.md5(c["id"].encode()).hexdigest(), 16) % len(PALETTE)]
            changed = True
        s = stats(c)
        if c.get("stats") != s:
            c["stats"], changed = s, True
        if changed:
            path.write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")
        ordered = [c["lectures"][i["id"]] for m in c["modules"] for i in m["items"] if i.get("type") == "lecture"]
        cover = next((l["youtube"] for l in ordered if l.get("youtube") and not l.get("videoTerm")), None) \
            or next((l["youtube"] for l in ordered if l.get("youtube")), None)
        cover_img = None if cover else next((panopto_thumb(l["panopto"]) for l in ordered if l.get("panopto")), None)
        entry = {k: c.get(k) for k in ("id", "code", "name", "school", "schoolShort", "term", "topic", "color",
                                        "instructors", "officialUrl", "firstOffered", "firstOfferedYear", "firstOfferedMonth", "formerly")}
        entry["topics"] = (c.get("card") or {}).get("topics") or [c.get("topic")]
        entry.update({"stats": s, "cover": cover, "coverImg": cover_img, "video": c.get("video") or {"status": "latest" if s["videos"] else "none"}})
        rpath = REVIEWS / f"{c['id']}.json"
        if rpath.exists():
            r = json.loads(rpath.read_text("utf-8"))
            c_ = r["counts"]
            entry["hn"] = {"grade": r["grade"], "score": r["score"], "hnScore": r.get("hnScore", 0),
                           "people": c_["people"], "mentions": c_.get("mentions", 0), "mentionPeople": c_.get("mentionPeople", 0)}
        catalog.append(entry)
    catalog.sort(key=lambda e: (-(e.get("firstOfferedYear") or 0), -(e.get("firstOfferedMonth") or 0), e["id"]))
    (ROOT / "data" / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=1), "utf-8")
    print(f"catalog: {len(catalog)} courses, {sum(e['stats']['lectures'] for e in catalog)} lectures, "
          f"{sum(e['stats']['videos'] for e in catalog)} videos, {sum(1 for e in catalog if e.get('hn'))} with HN reviews")


if __name__ == "__main__":
    main()
