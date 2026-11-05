"""Embed every course and lecture for semantic search (same model as HackerTube).

    .venv/Scripts/python pipeline/build_embeddings.py      # needs: pip install fastembed numpy

Model: BAAI/bge-small-en-v1.5 (384-d, CLS pooling, L2-normalized), as in HackerTube's
DATA.md. Queries are embedded the same way in the browser (transformers.js,
Xenova/bge-small-en-v1.5), with no instruction prefix.
Writes data/search/items.json (what each row is) and data/search/vectors.bin
(int8, row-major, scale 1/127). Set FASTEMBED_CACHE_PATH to keep the model off C:.
"""
import json
import os
from pathlib import Path

import numpy as np
from fastembed import TextEmbedding

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "search"


def main():
    items, texts = [], []
    for p in sorted((ROOT / "data" / "courses").glob("*.json")):
        c = json.loads(p.read_text("utf-8"))
        items.append({"t": "c", "c": c["id"], "n": f"{c['schoolShort']} {c['code']}: {c['name']}"})
        texts.append(f"{c['schoolShort']} {c['code']}: {c['name']}. {c.get('topic', '')}. {c.get('summary', '')}")
        for lid, l in c["lectures"].items():
            items.append({"t": "l", "c": c["id"], "l": lid, "n": l["title"], "k": f"{c['schoolShort']} {c['code']}", "v": bool(l.get("youtube") or l.get("playlist") or l.get("panopto"))})
            texts.append(f"{l['title']}. {l.get('description') or ''} ({c['name']})")
    model = TextEmbedding("BAAI/bge-small-en-v1.5", cache_dir=os.environ.get("FASTEMBED_CACHE_PATH"))
    vecs = np.array(list(model.embed(texts, batch_size=64)), dtype=np.float32)
    vecs /= np.linalg.norm(vecs, axis=1, keepdims=True)
    OUT.mkdir(parents=True, exist_ok=True)
    np.clip(np.round(vecs * 127), -127, 127).astype(np.int8).tofile(OUT / "vectors.bin")
    (OUT / "items.json").write_text(json.dumps({"model": "BAAI/bge-small-en-v1.5", "dim": int(vecs.shape[1]), "items": items}), "utf-8")
    print(f"{len(items)} items embedded -> data/search ({(OUT / 'vectors.bin').stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
