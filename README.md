# HackerCanvas

University CS courses in a Canvas-style layout. Each course has:

- a page per lecture with the video, slides, notes and readings in one place;
- weekly modules with done checkmarks;
- reviews from Hacker News comments, with a letter grade.

It works the way Karpathy's HackerTube does: collect a community signal, let an LLM filter it, and put a familiar UI on top.

## Run it

```bash
python -m http.server 8765
```

Then open <http://127.0.0.1:8765/>. Opening `index.html` directly from disk does not work, because the page loads its data with `fetch`.

## How courses get in

1. **Discover.** Three agents list candidate courses into `pipeline/discovery/*.json`. One covers courses first taught in 2024–2026. Two cover older courses (systems and AI), seeded from cs-video-courses, csdiy.wiki and HN. Every candidate URL must return HTTP 200.
2. **Select.** `python -I pipeline/select_courses.py --target 100` writes `pipeline/selected.json`:
   - every course first taught in 2024 or later is in;
   - the remaining places go to older courses that HN comments name most often (exact-phrase Algolia counts);
   - the order is newest course first, in waves of 20.
3. **Extract.** Agents follow `pipeline/COURSE_SPEC.md`:
   - materials come from the newest offering;
   - if that offering has no videos, videos come from the newest older offering that has them, and are marked with `videoTerm`.
   - Agents fetch pages only with `pipeline/fetch.py` and read them with `pipeline/textify.py`.
4. **Validate.** `python -I pipeline/validate_course.py --all` checks the shape, and checks that every URL and video id appears on a fetched page.
5. **Reviews.** `python -I pipeline/fetch_hn.py` collects comments, an LLM labels them with `pipeline/LABELING_PROMPT.md`, and `python -I pipeline/build_reviews.py` builds the grades.
6. **Official YouTube channels.** Course sites often do not link their recordings. `pipeline/youtube_sweep.py` lists every playlist on the schools' channels (Stanford Online, MIT OpenCourseWare, CS50, RAIL, …) and matches them to course codes. `pipeline/youtube_search.py` searches for the rest.
   - Matches by title go in `pipeline/playlist_matches/<id>.json`, and `pipeline/apply_playlists.py` applies them.
   - Only official channels are used: the school, the department or the course's own instructor. Fan re-uploads are skipped.
7. **Catalog.** `python -I pipeline/build_catalog.py` builds `data/catalog.json`.

## Files

```
index.html, assets/        static front end (no build step, no dependencies)
data/catalog.json          one entry per course, newest first
data/courses/<id>.json     modules, lectures, assignments, video provenance
data/reviews/<id>.json     HN reviews, counts, grade, liked/caveat phrases
pipeline/                  scripts and specs that produce data/
pipeline/cache/            fetched pages and raw HN comments (safe to delete; re-fetch to rebuild)
```

## Disk use

Videos are embedded from YouTube and files are linked, so nothing large is stored. The fetched-page cache is about 0.5 MB per course. Delete `pipeline/cache/pages/` at any time; only the validator needs it.

## How the grade works

- Only comments labeled recommend, mixed or warn count, and each person counts once (their latest review).
- A recommend scores 1, a mixed ½ and a warn 0. Two neutral votes are added, so a course with three happy comments does not get an automatic A+.
- The letter uses Canvas's default grading scheme (A ≥ 94%, A- ≥ 90%, B+ ≥ 87% …).

## What is in it (2026-11-03)

| | |
|---|---|
| Courses | 93 (26 first taught in 2024 or later) |
| Lectures | 2,204 |
| Lectures with video | 989 in 50 courses; 382 of them come from an older offering |
| Slide decks | 1,246 |
| Assignments | 703 |
| HN reviewers | 860; 47 courses have enough reviews for a grade |

The selection had 100 courses. Seven were skipped because nothing usable is public:
- `unc-comp790199` and `nyustern-foundationsofaiagents`: the site has only a schedule or an overview.
- `caltech-cs159`: the schedule is an embedded Google Drive file.
- `princeton-cos568`: the syllabi are Google Docs that need a login.
- `harvard-cs51`: the calendar is a JavaScript-only Google Sheet, and the slides are on Canvas.
- `cmu-15410` and `berkeley-cs164`: every lecture page needs a CMU or CalNet login.

## Known gaps

- **Videos behind a login.** 53 courses have no public video. Their recordings are on Canvas, Panopto, Kaltura or bCourses, and no older offering posted YouTube links.
- **Playlist-only videos (fixed with the YouTube Data API).** CS224n, CS285 and CS294-277 link only a whole-course playlist.
  - `pipeline/fetch_youtube.py` reads each playlist with the key in `.env`. YouTube's RSS feeds return 404 as of 2026-11.
  - `pipeline/playlist_matches.json` maps videos to lectures by title, and `pipeline/apply_playlists.py` applies the mapping.
  - Playlist order is not lecture order: CS285 splits each lecture into parts, and CS224n mixes 2023 and 2024 recordings. That is why the mapping uses titles, not positions.
- **Unofficial re-uploads are not used.** For example, Berkeley CS61C and CS162 and CMU 15-213 have only fan re-uploads on YouTube. The official recordings need a campus login.
- **6.1800's 2005 videos have no topics.** The YouTube titles say only "Lec N", and the OCW page for 6.033 Spring 2005 redirects to itself. The 22 videos sit in "Older recordings" by number.
- **Unverified labels.** An LLM (Claude Sonnet) labeled the reviews, and nobody checked them by hand. Every review links to its original comment.
- **Course numbers collide on HN.** For example, "CS 300" matches an aircraft, "6.172" a CPU and "15-150" a range of numbers. The labeler marks those `other`, and they do not count toward a grade.
- **New courses have few reviews.** Courses first taught in 2024–2026 have almost no HN comments yet.
- **Discovery leads are rough.** First-offered dates for old courses are often estimates. The extraction step corrected some of them from course sites.

## Materials and licenses

- Slides, notes and assignments stay on each course's own site. HackerCanvas only links to them.
- Videos are embedded from YouTube.
- Missing Semester and CS50 say they are CC BY-NC-SA. The other courses state no license.
- This is a personal project, not affiliated with Instructure/Canvas, Y Combinator or any university.
