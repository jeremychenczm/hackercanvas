# HackerCanvas

117 public university CS courses from 21 schools in a Canvas-style layout. Each course has:

- a page per lecture with the video, slides, notes and readings in one place;
- weekly modules with done checkmarks, and a Files page with one folder per lecture;
- reviews from Hacker News comments, with a letter grade and a one-line reason for each review;
- a short card (level, workload, who it is for) and its stated prerequisites.

The site also has:
- a course map: one lane per field, with courses ordered left to right by their stated prerequisites. It also marks "any one of" alternatives and links courses recommended by the same people;
- semantic search over lectures and courses, which runs in the browser;
- a personal progress dashboard: start a course, mark lectures and assignments done by hand, and see each course's progress and next lecture. It is saved in the browser, with export and import as a JSON file, and can sync across devices through a secret GitHub Gist.

It is built the way Karpathy's HackerTube is: scan the full HN archive, let an LLM label the comments, and put a familiar UI on top. [DATA.md](DATA.md) describes the data and the method.

Live at <https://hackercanvas.com>.

## Run it

```bash
python -m http.server 8765
```

Then open <http://127.0.0.1:8765/>. Opening `index.html` directly from disk does not work, because the page loads its data with `fetch`. On Windows, Hyper-V sometimes reserves port ranges; if the port is refused (WinError 10013), pick another one, such as 8600.

The front end is static HTML, CSS and JavaScript with no build step. The map is plain DOM and SVG. The only library loaded from a CDN is transformers.js for search; its model (about 33 MB) downloads the first time someone searches.

## Update and deploy

The data is refreshed on a local computer, not on the server: `python -I pipeline/update.py` fetches new HN comments, playlist videos and course-page changes, rebuilds and validates, and lists what needs judgment. `python -I pipeline/deploy.py` then uploads `index.html`, `assets/` and `data/` (about 2 MB packed) to the server, where one read-only nginx container serves them. [pipeline/UPDATE.md](pipeline/UPDATE.md) has the full procedure.

## How courses get in

1. **Discover.** Agents list candidate courses into `pipeline/discovery/*.json`, following `pipeline/DISCOVERY_SPEC.md`:
   - first they sweep each school's official course listings (registrar and department pages, special-topics numbers);
   - then they use roundups, HN, cs-video-courses and csdiy.wiki as leads;
   - renumbered courses keep their current code.

   Every candidate URL must return HTTP 200. The first pass used only searches and memory, and it missed about 20 strong courses; see the spec.
2. **Select.** `python -I pipeline/select_courses.py --target 100` writes `pipeline/selected.json`:
   - every course first taught in 2024 or later is in;
   - the remaining places go to older courses with the strongest HN signal: comments that name them, plus a tenth of the points of the best stories that name them or link their site;
   - the order is newest course first, in waves of 20.
3. **Extract.** Agents follow `pipeline/COURSE_SPEC.md`:
   - materials come from the newest offering whose materials are public;
   - if that offering has no videos, videos come from the newest older offering that has them, and are marked with `videoTerm`.

   Agents fetch pages only with `pipeline/fetch.py` and read them with `pipeline/textify.py`.
