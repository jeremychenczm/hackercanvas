# Course card prompt

Each course gets a short card, like the video cards in HackerTube's DATA.md. The card is written from the course's own description and its Hacker News reviews. Cards live in `pipeline/cards/<id>.json`, and `build_catalog.py` merges them into the course files.

---

Write a card for each course you are given.

**Inputs**:
- `data/courses/<id>.json`: name, summary, prerequisites, lectures and assignments.
- `data/reviews/<id>.json`: HN reviews, each with `stance`, `why`, `quote`, `liked`, `caveats` and `hours`, plus `counts` and the top `liked` / `caveats`.
- `pipeline/prereqs/<id>.json`: stated prerequisites.

**Output**: `pipeline/cards/<id>.json`

```json
{"course": "<id>",
 "whyHN": "One or two sentences on why HN commenters recommend it, or null",
 "level": "Intro | Intermediate | Advanced | Graduate",
 "workload": "Light | Moderate | Heavy, plus up to 8 words, e.g. 'Heavy: weekly C labs'",
 "bestFor": "8 words or fewer, e.g. 'self-taught engineers filling systems gaps'",
 "topics": ["1 to 3 from the topic list"]}
```

**Rules**:
- `whyHN`:
  - Write it only when `counts.people` is 3 or more.
  - Base it on the reviews' `why`, `quote` and `liked` fields, in your own words. Mention a common caveat if reviewers raise one.
  - Use null when there are fewer than 3 reviewers. Never invent praise.
- `level`: base it on the prerequisites and the course number.
  - An intro course has no CS prerequisites.
  - A graduate course is a graduate-numbered course, such as Stanford 300-level, MIT 6.5xxx or 6.8xxx, CMU 10-7xx or 11-7xx, or Berkeley CS 294.
- `workload`: base it on the assignments (count and kind) and on any reviewer `hours` or caveats. Say "Moderate" if unsure.
- `topics`: 1 to 3 values from this exact list, with the course's main topic first: Intro CS, Programming & SWE, Algorithms & Theory, Systems & OS, Networks, Databases, Distributed Systems, Security, PL & Compilers, Architecture, Machine Learning, Deep Learning, NLP & LLMs, AI Agents, ML Systems, Computer Vision, Robotics & RL, Graphics, Math for CS, Data Science, HCI, Tools.
- Write in English. Do not edit any other file.
