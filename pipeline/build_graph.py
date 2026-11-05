"""Build data/graph.json for the course map (constellations of courses).

    python -I pipeline/build_graph.py

Nodes: every course, grouped into constellations by topic.
Edges:
  prereq   from pipeline/prereqs/<id>.json, only when the prerequisite is a course in
           the catalog (catalogId). Direction: prerequisite -> course. Keeps the quote
           and source URL so the map can show where the rule comes from.
           Alternatives ("CS 109 or STATS 116") share an "anyOf" key in the prereq file;
           those edges carry anyOf = "<course>:<key>", and graph["anyOf"] lists every
           alternative in the group, also the ones outside the catalog.
  related  from data/related.json (the same HN users recommend both courses).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONSTELLATIONS = {
    "Foundations": ["Intro CS", "Programming & SWE", "Tools", "Math for CS", "Algorithms & Theory"],
    "Systems": ["Systems & OS", "Architecture", "Networks", "Distributed Systems", "Databases", "Security", "PL & Compilers", "Graphics", "HCI"],
    "Machine Learning": ["Machine Learning", "Deep Learning", "Computer Vision", "Robotics & RL", "Data Science"],
    "LLMs & Agents": ["NLP & LLMs", "AI Agents", "ML Systems"],
}
GROUP_OF = {t: g for g, ts in CONSTELLATIONS.items() for t in ts}


def main():
    catalog = json.loads((ROOT / "data" / "catalog.json").read_text("utf-8"))
    ids = {c["id"] for c in catalog}
    nodes = [{"id": c["id"], "code": c["code"], "school": c["schoolShort"], "name": c["name"], "topic": c["topic"],
              "group": GROUP_OF.get(c["topic"], "Foundations"), "firstOfferedYear": c.get("firstOfferedYear"),
              "hnScore": (c.get("hn") or {}).get("hnScore", 0), "grade": (c.get("hn") or {}).get("grade"),
              "videos": c["stats"]["videos"]} for c in catalog]
    edges, seen, any_of = [], set(), {}
    for p in sorted((ROOT / "pipeline" / "prereqs").glob("*.json")):
        d = json.loads(p.read_text("utf-8"))
        for pr in d.get("prereqs", []):
            src, dst = pr.get("catalogId"), d["course"]
            group = f"{dst}:{pr['anyOf']}" if pr.get("anyOf") else None
            if group:  # every alternative, also those outside the catalog, so the map can say "one of"
                any_of.setdefault(group, []).append({"code": pr["code"], "id": src if src in ids else None})
            if src in ids and dst in ids and src != dst and (src, dst) not in seen:
                seen.add((src, dst))
                edge = {"type": "prereq", "source": src, "target": dst, "kind": pr.get("kind", "required"),
                        "quote": pr.get("quote"), "url": pr.get("source")}
                if group:
                    edge["anyOf"] = group
                edges.append(edge)
    rel_path = ROOT / "data" / "related.json"
    related = json.loads(rel_path.read_text("utf-8")) if rel_path.exists() else {}
    pairs = set()
    for a, lst in related.items():
        for r in lst:
            key = tuple(sorted((a, r["id"])))
            if key not in pairs and a in ids and r["id"] in ids:
                pairs.add(key)
                edges.append({"type": "related", "source": key[0], "target": key[1], "shared": r["shared"]})
    # every stated prerequisite, also those outside the catalog, for the course pages
    all_prereqs = {}
    for p in sorted((ROOT / "pipeline" / "prereqs").glob("*.json")):
        d = json.loads(p.read_text("utf-8"))
        if d.get("prereqs"):
            all_prereqs[d["course"]] = [{k: pr.get(k) for k in ("code", "school", "catalogId", "kind", "quote", "source", "anyOf")}
                                        for pr in d["prereqs"]]
    (ROOT / "data" / "prereqs.json").write_text(json.dumps(all_prereqs, ensure_ascii=False, indent=1), "utf-8")
    out = {"constellations": list(CONSTELLATIONS), "nodes": nodes, "edges": edges, "anyOf": any_of}
    (ROOT / "data" / "graph.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    n_pre = sum(1 for e in edges if e["type"] == "prereq")
    print(f"graph: {len(nodes)} courses, {n_pre} prerequisite edges, {len(edges) - n_pre} related edges")


if __name__ == "__main__":
    main()
