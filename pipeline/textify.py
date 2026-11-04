"""Print a cached page as compact text with absolute links, for reading.

    python -I pipeline/textify.py <course-id> <file-name> [--from N] [--max N]

Links print as [text](absolute-url), iframes as [iframe](src), table cells
are separated by " | ". Scripts and styles are dropped. YouTube feeds (.xml)
print one "video <id> | <title>" line per entry.
"""
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "pipeline" / "cache" / "pages"
BLOCK = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "header", "footer", "table", "ul", "ol", "dl", "dt", "dd", "hr", "pre", "blockquote", "main", "nav"}
SKIP = {"script", "style", "noscript", "svg", "head"}


class Text(HTMLParser):
    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.out, self.skip, self.link, self.link_text = base, [], 0, None, []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag in BLOCK:
            self.out.append("\n")
        if tag in ("td", "th"):
            self.out.append(" | ")
        if tag == "a" and a.get("href") and not a["href"].startswith(("javascript:", "#")):
            self.link, self.link_text = urljoin(self.base, a["href"].strip()), []
        if tag in ("iframe", "embed", "source", "video") and a.get("src"):
            self.out.append(f" [{tag}]({urljoin(self.base, a['src'].strip())}) ")
        if tag in ("h1", "h2", "h3", "h4"):
            self.out.append("#" * int(tag[1]) + " ")

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag == "a" and self.link:
            label = " ".join("".join(self.link_text).split()) or "link"
            self.out.append(f"[{label}]({self.link})")
            self.link = None
        if tag in BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if self.skip:
            return
        if self.link is not None:
            self.link_text.append(data)
        else:
            self.out.append(data)

    def text(self):
        s = "".join(self.out)
        s = re.sub(r"[ \t\r\f\v]+", " ", s)
        s = re.sub(r" *\n *", "\n", s)
        return re.sub(r"\n{3,}", "\n\n", s).strip()


def feed_text(raw: str) -> str:
    lines = []
    for entry in re.findall(r"<entry>(.*?)</entry>", raw, re.S):
        vid = re.search(r"<yt:videoId>([\w-]{11})</yt:videoId>", entry)
        title = re.search(r"<title>(.*?)</title>", entry, re.S)
        date = re.search(r"<published>(\d{4}-\d{2}-\d{2})", entry)
        if vid:
            lines.append(f"video {vid.group(1)} | {html.unescape(title.group(1)) if title else ''} | {date.group(1) if date else ''}")
    return "\n".join(lines) or raw[:2000]


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    course, name = sys.argv[1], sys.argv[2]
    start = int(sys.argv[sys.argv.index("--from") + 1]) if "--from" in sys.argv else 0
    limit = int(sys.argv[sys.argv.index("--max") + 1]) if "--max" in sys.argv else 60000
    folder = CACHE / course
    index = json.loads((folder / "_sources.json").read_text("utf-8"))
    base = index.get(name, {}).get("final") or index.get(name, {}).get("url") or ""
    raw = (folder / name).read_text("utf-8", "replace")
    if name.endswith(".xml"):
        out = feed_text(raw)
    else:
        p = Text(base)
        p.feed(raw)
        out = p.text()
    chunk = out[start:start + limit]
    sys.stdout.reconfigure(encoding="utf-8")
    print(chunk)
    if start + limit < len(out):
        print(f"\n[... {len(out) - start - limit} more characters; rerun with --from {start + limit}]")


if __name__ == "__main__":
    main()
