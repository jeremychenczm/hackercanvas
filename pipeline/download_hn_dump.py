"""Download the open-index/hacker-news monthly Parquet files (about 12 GB).

    python -I pipeline/download_hn_dump.py <target-dir>

Files land in <target-dir>/data/YYYY/YYYY-MM.parquet. Safe to re-run: files that
already have the size Hugging Face reports are skipped, so an interrupted run resumes.
Keep the target outside the repo (it is data, not source).
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

REPO = "https://huggingface.co/datasets/open-index/hacker-news"
UA = {"User-Agent": "HackerCanvas (personal project)"}


def list_files():
    with urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/api/datasets/open-index/hacker-news/tree/main/data", headers=UA), timeout=60) as r:
        years = [x["path"] for x in json.load(r) if x["type"] == "directory"]
    files = []
    for y in years:
        with urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/api/datasets/open-index/hacker-news/tree/main/{y}", headers=UA), timeout=60) as r:
            files += [(x["path"], x["size"]) for x in json.load(r) if x["path"].endswith(".parquet")]
    return sorted(files)


def download(path: str, size: int, target: Path):
    out = target / path
    if out.exists() and out.stat().st_size == size:
        return "skip"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".part")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{REPO}/resolve/main/{path}", headers=UA), timeout=120) as r, open(tmp, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            if tmp.stat().st_size == size:
                tmp.replace(out)
                return "ok"
        except Exception as e:  # network hiccup: retry
            print(f"  retry {path}: {e}", flush=True)
        time.sleep(5 * (attempt + 1))
    return "failed"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    target = Path(sys.argv[1])
    files = list_files()
    total = sum(s for _, s in files)
    print(f"{len(files)} files, {total / 1e9:.1f} GB -> {target}", flush=True)
    done = 0
    for path, size in files:
        status = download(path, size, target)
        done += size
        print(f"{status:6s} {path}  ({done / total:5.1%})", flush=True)


if __name__ == "__main__":
    main()