4. **Validate.** `python -I pipeline/validate_course.py --all` checks the shape. It also checks that every URL and video id appears on a fetched page.
5. **Official YouTube channels.** Course sites often do not link their recordings.
   - `pipeline/youtube_sweep.py` lists every playlist on the official channels (Stanford Online, MIT OpenCourseWare, CS50, instructors' own channels) and matches them to course codes.
   - `pipeline/youtube_search.py` searches for the rest.
   - Matches by title go in `pipeline/playlist_matches/<id>.json`, and `pipeline/apply_playlists.py` applies them. Fan re-uploads are not used.
   - `python -I pipeline/check_videos.py --fix` drops deleted or private videos. It also marks videos whose uploader turned off embedding, and the site opens those on YouTube.

   These scripts need a YouTube Data API key in `.env` (`YOUTUBE_API_KEY=...`). The file is ignored by git.

   Some schools post official recordings in a public Panopto folder and link only the folder. CMU 15-213 does this for Fall 2015.
   - `python -I pipeline/fetch_panopto.py <id> <host> <folder>` saves the folder's session list to `pipeline/cache/panopto/<id>.json`.
   - Matches by session title go in `pipeline/panopto_matches/<id>.json`, and `python -I pipeline/apply_panopto.py` applies them.
   - The site plays these videos with Panopto's own embed player. No key is needed.
6. **HN mentions.** This step follows HackerTube's method; [DATA.md](DATA.md) has the details.
   ```bash
   python -I pipeline/download_hn_dump.py D:/hackercanvas-data/hn   # full HN archive, about 12 GB of Parquet
   python -I pipeline/scan_hn_dump.py D:/hackercanvas-data/hn       # every comment against each course's hnMatch
   python -I pipeline/fetch_hn.py                                   # Algolia, for comments newer than the archive
   python -I pipeline/sample_mentions.py                            # 100+ own characters, one per person, up to 60 per course
   ```
7. **Label and score.**
   - Claude Sonnet labels each sampled comment with `pipeline/LABELING_PROMPT.md`.
   - `python -I pipeline/build_reviews.py` builds the grade and `hnScore`.
   - `python -I pipeline/build_related.py` finds courses recommended by the same people.
8. **Cards and prerequisites.**
   - Agents write cards with `pipeline/CARD_PROMPT.md` into `pipeline/cards/`.
   - Agents write prerequisites into `pipeline/prereqs/`. Each one comes from an official course or catalog page and keeps its quote and source URL.
9. **Build.**
   ```bash
   python -I pipeline/build_catalog.py      # data/catalog.json, merges cards
   python -I pipeline/build_graph.py        # data/graph.json and data/prereqs.json for the map
   .venv/Scripts/python pipeline/build_embeddings.py   # data/search/, needs requirements.txt
   ```

Steps 1–5 need only the Python standard library. Steps 6 and 9 need the packages in `requirements.txt`.

## Files

```
index.html, assets/        static front end
data/catalog.json          one entry per course, newest first
data/courses/<id>.json     modules, lectures, assignments, video provenance, card
data/reviews/<id>.json     HN reviews, counts, grade, hnScore, liked/caveat phrases
data/graph.json            the course map: nodes and prerequisite/related edges
data/search/               search rows and int8 embeddings
pipeline/                  scripts, prompts and specs that produce data/
pipeline/cache/            fetched pages and HN scan results (ignored by git; re-run to rebuild)
deploy/                    the server's container (compose.yml) and site config (nginx.conf)
```

## Disk use

Videos are embedded from YouTube or Panopto and files are linked, so the repo is small:

| | Size |
|---|---|
| `data/` | 7 MB |
| `pipeline/cache/` (not in git) | 86 MB, mostly fetched pages |
| HN archive (outside the repo) | 12 GB; only steps 5–6 need it |
| `.venv` and search model (not in git) | 0.4 GB |

You can delete the HN archive after the scan. `download_hn_dump.py` resumes from where it stopped.

## Grade and ranking

- **Grade.**
  - A recommendation scores 1, a mixed review ½ and a critical one 0.
  - Each person counts once, and two neutral votes are added. So a course with three happy comments does not get an automatic A+.
  - The letter uses Canvas's default grading scheme (A ≥ 94%, A- ≥ 90%, B+ ≥ 87% …).
  - A course gets a grade only with 3+ reviewers in 3+ different months.
- **Most recommended.** `hnScore` = months with a recommendation + 0.5 × months with a strong recommendation. This is HackerTube's score. It rewards courses that people keep recommending year after year.

## What is in it (2026-11-04)

| | |
|---|---|
| Courses | 117 from 21 schools; 36 first taught in 2024 or later |
| Lectures | 2,734 |
| Lectures with a video | 1,228 in 63 courses; 569 of them come from an older offering |
| Slide decks / assignments | 1,553 / 850 |
| HN comments naming a course | 5,415; 3,465 labeled |
| Reviewers | 1,106; 59 courses have a grade |
| Prerequisite links / related links on the map | 109 / 22 |

On 2026-11-05 an audit found 23 strong courses that discovery had missed or the old ranking had dropped. These include CMU 11-768, MIT 6.S978, 6.851 and 6.S191, Stanford CS146S and CS193p, CMU 17-445 and Nand to Tetris. They were added by hand, and `pipeline/DISCOVERY_SPEC.md` now describes a fuller sweep. The original selection had 100 courses. Seven were skipped because nothing usable is public:
- `unc-comp790199` and `nyustern-foundationsofaiagents`: the site has only a schedule or an overview.
- `caltech-cs159`: the schedule is an embedded Google Drive file.
- `princeton-cos568`: the syllabi are Google Docs that need a login.
- `harvard-cs51`: the calendar is a JavaScript-only Google Sheet, and the slides are on Canvas.
- `cmu-15410` and `berkeley-cs164`: every lecture page needs a CMU or CalNet login.

## Known gaps

- **Videos behind a login.** 54 courses have no public video. Most record their lectures, but the recordings are on Canvas, Panopto, Kaltura or bCourses behind a campus login. A few are not recorded at all (CS146S, CS166, CS2680). No older offering of these courses posted official public videos.
- **15-213's videos are from 2015.** Every 15-213 offering after Spring 2016 needs a CMU login. So the lectures play the official Fall 2015 Panopto recordings by Bryant and O'Hallaron, matched by topic to the Fall 2026 schedule. Fall 2026 has four "Machine Programming" lectures, named only by number, and those are matched by order.
- **Some videos play only on YouTube.** Stanford Online turned off embedding for its uploads. Those lectures show a thumbnail that opens YouTube.
- **Playlist order is not lecture order.** CS285 splits each lecture into parts, and CS224n mixes 2023 and 2024 recordings. Videos are matched to lectures by title, not by position.
- **6.1800's 2005 videos have no topics.** The YouTube titles say only "Lec N", and the OCW page for 6.033 Spring 2005 redirects to itself. The 22 videos sit in "Older recordings" by number.
- **Labels are not checked by hand.** Expect a few percent to be wrong. Every review links to its original comment.
- **Course numbers collide on HN.** For example, "CS 300" matches an aircraft and "6.172" a CPU. Each course's `hnMatch` regex filters most of these out. The labeler marks the rest `other`, and they do not count.
- **New courses have few reviews.** Courses first taught in 2024–2026 have almost no HN comments yet.
- **Prerequisites cover only what course pages state.** A course with no stated prerequisites has no arrows on the map.

## Materials and licenses

- Slides, notes and assignments stay on each course's own site. HackerCanvas only links to them.
- Videos are embedded from YouTube, plus CMU's public Panopto folder for 15-213. YouTube API metadata is not stored in the repo.
- The data in `data/` is under ODC-By 1.0; see [DATA.md](DATA.md). HN comments belong to their authors.
- Missing Semester and CS50 say they are CC BY-NC-SA. The other courses state no license.
- This is a personal project. It is not affiliated with Instructure/Canvas, Y Combinator, YouTube or any university.
