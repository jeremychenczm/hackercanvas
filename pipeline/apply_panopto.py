"""Attach official Panopto recordings to lectures, using pipeline/panopto_matches/<course>.json.

    python -I pipeline/apply_panopto.py            # every match file
    python -I pipeline/apply_panopto.py <id> ...   # just these courses

A match file names sessions by their Panopto title, so a person can review it:
  {"course": "<id>", "host": "<school>.hosted.panopto.com", "folder": "<folder id>",
   "folderPage": "<course page that links the folder>", "term": "Fall 2015", "note": "...",
   "lectures": {"l01": ["<session title>"], "l02": ["<part 1 title>", "<part 2 title>"]},
   "older": [{"sessions": ["<session title>"], "title": "..."}]}      (no matching lecture -> "Older recordings")

Titles are resolved to session ids through pipeline/cache/panopto/<course>.json,
which fetch_panopto.py saves. Lectures that get a Panopto video lose any YouTube
video they had; this is for courses whose newest public recordings are on Panopto.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MATCH_DIR = ROOT / "pipeline" / "panopto_matches"
CACHE = ROOT / "pipeline" / "cache" / "panopto"


def apply(m):
    cid = m["course"]
    path = ROOT / "data" / "courses" / f"{cid}.json"
    c = json.loads(path.read_text("utf-8"))
    listing = json.loads((CACHE / f"{cid}.json").read_text("utf-8"))
    by_name = {s["name"]: s["id"] for s in listing["sessions"]}
    missing = [t for ts in list(m["lectures"].values()) + [g["sessions"] for g in m.get("older", [])] for t in ts if t not in by_name]
    if missing:
        sys.exit(f"{cid}: sessions not in the cached folder listing: {missing}")
    term = None if m["term"] == c["term"] else m["term"]
    host = m["host"]

    c["modules"] = [mod for mod in c["modules"] if not mod["title"].startswith("Older recordings")]
    c["lectures"] = {k: v for k, v in c["lectures"].items() if not k.startswith("r")}
    for l in c["lectures"].values():
        l.pop("panopto", None)
    for lid, titles in m["lectures"].items():
        l = c["lectures"][lid]
        ids = [by_name[t] for t in titles]
        l.update({"youtube": None, "videoParts": [], "playlist": None, "videoTerm": term,
                  "panopto": {"host": host, "id": ids[0], "parts": ids[1:]}})
        l.pop("embed", None)
    for lid, l in c["lectures"].items():
        if lid not in m["lectures"] and not (l.get("youtube") or l.get("playlist")):
            l["videoTerm"] = None

    rec_items = []
    for n, g in enumerate(m.get("older", []), start=1):
        ids = [by_name[t] for t in g["sessions"]]
        rid = f"r{n:02d}"
        c["lectures"][rid] = {
            "num": n, "title": g["title"], "date": None, "lecturer": None, "youtube": None, "videoParts": [],
            "playlist": None, "videoTerm": term or c["term"], "slides": None, "notes": None, "readings": [], "links": [],
            "description": None, "panopto": {"host": host, "id": ids[0], "parts": ids[1:]},
        }
        rec_items.append({"type": "lecture", "id": rid})
    if rec_items:
        c["modules"].append({"title": f"Older recordings · {m['term']}", "items": rec_items})

    vids = [l for l in c["lectures"].values() if l.get("youtube") or l.get("playlist") or l.get("panopto")]
    old = [l for l in vids if l.get("videoTerm")]
    status = "none" if not vids else "latest" if not old else "older" if len(old) == len(vids) else "mixed"
    c["video"] = {"status": status, "term": m["term"] if status in ("older", "mixed") else None, "playlist": None,
                  "panoptoFolder": {"host": host, "id": m["folder"], "page": m.get("folderPage")}, "note": m["note"]}
    path.write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")
    main_ids = [k for k in c["lectures"] if not k.startswith("r")]
    print(f"{cid}: {sum(1 for k in main_ids if c['lectures'][k].get('panopto'))} of {len(main_ids)} lectures have a Panopto video, "
          f"{len(rec_items)} older recordings, status={status}")


def main():
    files = [MATCH_DIR / f"{a}.json" for a in sys.argv[1:]] or sorted(MATCH_DIR.glob("*.json"))
    sys.stdout.reconfigure(encoding="utf-8")
    for f in files:
        apply(json.loads(f.read_text("utf-8")))


if __name__ == "__main__":
    main()
