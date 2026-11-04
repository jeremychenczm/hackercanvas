"""One-time move of data/reviews/<id>.labels.json to the HackerTube-style stances.

    python -I pipeline/migrate_labels.py

Old label -> new stance:
  recommend + strong -> strong_rec     recommend -> rec     mixed -> mixed
  warn -> critical                     mention -> reference other -> other
Old labels have no one-line "why"; it stays null. Files already migrated are skipped.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = {"recommend": "rec", "mixed": "mixed", "warn": "critical", "mention": "reference", "other": "other"}


def main():
    n = 0
    for p in sorted((ROOT / "data" / "reviews").glob("*.labels.json")):
        d = json.loads(p.read_text("utf-8"))
        if d.get("scheme") == "v2":
            continue
        for l in d["labels"]:
            old = l.pop("label")
            l["stance"] = "strong_rec" if old == "recommend" and l.pop("strong", False) else MAP[old]
            l.pop("strong", None)
            l.setdefault("why", None)
        d["scheme"] = "v2"
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1), "utf-8")
        n += 1
    print(f"migrated {n} label files")


if __name__ == "__main__":
    main()
