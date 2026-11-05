"""Check data/courses/<id>.json against the spec and against the fetched pages.

    python -I pipeline/validate_course.py <course-id> [<course-id> ...]
    python -I pipeline/validate_course.py --all

Two kinds of checks:
  1. Shape: required fields, types, every lecture in exactly one module, ...
  2. Provenance: every URL, YouTube video id and playlist id in the course
     file must appear on a page saved by fetch.py for that course. This is
     what stops made-up links. A Panopto session id may instead appear in the
     folder listing saved by fetch_panopto.py (pipeline/cache/panopto/<id>.json);
     the folder id itself must be on a fetched page.
Exit code 1 if any course has errors.
"""
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import urljoin, urldefrag

ROOT = Path(__file__).resolve().parent.parent
COURSES = ROOT / "data" / "courses"
CACHE = ROOT / "pipeline" / "cache" / "pages"
TOPICS = {
    "Intro CS", "Programming & SWE", "Algorithms & Theory", "Systems & OS", "Networks", "Databases",
    "Distributed Systems", "Security", "PL & Compilers", "Architecture", "Machine Learning", "Deep Learning",
    "NLP & LLMs", "AI Agents", "ML Systems", "Computer Vision", "Robotics & RL", "Graphics", "Math for CS",
    "Data Science", "HCI", "Tools",
}
YT = re.compile(r"^[\w-]{11}$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
PANOPTO_HOST = re.compile(r"^[a-z0-9-]+\.hosted\.panopto\.com$")
PANOPTO = ROOT / "pipeline" / "cache" / "panopto"
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ATTR = re.compile(r"""(?:href|src|data-src|data-href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""", re.I)
BARE = re.compile(r"""https?://[^\s"'<>()\]]+""")
# path-like string literals in a saved JS bundle: "/slides/l01.pdf", "./notes/x.html", "hw/hw1.zip"
JS_PATH = re.compile(r"""["'`]((?:\.{0,2}/)?[\w~%-][\w~%./-]*(?:\.[A-Za-z0-9]{1,5}|/)(?:[?#][^"'`\s]*)?)["'`]""")


def norm(u: str) -> str:
    u = html.unescape(u.strip())
    u = urldefrag(u)[0]
    u = re.sub(r"^http://", "https://", u)
    return u.rstrip("/")


def page_evidence(cid: str):
    folder = CACHE / cid
    index_path = folder / "_sources.json"
    if not index_path.exists():
        return None, ""
    index = json.loads(index_path.read_text("utf-8"))
    urls, blob = set(), []
    for name, meta in index.items():
        path = folder / name
        if not path.exists():
            continue
        raw = path.read_text("utf-8", "replace")
        blob.append(raw)
        base = meta.get("final") or meta.get("url")
        urls.add(norm(meta["url"]))
        urls.add(norm(base))
        for groups in ATTR.findall(raw):  # quoted "..." / '...' or unquoted href=value
            href = next((g for g in groups if g), "")
            if href and not href.startswith(("javascript:", "mailto:", "#")):
                urls.add(norm(urljoin(base, href)))
        for bare in BARE.findall(html.unescape(raw)):
            urls.add(norm(bare.rstrip(".,;")))
        if "javascript" in (meta.get("type") or "") or name.endswith(".js"):
            # a single-page app resolves its links against the page, not the bundle: try the site root
            # and the bundle's own folder, on the bundle's host only
            root = urljoin(base, "/")
            for path in JS_PATH.findall(raw):
                if "/" in path and not path.startswith("//"):
                    urls.add(norm(urljoin(root, path.lstrip("./"))))
                    urls.add(norm(urljoin(base, path)))
    return urls, "\n".join(blob)


def validate(cid: str):
    errs, warns = [], []
    path = COURSES / f"{cid}.json"
    try:
        c = json.loads(path.read_text("utf-8"))
    except Exception as e:
        return [f"cannot read {path.name}: {e}"], [], None
    E = errs.append
    if c.get("id") != cid:
        E(f"id is {c.get('id')!r}, file is {cid}.json")
    for k in ("code", "name", "school", "schoolShort", "term", "officialUrl", "sourceUrl", "summary", "license"):
        if not isinstance(c.get(k), str) or not c[k].strip():
            E(f"missing text field: {k}")
    if c.get("topic") not in TOPICS:
        E(f"topic {c.get('topic')!r} is not in the topic list")
    y, m = c.get("firstOfferedYear"), c.get("firstOfferedMonth")
    if not isinstance(y, int) or not 1950 <= y <= 2026:
        E("firstOfferedYear must be a year")
    if not isinstance(m, int) or not 1 <= m <= 12:
        E("firstOfferedMonth must be 1-12")
    if c.get("termStart") is not None and not DATE.match(str(c.get("termStart"))):
        E("termStart must be YYYY-MM-DD or null")
    if not isinstance(c.get("instructors"), list):
        E("instructors must be a list")
    aliases = c.get("hnAliases")
    if not isinstance(aliases, list) or not aliases:
        E("hnAliases must be a non-empty list")
    try:
        rx = re.compile(c.get("hnMatch") or "", re.I)
        if not c.get("hnMatch"):
            E("hnMatch regex is missing")
        elif aliases and not any(rx.search(a) for a in aliases):
            warns.append("hnMatch matches none of the hnAliases")
    except re.error as e:
        E(f"hnMatch is not a valid regex: {e}")
    video = c.get("video") or {}
    if video.get("status") not in ("latest", "older", "mixed", "none"):
        E("video.status must be latest | older | mixed | none")

    lectures = c.get("lectures") or {}
    modules = c.get("modules") or []
    if not lectures:
        E("no lectures")
    seen = {}
    for mi, mod in enumerate(modules):
        if not isinstance(mod.get("title"), str) or not mod["title"]:
            E(f"module {mi} has no title")
        for it in mod.get("items", []):
            t = it.get("type")
            if t == "lecture":
                if it.get("id") not in lectures:
                    E(f"module {mi} points to missing lecture {it.get('id')}")
                seen[it.get("id")] = seen.get(it.get("id"), 0) + 1
            elif t == "assignment":
                if not it.get("title") or not it.get("url"):
                    E(f"module {mi} has an assignment without title/url")
            elif t == "event":
                if not it.get("title"):
                    E(f"module {mi} has an event without title")
            else:
                E(f"module {mi} has unknown item type {t!r}")
    for lid in lectures:
        if seen.get(lid) != 1:
            E(f"lecture {lid} appears in {seen.get(lid, 0)} modules (must be exactly 1)")

    urls_to_check, ids_to_check, panopto_ids = [], [], []
    folder = video.get("panoptoFolder")
    if folder:
        if not PANOPTO_HOST.match(str(folder.get("host"))) or not UUID.match(str(folder.get("id"))):
            E("video.panoptoFolder must be {host: <school>.hosted.panopto.com, id: <folder id>}")
        else:
            ids_to_check.append(("video.panoptoFolder", folder["id"]))
    for key in ("officialUrl", "sourceUrl"):
        if c.get(key):
            urls_to_check.append((key, c[key]))
    vids = older = slides = 0
    for lid, l in lectures.items():
        if not isinstance(l.get("num"), int):
            E(f"{lid}: num must be an integer")
        if not l.get("title"):
            E(f"{lid}: empty title")
        if l.get("date") is not None and not DATE.match(str(l["date"])):
            E(f"{lid}: date must be YYYY-MM-DD or null")
        if l.get("youtube"):
            if not YT.match(l["youtube"]):
                E(f"{lid}: youtube id {l['youtube']!r} is not 11 characters")
            ids_to_check.append((f"{lid}.youtube", l["youtube"]))
        parts = l.get("videoParts") or []
        if parts and not l.get("youtube"):
            E(f"{lid}: videoParts set but no main youtube id")
        for i, part in enumerate(parts, start=2):
            if not isinstance(part, str) or not YT.match(part):
                E(f"{lid}: videoParts item {part!r} is not an 11-character id")
            else:
                ids_to_check.append((f"{lid}.videoParts[{i}]", part))
        pl = l.get("playlist")
        if pl:
            if not isinstance(pl.get("list"), str) or not isinstance(pl.get("index"), int) or pl["index"] < 1:
                E(f"{lid}: playlist must be {{list: str, index: int >= 1}}")
            else:
                ids_to_check.append((f"{lid}.playlist", pl["list"]))
        pn = l.get("panopto")
        if pn:
            ok = PANOPTO_HOST.match(str(pn.get("host"))) and UUID.match(str(pn.get("id"))) \
                and all(UUID.match(str(x)) for x in pn.get("parts") or [])
            if not ok:
                E(f"{lid}: panopto must be {{host: <school>.hosted.panopto.com, id: <session id>, parts: [<session id>]}}")
            elif l.get("youtube") or pl:
                E(f"{lid}: has both a Panopto and a YouTube video")
            else:
                panopto_ids += [(f"{lid}.panopto", x) for x in [pn["id"], *(pn.get("parts") or [])]]
        if l.get("youtube") or pl or pn:
            vids += 1
            if l.get("videoTerm"):
                older += 1
                if l["videoTerm"] == c.get("term"):
                    warns.append(f"{lid}: videoTerm equals the course term; leave videoTerm null for latest-term videos")
        elif l.get("videoTerm"):
            E(f"{lid}: videoTerm set but no video")
        if l.get("slides"):
            slides += 1
        for k in ("slides", "notes"):
            if l.get(k):
                urls_to_check.append((f"{lid}.{k}", l[k]))
        for r in l.get("readings") or []:
            if not r.get("title"):
                E(f"{lid}: reading without title")
            if r.get("url"):
                urls_to_check.append((f"{lid}.reading", r["url"]))
        for x in l.get("links") or []:
            if not x.get("title") or not x.get("url"):
                E(f"{lid}: link without title/url")
            else:
                urls_to_check.append((f"{lid}.link", x["url"]))
    for a in c.get("assignments") or []:
        if not a.get("title") or not a.get("url"):
            E("assignment without title/url")
        else:
            urls_to_check.append(("assignment", a["url"]))
        for k in ("assigned", "due"):
            if a.get(k) is not None and not DATE.match(str(a[k])):
                E(f"assignment {a.get('title')!r}: {k} must be YYYY-MM-DD or null")
    for mod in modules:
        for it in mod.get("items", []):
            if it.get("type") == "assignment" and it.get("url"):
                urls_to_check.append(("module assignment", it["url"]))

    st = video.get("status")
    if st == "none" and vids:
        E("video.status is none but some lectures have videos")
    if st == "latest" and older:
        E("video.status is latest but some videos have videoTerm")
    if st == "older" and vids != older:
        E("video.status is older but some videos have no videoTerm")
    if st in ("latest", "older", "mixed") and not vids:
        E(f"video.status is {st} but no lecture has a video")

    evidence, blob = page_evidence(cid)
    if evidence is None:
        E("no fetched pages (pipeline/cache/pages/<id>/_sources.json missing)")
    else:
        missing = [(w, u) for w, u in urls_to_check if norm(u) not in evidence and u not in blob]
        for w, u in missing[:15]:
            E(f"URL not found on any fetched page ({w}): {u}")
        if len(missing) > 15:
            E(f"... and {len(missing) - 15} more URLs not found")
        bad_ids = [(w, i) for w, i in ids_to_check if i not in blob]
        for w, i in bad_ids[:15]:
            E(f"video/playlist id not found on any fetched page ({w}): {i}")
        if len(bad_ids) > 15:
            E(f"... and {len(bad_ids) - 15} more ids not found")
        if panopto_ids:
            listing = PANOPTO / f"{cid}.json"
            listed = {s["id"] for s in json.loads(listing.read_text("utf-8"))["sessions"]} if listing.exists() else set()
            bad_pn = [(w, i) for w, i in panopto_ids if i not in listed and i not in blob]
            for w, i in bad_pn[:15]:
                E(f"Panopto session not in the saved folder listing or any fetched page ({w}): {i}")
            if len(bad_pn) > 15:
                E(f"... and {len(bad_pn) - 15} more Panopto ids not found")
    summary = f"{len(lectures)} lectures, {vids} with video ({older} from an older term), {slides} with slides, {len(c.get('assignments') or [])} assignments"
    return errs, warns, summary


def main():
    ids = sorted(p.stem for p in COURSES.glob("*.json")) if "--all" in sys.argv else sys.argv[1:]
    if not ids:
        sys.exit(__doc__)
    sys.stdout.reconfigure(encoding="utf-8")
    bad = 0
    for cid in ids:
        errs, warns, summary = validate(cid)
        status = "OK " if not errs else "ERR"
        print(f"{status} {cid}: {summary or ''}")
        for e in errs:
            print(f"    error: {e}")
        for w in warns:
            print(f"    warn:  {w}")
        bad += bool(errs)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
