# Updating the site

The update runs on this computer: the server only holds the static files, so it needs no Python and no
extra memory. When the owner says "update" (更新), Claude runs the steps below, then commits and deploys.
The search-index rebuild uses up to about 1.1 GB of memory for under a minute.

## 1. Refresh the data

```bash
python -I pipeline/update.py
```

This runs every step that needs no judgment:
- new HN comments, by date;
- refreshed playlists;
- dead or non-embeddable videos;
- a change check on the pages of courses in this year's terms;
- a full rebuild and validation.

It ends with a to-do list, also saved to `pipeline/cache/update-report.json`.

## 2. Handle the to-dos

| To-do | What to do |
|---|---|
| `label <course>: N comments` | Label `pipeline/cache/hn/<id>.sample.json` entries without a label, following `LABELING_PROMPT.md`, into `data/reviews/<id>.labels.json`. Then `python -I pipeline/build_reviews.py <id>`. |
| `videos <course>: N new in playlist` | Add the new positions (or video ids, for playlists that add new videos at the top) to `pipeline/playlist_matches/<id>.json` by title (a lecture, or `older`). Then `apply_playlists.py <id>` and `check_videos.py --fix <id>`. |
| `page <course>: content changed` | Re-fetch that page with `fetch.py <id> <url>` (and the JS bundle for JS-only sites). Add new lectures, slides and readings per `COURSE_SPEC.md`, then `validate_course.py <id>`. Pages that change on every load (dates, counters) can be skipped once checked. |
| `study <course>: no plan yet for ...` | Write those lectures' plans per `STUDY_PROMPT.md` (fetch their sources first), then `validate_study.py <id>`. |
| `ERROR ...` | Fix before deploying. YouTube quota errors clear the next day. |

Several courses can be handed to parallel agents. Each one runs scripts only with its own course ids, as
`sample_mentions.py`, `check_videos.py` and `build_reviews.py` accept them.

Then rebuild and validate again:

```bash
python -I pipeline/update.py --rebuild
```

## 3. Commit and deploy

```bash
git add -A && git commit -m "Update YYYY-MM-DD: ..."
python -I pipeline/deploy.py
```

`deploy.py` refuses to upload if any course fails validation. To return to the previous upload, run
`python -I pipeline/deploy.py --rollback`.

## Each term: new courses

At the start of a term, or when the owner asks, run discovery per `DISCOVERY_SPEC.md`, then add courses
the usual way (`README.md`, "How courses get in").

## The server

- **Site:** `https://hackercanvas.com` (`www.` redirects to it). DNS is at Namecheap: A and AAAA records for
  `@` point to the server, and `www` is a CNAME to `hackercanvas.com`.
- **Server:** the shared DigitalOcean server documented in the jobpulse repo (`docs/deploy.md`). Login is
  `ssh -i ~/.ssh/jobpulse_do deploy@157.245.174.134`.
- **Isolation:** everything lives in `/srv/hackercanvas`, served by one read-only nginx container (32 MB
  cap, no published port) from `deploy/compose.yml` and `deploy/nginx.conf`. It is reached as
  `hackercanvas-web` on the `edge` network, where the edge Caddy (`/srv/edge`) terminates HTTPS.
- **Settings:** `.deploy.env` holds the host, path and key; it is git-ignored. After editing `deploy/`,
  run `python -I pipeline/deploy.py --setup`.
