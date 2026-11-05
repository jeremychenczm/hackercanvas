"""List the sessions in a public Panopto folder and save them as provenance.

    python -I pipeline/fetch_panopto.py <course-id> <host> <folder-id>
    python -I pipeline/fetch_panopto.py cmu-15213 scs.hosted.panopto.com b96d90ae-9871-4fae-91e2-b1627b43e25e

Some schools post official lecture recordings in a public Panopto folder and
link only the folder from the course page (CMU 15-213 Fall 2015 does this).
This asks Panopto's own listing endpoint for the folder's sessions and saves
the raw response to pipeline/cache/panopto/<course-id>.json, so
validate_course.py accepts the session ids. A folder that needs a login
returns no sessions. The folder id itself must appear on a fetched course page.
"""
import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pipeline" / "cache" / "panopto"
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
HOST = re.compile(r"^[a-z0-9-]+\.hosted\.panopto\.com$")


def sessions(host: str, folder: str):
    results, page = [], 0
    while True:
        body = {"queryParameters": {"query": None, "sortColumn": 1, "sortAscending": True, "maxResults": 100, "page": page,
                                    "startDate": None, "endDate": None, "folderID": folder, "bookmarked": False,
                                    "getFolderData": True, "isSharedWithMe": False, "includePlaylists": True}}
        req = urllib.request.Request(f"https://{host}/Panopto/Services/Data.svc/GetSessions", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", "User-Agent": "HackerCanvas/0.1"})
        with urllib.request.urlopen(req, timeout=40) as r:
            d = json.load(r).get("d") or {}
        batch = d.get("Results") or []
        results += batch
        if not batch or len(results) >= (d.get("TotalNumber") or 0):
            return results
        page += 1


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    cid, host, folder = sys.argv[1:]
    if not HOST.match(host) or not UUID.match(folder):
        sys.exit("host must be <school>.hosted.panopto.com and folder a Panopto folder id")
    items = sessions(host, folder)
    keep = [{"id": s["DeliveryID"], "name": s.get("SessionName"), "folder": s.get("FolderName"),
             "duration": s.get("Duration"), "started": s.get("StartTime")} for s in items]
    OUT.mkdir(parents=True, exist_ok=True)
    out = {"host": host, "folder": folder, "fetched": dt.date.today().isoformat(), "sessions": keep}
    (OUT / f"{cid}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"{cid}: {len(keep)} public sessions in folder {folder} -> pipeline/cache/panopto/{cid}.json")


if __name__ == "__main__":
    main()
