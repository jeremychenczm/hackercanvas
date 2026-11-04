# HackerCanvas data

HackerCanvas lays out 93 public university CS courses from 20 schools lecture by lecture and adds Hacker News reviews. This file describes the data in `data/`, how it was built, and how to reuse it.

The review method follows Karpathy's HackerTube DATA.md:
- scan the full HN archive;
- keep comments with 100+ characters of the commenter's own text;
- sample them per item, favoring different people;
- label each with an LLM: stance, one-line reason and verbatim quote;
- rank by distinct months with a recommendation.

Snapshot: 2026-11-04.

| | |
|---|---|
| Courses | 93 from 20 schools; 27 first taught in 2024 or later |
| Lectures | 2,204 |
| Lectures with a video | 988; 381 of them come from an older offering of the same course |
| Slide decks / assignments | 1,246 / 703 |
| HN comments naming a course | 4,073 (100+ characters of own text) |
| Labeled comments | 3,171 |
| Reviewers | 933 people across courses; 51 courses have a letter grade |
| Prerequisite links between catalog courses | 83 |

## How it was built

1. **Discover and select courses** (`pipeline/discovery/`, `pipeline/select_courses.py`):
   - Every course first taught in 2024 or later is in.
   - The remaining places go to older courses that HN comments name most often.
   - Courses were processed newest first.
2. **Extract each course** (`pipeline/COURSE_SPEC.md`):
   - Schedule, slides, notes, readings and assignments come from the **newest offering** whose materials are public.
   - If that offering has no public videos, videos come from the newest older offering that has them, matched by topic. Those videos carry `videoTerm`.
   - Pages are fetched with `pipeline/fetch.py`.
   - `pipeline/validate_course.py` rejects any URL or video id that does not appear on a fetched page.
3. **Find official recordings that course sites do not link** (`pipeline/youtube_sweep.py`, `pipeline/youtube_search.py`):
   - Playlists from official channels (Stanford Online, MIT OpenCourseWare, CS50, instructors' own channels) are read with the YouTube Data API.
   - They are matched to lectures by title (`pipeline/playlist_matches/<id>.json`, `pipeline/apply_playlists.py`).
   - Fan re-uploads are not used.
4. **Check videos** (`pipeline/check_videos.py`):
   - Deleted or private videos are dropped.
   - Videos whose uploader turned off embedding get `"embed": false`, and the site opens them on YouTube.
5. **Collect HN mentions** (`pipeline/download_hn_dump.py`, `pipeline/scan_hn_dump.py`):
   - Every comment in the open-index/hacker-news Parquet archive (to 2026-08) is checked against each course's `hnMatch` regex.
   - Later comments come from the HN Algolia API.
   - The story title for context is found by walking parent ids.
6. **Sample and label** (`pipeline/sample_mentions.py`, `pipeline/LABELING_PROMPT.md`):
   - One comment per person, up to 60 per course, spread over time.
   - Claude Sonnet labeled each with a stance, a one-line `why`, liked and caveat phrases, and a verbatim quote.
7. **Score** (`pipeline/build_reviews.py`): see Scores below.
8. **Cards, prerequisites, related courses and search**:
   - `pipeline/CARD_PROMPT.md` produces `whyHN`, level, workload and 1–3 topics.
   - Prerequisites (`pipeline/prereqs/`) come only from official course or catalog pages, each with a quote and its source URL.
   - `pipeline/build_related.py` finds courses recommended by the same people.
   - `pipeline/build_embeddings.py` builds the search index with BAAI/bge-small-en-v1.5, the same model as HackerTube.

## Files

| File | One entry is | Key |
|---|---|---|
| `data/catalog.json` | a course card for the list pages (newest first) | `id` |
| `data/courses/<id>.json` | a course: modules, lectures, assignments, video provenance, card | `id`; lectures by `l01…`, `w00…` (weekly), `r01…` (older recordings) |
| `data/reviews/<id>.json` | a course's HN reviews, counts, grade, score, liked/caveats, mentions by year | `course`; reviews link to `https://news.ycombinator.com/item?id=<id>` |
| `data/reviews/<id>.labels.json` | the raw labels (scheme v2) | comment `id` |
| `data/prereqs.json` | stated prerequisites per course, with quote and source | course id → list |
| `data/related.json` | courses recommended by the same HN users | course id → `[{id, shared}]` |
| `data/graph.json` | course map nodes (by constellation) and edges (`prereq`, `related`) | `nodes[].id`, `edges[].source/target` |
| `data/search/items.json` + `vectors.bin` | search rows and their embeddings (int8, 384-d, scale 1/127) | row i ↔ vector i |

Lecture fields:
- `youtube` (part 1) and `videoParts` (the other parts);
- `videoTerm`: set when the video is from an older offering;
- `embed`: false when the video plays only on YouTube;
- `slides`, `notes`, `readings[]`, `links[]`, `date`;
- `materialsTerm`: set when the materials are kept from an older offering.

## Stances

`strong_rec` (enthusiastic), `rec`, `mixed`, `reference` (neutral mention), `joke`, `critical`, `other` (not about this course; course numbers often collide). The first five match HackerTube's stances. `mixed` and `other` were added for courses.

## Scores

- `hnScore` = distinct months with a recommendation + 0.5 × distinct months with a strong recommendation. This is HackerTube's score, and it ranks "most recommended".
- `grade` is a letter from the share of reviewers who recommend:
  - recommendations count 1, `mixed` ½, `critical` 0;
  - two neutral votes are added;
  - each person counts once;
  - it is shown only with 3+ reviewers in 3+ different months.

## Caveats

- LLM labels are good but not perfect. Expect a few percent to be off. Every review links to its comment.
- Matching by course number can still let in a stray comment, but those are labeled `other`. Comments that name a course only by nickname can be missed.
- Videos from older offerings are matched by topic. A few matches are loose; they are listed in `pipeline/playlist_matches/`.
- 43 courses have no public recordings. Their videos need a campus login.

## Reuse

- **Search**: embed the query with bge-small-en-v1.5 (CLS pooling, normalized, no instruction prefix), then take dot products with `vectors.bin / 127`.
- **Thumbnails**: `i.ytimg.com/vi/<id>/hq2.jpg`. **Player**: `youtube-nocookie.com/embed/<id>` (skip it when `embed` is false).
- **YouTube metadata** is not redistributed, because the API terms forbid it. Fetch it yourself with a free YouTube Data API key (`pipeline/fetch_youtube.py`). Keep the key private and refresh the data from time to time.

## License and attribution

The data in `data/` is released under the Open Data Commons Attribution License (ODC-By 1.0).
- Please credit HackerCanvas and the open-index/hacker-news dataset (ODC-By).
- HN comments belong to their authors.
- Course materials, titles and videos belong to their schools and instructors. HackerCanvas only links to them.
- HackerCanvas is not affiliated with Instructure/Canvas, Y Combinator/Hacker News, YouTube/Google or any university.
