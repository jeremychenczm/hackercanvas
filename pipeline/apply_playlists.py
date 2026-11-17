"""Attach YouTube playlist videos to lectures, using pipeline/playlist_matches/<course>.json.

    python -I pipeline/apply_playlists.py            # every match file
    python -I pipeline/apply_playlists.py <id> ...   # just these courses

A match file:
  {"course": "<id>", "mode": "replace" | "merge", "note": "...",
   "sources": [ {"playlist": "<list id>", "term": "Autumn 2025",
                 "termByTitle": {"| 2023 |": "Winter 2023"},          (optional)
                 "lectures": {"l01": [1], "l02": [4, 5, 6]},          (playlist positions, 1-based; several = parts)
                 "older": [{"positions": [9], "title": "..."}]} ]}    (no matching lecture -> "Older recordings")

A position can also be a video id ("l01": ["DGI4vucR71w"]). Use ids for playlists that add new
videos at the top (Stanford Online does), since every upload shifts the positions there.

mode "replace": clear every lecture's video first (videos come only from the sources).
mode "merge":   keep videos already on lectures; only fill lectures listed in the sources.
Sources are listed newest first; a term equal to the course term counts as the latest
offering (videoTerm null). Needs the playlist files saved by fetch_youtube.py.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MATCH_DIR = ROOT / "pipeline" / "playlist_matches"


def clean_title(t: str) -> str:
    parts = [x.strip() for x in t.split("|")] if "|" in t else [t]
    t = next((x for x in parts if re.search(r"\blecture\b|\blec\.", x, re.I)), parts[0])  # the part naming the lecture
    t = re.sub(r"^\d+\.\s*", "", t)
    t = re.sub(r"^CS ?\d+\w*:\s*", "", t)
    t = re.sub(r"\s*-\s*Robots That Learn.*$", "", t)
    return t.strip()


def apply(m):
    cid = m["course"]
    path = ROOT / "data" / "courses" / f"{cid}.json"
    c = json.loads(path.read_text("utf-8"))
    c["modules"] = [mod for mod in c["modules"] if not mod["title"].startswith("Older recordings")]
    c["lectures"] = {k: v for k, v in c["lectures"].items() if not k.startswith("r")}
    if m.get("mode", "replace") == "replace":
        for l in c["lectures"].values():
            l.update({"youtube": None, "videoParts": [], "videoTerm": None, "playlist": None})

    rec_items, older_terms, n_rec = [], [], 0
    for src in m["sources"]:
        items = json.loads((ROOT / "pipeline" / "cache" / "pages" / cid / f"youtube-playlist-{src['playlist']}.json").read_text("utf-8"))
        by_pos = {it["position"]: it for it in items} | {it["videoId"]: it for it in items}  # a position or a video id

        def term_of(pos):
            t = next((t for k, t in (src.get("termByTitle") or {}).items() if k in by_pos[pos]["title"]), src["term"])
            return None if t == c["term"] else t

        for lid, positions in src.get("lectures", {}).items():
            l = c["lectures"][lid]
            if l.get("youtube"):
                continue  # an earlier (newer) source or the course page already gave this lecture a video
            ids = [by_pos[p]["videoId"] for p in positions]
            l["youtube"], l["videoParts"], l["videoTerm"], l["playlist"] = ids[0], ids[1:], term_of(positions[0]), None
        for g in src.get("older", []):
            n_rec += 1
            ids = [by_pos[p]["videoId"] for p in g["positions"]]
            term = term_of(g["positions"][0]) or c["term"]
            older_terms.append(term)
            rid = f"r{n_rec:02d}"
            c["lectures"][rid] = {
                "num": n_rec, "title": g.get("title") or clean_title(by_pos[g["positions"][0]]["title"]),
                "date": None, "lecturer": None, "youtube": ids[0], "videoParts": ids[1:], "playlist": None,
                "videoTerm": term, "slides": None, "notes": None, "readings": [], "links": [], "description": None,
            }
            rec_items.append({"type": "lecture", "id": rid})
    if rec_items:
        c["modules"].append({"title": "Older recordings · " + " / ".join(dict.fromkeys(older_terms)), "items": rec_items})

    vids = [l for l in c["lectures"].values() if l.get("youtube") or l.get("playlist")]
    old = [l for l in vids if l.get("videoTerm")]
    status = "none" if not vids else "latest" if not old else "older" if len(old) == len(vids) else "mixed"
    older_term = next((s["term"] for s in m["sources"] if s["term"] != c["term"]), None)
    c["video"] = {"status": status, "term": older_term if status in ("older", "mixed") else None,
                  "playlist": m["sources"][0]["playlist"], "note": m["note"]}
    path.write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")
    main_lectures = [k for k in c["lectures"] if not k.startswith("r")]
    print(f"{cid}: {sum(1 for k in main_lectures if c['lectures'][k].get('youtube'))} of {len(main_lectures)} lectures have video "
          f"({len(old)} from older terms), {len(rec_items)} older recordings, status={status}")


def main():
    files = [MATCH_DIR / f"{a}.json" for a in sys.argv[1:]] or sorted(MATCH_DIR.glob("*.json"))
    for f in files:
        apply(json.loads(f.read_text("utf-8")))


if __name__ == "__main__":
    main()
