# Course extraction spec

How to turn one public university course into `data/courses/<id>.json`. Read the whole spec before you start.

## Tools (run from `C:\Develop-document\hackercanvas`)

| Command | What it does |
|---|---|
| `python -I pipeline/fetch.py <id> <url> [<url> ...]` | Saves pages to `pipeline/cache/pages/<id>/` and records each file's URL. |
| `python -I pipeline/textify.py <id> <file> [--from N]` | Prints a saved page as text with `[text](absolute-url)` links. Read pages this way, not as raw HTML. |
| `python -I pipeline/validate_course.py <id>` | Checks the shape and the provenance of the course file. |

Rules for the tools:
- Fetch only with `fetch.py`. The validator only trusts pages saved by it.
- Every URL, YouTube video id and playlist id in your JSON must appear on a page you fetched. Copy URLs from `textify.py` output. Never type or guess one.
- Do not fetch PDFs, videos or any youtube.com page. YouTube's RSS feeds no longer work (they return 404), so video ids must come from the course's own pages.
- Put any helper script in `pipeline/cache/work/<id>/` and delete it when you finish.
- Change only `data/courses/<id>.json` and `pipeline/cache/`. Do not touch other courses, the catalog or the front end.

## Which site

Build from the course's own site: the page with the schedule. A directory listing (an "Index of" page of
files) is never the course site, even when it holds the slides.

Stanford courses often keep their real site away from `web.stanford.edu/class/<code>/`. Before you use
that path, check `<code>.stanford.edu` (CS329Z: `cs329z.stanford.edu`), `stanford-<code>.github.io`
(CS336) and any link the `web.stanford.edu` page gives. Stanford Online also posts lectures on YouTube
that course sites don't link, so sweep its channel too (`youtube_sweep.py`).

## Which offering

1. **Materials** (schedule, slides, notes, readings, assignments) come from the **newest offering** with a public site. An in-progress term is fine. List every scheduled lecture and leave unposted materials as `null`.
   - If the newest offering's materials are all behind a login, use the newest offering whose lecture materials are public, and set `term` to that offering.
2. **Videos**:
   - If the newest offering has public YouTube videos, use them and leave `videoTerm` null.
   - If it has none, find the newest **older** offering with public YouTube videos. Attach each old video to the newest-term lecture on the same topic, and set `videoTerm` to the old term (for example `"Fall 2023"`). Match only when the topic clearly matches.
   - Old videos with no match go in a last module titled `Older recordings · <term>`, as lectures `r01`, `r02`, … with `youtube` + `videoTerm` and no slides.
   - Videos on other hosts (Panopto, Kaltura, bilibili, …) that need no login can be a `links` entry `{"title": "Video (Panopto)", "url": …, "kind": "link"}`. Skip videos that need a login.
   - If the page links only a whole-course playlist, put its id in `video.playlist`. Also give each lecture `"playlist": {"list": "<ID>", "index": N}` (N starts at 1), but only when the page clearly says the playlist holds the lectures in order. Otherwise leave lecture videos null.
3. **Video status** goes in the `video` object: `latest` (all from the newest term), `older` (all from older terms), `mixed` (both) or `none`.
4. **Assignments no offering posts publicly** (for example CS229, whose handouts go out only on Gradescope): students' GitHub copies may stand in.
   - Read the quarter from the handout source (`\def\qtr{...}` in `psN.tex`), not from the repo name.
   - Prefer a complete set from the same instructors as the newest offering. Use it only when its main content matches the newest offering's topics and the other recent sets: compare the problems themselves, not just their names.
   - Link the handout only: a PDF with no answers in it, or a starter folder whose `*-sol.tex` files are empty. Never link solutions.
   - Put the term in each title (`Problem Set 1 (Spring 2023)`), set `"unofficial": true`, and place each set after the newest-term lecture that covers it.

Skip the course (write no file) when nothing useful is public, for example when everything is behind Canvas or another login. Report the reason.

## Shape

