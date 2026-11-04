"""Flag courses whose fetched pages link to a NEWER offering than the one we used.

    python -I pipeline/check_newer_terms.py

For every course it reads the links on its cached pages, finds term names in the
link text or URL ("Spring 2026", "fa26", "spr26", "/2026/", ...) and reports links
to terms newer than the course's `term` that were never fetched.
"""
import html
import json
import re
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
CACHE = ROOT / "pipeline" / "cache" / "pages"
SEASON = {"winter": 0.0, "wi": 0.0, "win": 0.0, "w": 0.0, "iap": 0.0, "hilary": 0.0, "january": 0.0,
          "spring": 0.25, "sp": 0.25, "spr": 0.25, "s": 0.25,
          "summer": 0.5, "su": 0.5, "sum": 0.5,
          "fall": 0.75, "autumn": 0.75, "fa": 0.75, "f": 0.75, "aut": 0.75, "michaelmas": 0.75}
A_RE = re.compile(r'<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))[^>]*>(.*?)</a>', re.S | re.I)
WORD_TERM = re.compile(r"\b(winter|spring|summer|fall|autumn|iap|hilary|michaelmas)[\s_-]*'?(20\d\d|\d\d)\b", re.I)
URL_TERM = re.compile(r"(?<![a-z])(fa|sp|su|wi|spr|win|sum|aut|f|s|w)[_-]?(2[0-9])(?![0-9])", re.I)
URL_FULL = re.compile(r"(spring|summer|fall|autumn|winter)[_-]?(20\d\d)", re.I)


def value(season: str, year: str) -> float:
    y = int(year)
    y = y + 2000 if y < 100 else y
    return y + SEASON.get(season.lower(), 0.0)


def term_value(term: str):
    m = WORD_TERM.search(term or "")
    if m:
        return value(m.group(1), m.group(2))
    m = re.search(r"(20\d\d)", term or "")
    return float(m.group(1)) if m else None


def terms_in(text: str, url: str):
    found = [value(s, y) for s, y in WORD_TERM.findall(text)]
    tail = url.split("://", 1)[-1].split("/", 1)[-1]  # ignore the host name
    found += [value(s, y) for s, y in URL_FULL.findall(tail)]
    found += [value(s, y) for s, y in URL_TERM.findall(tail)]
    return found


def main():
    flagged = 0
    for path in sorted(COURSES.glob("*.json")):
        c = json.loads(path.read_text("utf-8"))
        ours = term_value(c.get("term"))
        folder = CACHE / c["id"]
        index_path = folder / "_sources.json"
        if ours is None or not index_path.exists():
            continue
        index = json.loads(index_path.read_text("utf-8"))
        fetched = {m["url"].rstrip("/") for m in index.values()} | {(m.get("final") or "").rstrip("/") for m in index.values()}
        newer = {}
        for name, meta in index.items():
            if not name.endswith(".html"):
                continue
            raw = (folder / name).read_text("utf-8", "replace")
            base = meta.get("final") or meta["url"]
            for g1, g2, g3, label in A_RE.findall(raw):
                href = html.unescape(g1 or g2 or g3 or "").strip()
                if not href or href.startswith(("#", "mailto:", "javascript:")) or re.search(r"\.(pdf|zip|pptx?|ipynb|png|jpg)$", href, re.I):
                    continue
                url = urljoin(base, href)
                text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", label)).split())
                vals = [v for v in terms_in(text, url) if v > ours + 0.01]
                if vals and url.rstrip("/") not in fetched:
                    newer.setdefault(url, (max(vals), text[:60]))
        if newer:
            flagged += 1
            best = sorted(newer.items(), key=lambda kv: -kv[1][0])[:4]
            print(f"{c['id']:28s} ours={c['term']}")
            for url, (v, text) in best:
                print(f"    {v:7.2f}  {text!r:40.40s}  {url}")
    print(f"\n{flagged} courses link to a newer offering that was not fetched")


if __name__ == "__main__":
    main()
