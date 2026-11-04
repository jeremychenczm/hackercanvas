"""Scan the full Hacker News archive for comments that name each course.

    python -I pipeline/scan_hn_dump.py <dump-dir>      # e.g. D:/hackercanvas-data/hn

Follows HackerTube's method: read every comment from the open-index/hacker-news
monthly Parquet files (see download_hn_dump.py), not a search API, so recall is
complete and the result is reproducible.

1. One combined RE2 regex (pyarrow) keeps comments that might mention any course.
2. Each course's own `hnMatch` (Python re) decides which courses a comment names.
3. Links are replaced with [LINK]; `ownChars` counts the commenter's own words.
4. Each comment's story title is found by walking `parent` up to the story.
Writes pipeline/cache/hn_dump/<course>.json, newest first.
"""
import datetime as dt
import html
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "cache" / "hn_dump"
LINK = re.compile(r"<a\b[^>]*?href=\"([^\"]*)\"[^>]*>(.*?)</a>", re.S | re.I)
LOOKAROUND = re.compile(r"\(\?<?[=!][^()]*(?:\([^()]*\)[^()]*)*\)")  # RE2 has no lookaround


def to_text(fragment: str) -> str:
    s = re.sub(r"<p>", "\n\n", fragment, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    return html.unescape(s).strip()


def iso(t) -> str:
    if t is None:
        return ""
    if isinstance(t, (int, float)):
        return dt.datetime.fromtimestamp(t, dt.timezone.utc).date().isoformat()
    return t.date().isoformat() if hasattr(t, "date") else str(t)[:10]


def main():
    dump = Path(sys.argv[1]) / "data"
    files = sorted(dump.glob("*/*.parquet"))
    courses = []
    for p in sorted((ROOT / "data" / "courses").glob("*.json")):
        c = json.loads(p.read_text("utf-8"))
        if c.get("hnMatch"):
            courses.append((c["id"], re.compile(c["hnMatch"], re.I), LOOKAROUND.sub("", c["hnMatch"])))
    prefilter = "|".join(f"(?:{r2})" for _, _, r2 in courses)
    parent_of = np.zeros(60_000_000, dtype=np.int32)  # HN item ids are below 50M as of 2026
    is_story = np.zeros(60_000_000, dtype=np.bool_)
    mentions = {cid: [] for cid, _, _ in courses}
    t0 = time.time()
    for n, f in enumerate(files, 1):
        t = pq.read_table(f, columns=["id", "type", "parent", "deleted", "dead", "by", "time", "text"])
        ids = t["id"].to_numpy(zero_copy_only=False)
        types = pc.fill_null(t["type"], 0).to_numpy(zero_copy_only=False)
        parent_of[ids] = pc.fill_null(t["parent"], 0).to_numpy(zero_copy_only=False)
        is_story[ids] = types == 1
        alive = pc.and_(pc.equal(t["type"], 2), pc.invert(pc.or_(pc.fill_null(pc.cast(t["deleted"], pa.bool_()), False),
                                                              pc.fill_null(pc.cast(t["dead"], pa.bool_()), False))))
        ct = t.filter(pc.fill_null(alive, False))
        ct = ct.filter(pc.fill_null(pc.match_substring_regex(ct["text"], prefilter, ignore_case=True), False))
        for row in ct.to_pylist():
            raw = html.unescape(row["text"] or "")
            matchable = to_text(LINK.sub(lambda m: f" {m.group(1)} {m.group(2)} ", raw))
            hit = [cid for cid, rx, _ in courses if rx.search(matchable)]
            if not hit:
                continue
            own = to_text(LINK.sub(" ", raw))
            clean = to_text(LINK.sub("[LINK]", raw))[:1500]
            rec = {"id": str(row["id"]), "author": row["by"], "date": iso(row["time"]), "parent": row["parent"],
                   "url": f"https://news.ycombinator.com/item?id={row['id']}", "text": clean, "ownChars": len(own)}
            for cid in hit:
                mentions[cid].append(rec)
        if n % 20 == 0 or n == len(files):
            print(f"{n}/{len(files)} files  {sum(map(len, mentions.values()))} course mentions  {time.time() - t0:.0f}s", flush=True)

    # story titles: walk parent pointers up to the story
    roots = {}
    for recs in mentions.values():
        for r in recs:
            node, steps = r["parent"] or 0, 0
            while node and not is_story[node] and steps < 2000:
                node, steps = int(parent_of[node]), steps + 1
            r["storyId"] = int(node) if node and is_story[node] else None
            roots[r["storyId"]] = None
    wanted = pa.array([k for k in roots if k], pa.int64())
    for f in files:
        t = pq.read_table(f, columns=["id", "type", "title"])
        t = t.filter(pc.is_in(t["id"], value_set=wanted))
        for row in t.to_pylist():
            roots[row["id"]] = row["title"]
    OUT.mkdir(parents=True, exist_ok=True)
    for cid, recs in mentions.items():
        for r in recs:
            r["story"] = roots.get(r["storyId"])
            r.pop("parent", None)
        recs.sort(key=lambda r: r["date"], reverse=True)
        (OUT / f"{cid}.json").write_text(json.dumps(recs, ensure_ascii=False, indent=1), "utf-8")
    print("done:", ", ".join(f"{cid}={len(r)}" for cid, r in sorted(mentions.items(), key=lambda kv: -len(kv[1]))[:15]), flush=True)


if __name__ == "__main__":
    main()