```json
{
 "id": "cmu-15445",
 "code": "15-445/645",
 "name": "Database Systems",
 "school": "Carnegie Mellon University",
 "schoolShort": "CMU",
 "topic": "Databases",
 "term": "Fall 2026",
 "termStart": "2026-08-24",
 "firstOffered": "Fall 2017", "firstOfferedYear": 2017, "firstOfferedMonth": 9,
 "instructors": ["Andy Pavlo"],
 "language": "C++",
 "prerequisites": "15-213",
 "formerly": null,
 "officialUrl": "https://15445.courses.cs.cmu.edu/fall2026/",
 "sourceUrl": "https://15445.courses.cs.cmu.edu/fall2026/schedule.html",
 "license": "Materials belong to the course staff. HackerCanvas links to them; it does not copy files.",
 "summary": "Two or three plain sentences in your own words: what the course covers and what students build.",
 "hnAliases": ["15-445", "BusTub", "CMU database course"],
 "hnMatch": "\\b15-?445\\b|bustub",
 "video": {"status": "older", "term": "Fall 2025", "playlist": null, "note": "Fall 2026 lectures are not recorded yet; videos are from Fall 2025."},
 "modules": [
  {"title": "Week 1 · Aug 24", "items": [
    {"type": "lecture", "id": "l01"},
    {"type": "assignment", "title": "Project #0: C++ Primer", "url": "https://..."},
    {"type": "event", "title": "Labor Day: no class"}
  ]}
 ],
 "lectures": {
  "l01": {
   "num": 1, "title": "Relational Model & Algebra", "date": "2026-08-24", "lecturer": null,
   "youtube": "7NPIENPr-zk", "videoParts": [], "playlist": null, "videoTerm": "Fall 2025",
   "slides": "https://.../slides/01-relationalmodel.pdf", "notes": "https://.../notes/01-relationalmodel.pdf",
   "readings": [{"title": "Textbook: Chapters 1-2", "url": null}],
   "links": [{"title": "Lecture code", "url": "https://...", "kind": "code"}],
   "description": null
  }
 },
 "assignments": [{"title": "Project #0: C++ Primer", "url": "https://...", "assigned": "2026-08-24", "due": "2026-09-07"}],
 "fetched": "2026-11-03"
}
```

Field rules:
- `id`: the id you were given.
- `topic`: exactly one of: Intro CS, Programming & SWE, Algorithms & Theory, Systems & OS, Networks, Databases, Distributed Systems, Security, PL & Compilers, Architecture, Machine Learning, Deep Learning, NLP & LLMs, AI Agents, ML Systems, Computer Vision, Robotics & RL, Graphics, Math for CS, Data Science, HCI, Tools.
- `firstOffered*`: when the course (under this or a former number) was first taught. Use the value you were given unless the course site shows a better one.
- `termStart`: the first lecture date of the newest term, or `YYYY-MM-01`.
- `lectures`:
  - Ids are `l01`, `l02`, … in teaching order. Use `w00`, `w01`, … only when the course is organized by week with one lecture per week.
  - `num` is the lecture's number. `date` is `YYYY-MM-DD` or null.
  - `description` is at most 300 characters, and only when the site gives a short abstract.
- `videoParts`: when one lecture is recorded as several videos, `youtube` is part 1 and `videoParts` lists the other parts' ids in order.
- `modules`:
  - With dates, use one module per week (weeks start on Monday): `Week N · Mon D`.
  - Without dates, use the site's own units, or groups of about four lectures (`Lectures 1–4`).
  - Every lecture appears in exactly one module.
- `assignments`: homework, projects, labs and problem sets linked from the site, with dates when listed. Also place each one in the module of the week it is assigned. Add `"unofficial": true` to a student copy (rule 4 above).
- `hnAliases`: 3–6 strings people would type on Hacker News, including former numbers and nicknames.
- `hnMatch`: a case-insensitive regex that matches those mentions but not unrelated numbers.
- Write all text in English. Keep titles as the site writes them.

## Finish

1. Run `python -I pipeline/validate_course.py <id>`. Fix every error and run it again until it prints `OK`.
2. Delete `pipeline/cache/work/<id>/`.
3. Report one line per course: `<id>: OK, N lectures, V videos (O older, term), S slides, A assignments` or `<id>: skipped (reason)`.
