# Discovery: how candidate courses are found

Discovery writes candidates to `pipeline/discovery/*.json`; `select_courses.py` ranks them.
The first pass (2026-11-03) relied on a few web searches and on what the agents remembered.
It missed CMU 11-768 AI Agents and about 20 other strong courses:
- Fall 2026 launches that nobody had blogged about yet;
- famous electives (MIT 6.851, Stanford CS193p);
- renumbered courses, where the old code had been kept (11-747 instead of 11-711, 6.S898 instead of 6.7960).

Every discovery run follows the rules below.

## 1. Sweep each school's official course listings

For each school already in the catalog, and any new one, read the listing for the current and
previous term. Record which listing you swept. Look especially at special-topics numbers, where
new courses appear first.

| School | Listing (all loaded on 2026-11-05) | Where new courses show up |
|---|---|---|
| CMU | Schedule of Classes <https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/search>, CSD courses <https://csd.cmu.edu/academics/courses> | LTI 11-xxx, MLD 10-xxx, CSD 15-xxx, S3D 17-xxx |
| MIT | Hydrant <https://hydrant.mit.edu/>, EECS subject updates <https://www.eecs.mit.edu/academics/subject-updates/> | 6.S0xx / 6.S9xx special subjects, new 6.5xxx/6.7xxx numbers |
| Stanford | ExploreCourses <https://explorecourses.stanford.edu/> | CS 3xx, CS 1xx new numbers, CME |
| Berkeley | Class schedule <https://classes.berkeley.edu/>, EECS course list <https://www2.eecs.berkeley.edu/Courses/CS/> | CS 194 / CS 294 special topics |
| Princeton | <https://registrar.princeton.edu/course-offerings>, <https://www.cs.princeton.edu/courses/schedule> | COS 597x |
| Harvard | <https://courses.my.harvard.edu/> | CS 2xxx |
| UW | <https://courses.cs.washington.edu/courses/> | CSE 5xx/599 |

A registrar entry alone is not enough. Find the course's own public site. If it has none yet,
note the course in the run log so the next run checks it again.

## 2. Then use secondary sources as leads

Use these only as leads, and verify each lead on the official site:
- course roundups and blog posts from the last year (for example "free AI agent courses Fall 2026");
- HN (`https://hn.algolia.com/api/v1/search?query="<code or title>"&tags=story`, and `tags=comment`);
- csdiy.wiki and cs-video-courses.

## 3. Rules for each candidate

- **Evidence:** `latestUrl` must load (HTTP 200) and be the official course site, never a directory listing of files. For Stanford, check `<code>.stanford.edu` and `stanford-<code>.github.io` before `web.stanford.edu/class/<code>/` (see "Which site" in `COURSE_SPEC.md`). `firstOfferedEvidence` must cite a page, such as a previous-offerings list or an archive URL. "estimate:" is allowed only when no page says, and then the course is flagged for checking.
- **Renumbered courses:** look up successors and keep the current code (11-747 → 11-711, 6.S898 → 6.7960, 6.033 → 6.1800). Put the old codes in `hnAliases`, so HN comments under the old number still count.
- **Videos:** note where the recordings are (YouTube, Panopto, the course site, or behind a login). Videos are not required to be a candidate.
- **JavaScript-only sites** (React/Vue, where the HTML is an empty shell) are fine. Fetch the JS bundle too, as described in `pipeline/fetch.py`.

## 4. Before handing over, check against a known list

Make sure the run finds every course in this list that is not already in the catalog. If it
misses one, the sweep was too shallow:
- CMU 11-768
- MIT 6.S978 (AI Engineering)
- Stanford CS146S
- CMU 17-445
- MIT 6.851
- Stanford CS193p
- Harvard CS2881r
