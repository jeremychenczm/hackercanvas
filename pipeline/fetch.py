"""Download public course pages for one course and remember where each file came from.

    python -I pipeline/fetch.py <course-id> <url> [<url> ...]

Files go to pipeline/cache/pages/<course-id>/<name>.html (or .xml for feeds).
pipeline/cache/pages/<course-id>/_sources.json maps each file to its URL; the
validator uses it to check that every link in the course data really appears
on a fetched page. PDFs and other binaries are not saved.

JavaScript-only sites (React/Vue apps whose HTML is an empty shell) keep their
links inside the JS bundle: fetch the bundle URL named in the page's <script src>
too, and it is saved as .js so the validator can read the links in it.
"""
import datetime as dt
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "pipeline" / "cache" / "pages"
UA = "Mozilla/5.0 (compatible; HackerCanvas course index; personal non-commercial project)"
MAX_BYTES = 8 * 1024 * 1024
TEXT_TYPES = ("text/html", "application/xhtml", "text/plain", "application/xml", "text/xml", "application/atom", "application/rss", "application/json",
              "javascript", "ecmascript")


def file_name(url: str, ctype: str) -> str:
    slug = re.sub(r"^https?://", "", url)
    slug = re.sub(r"[^A-Za-z0-9]+", "-", slug).strip("-")[:70]
    h = hashlib.sha1(url.encode()).hexdigest()[:6]
    ext = (".js" if "javascript" in ctype or "ecmascript" in ctype else ".xml" if "xml" in ctype or "rss" in ctype or "atom" in ctype
           else ".json" if "json" in ctype else ".html")
    return f"{slug}-{h}{ext}"


def to_utf8(body: bytes, ctype: str) -> bytes:
    """Store every page as UTF-8 so textify and the validator can read it (some sites send UTF-16)."""
    if body.startswith((b"\xff\xfe", b"\xfe\xff")):
        enc = "utf-16"
    elif body.startswith(b"\xef\xbb\xbf"):
        return body[3:]
    else:
        m = re.search(r"charset=([\w-]+)", ctype) or re.search(rb"<meta[^>]+charset=[\"']?([\w-]+)", body[:4096], re.I)
        enc = (m.group(1).decode() if isinstance(m.group(1), bytes) else m.group(1)) if m else "utf-8"
    if enc.lower().replace("-", "") in ("utf8", ""):
        return body
    try:
        return body.decode(enc, "replace").encode("utf-8")
    except LookupError:
        return body


def fetch(course: str, url: str) -> None:
    if not re.match(r"^https?://", url):
        print(f"skip (not http): {url}")
        return
    folder = CACHE / course
    folder.mkdir(parents=True, exist_ok=True)
    index_path = folder / "_sources.json"
    index = json.loads(index_path.read_text("utf-8")) if index_path.exists() else {}
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5"})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            status, final, ctype = r.status, r.geturl(), (r.headers.get("Content-Type") or "").lower()
            body = r.read(MAX_BYTES + 1)
            if not ctype and body.lstrip()[:200].lower().startswith((b"<!doctype html", b"<html", b"<?xml")):
                ctype = "text/html"  # some servers send no Content-Type (e.g. cs229 "index.html-spr26")
            if not (ctype.startswith("text/") or any(t in ctype for t in TEXT_TYPES)):  # text/markdown, text/csv, ...
                print(f"skip ({ctype or 'unknown type'}): {url}")
                return
    except urllib.error.HTTPError as e:
        print(f"HTTP {e.code}: {url}")
        return
    except Exception as e:  # network errors, timeouts
        print(f"error {type(e).__name__}: {url} ({e})")
        return
    if len(body) > MAX_BYTES:
        print(f"skip (larger than 8 MB): {url}")
        return
    name = file_name(url, ctype)
    (folder / name).write_bytes(to_utf8(body, ctype))
    index[name] = {"url": url, "final": final, "status": status, "type": ctype.split(";")[0], "fetched": dt.date.today().isoformat()}
    index_path.write_text(json.dumps(index, indent=1), "utf-8")
    print(f"saved {course}/{name}  {len(body)//1024} KB  <- {url}" + (f"  (redirected to {final})" if final != url else ""))


def main() -> None:
    if len(sys.argv) < 3 or not re.match(r"^[a-z0-9-]+$", sys.argv[1]):
        sys.exit(__doc__)
    for i, url in enumerate(sys.argv[2:]):
        if i:
            time.sleep(0.7)  # be polite to university servers
        fetch(sys.argv[1], url)


if __name__ == "__main__":
    main()
