# Study guide spec

How to write `data/study/<course-id>.json`: a course overview, plus a study plan for each lecture that has
a video and slides. The site shows the overview on the course's **Study guide** tab and each plan on its
lecture page, with a button that copies a ready-made prompt for studying the lecture with an AI chat.

Who it is for: someone who learns by reading the transcript and slides with an AI tutor rather than
watching the video. They need a map of the lecture: what it covers in what order, where each part sits in the
video and in the slides, what to know first, and what matters for the homework.

## Sources

Run from `C:\Develop-document\hackercanvas`:

```bash
.venv/Scripts/python.exe -I pipeline/fetch_study_sources.py <course-id> [<lecture-id> ...]
```

It writes `pipeline/cache/study/<course-id>/<lid>.{transcript,chapters,slides}.txt`, the slides PDF and a
`meta.json` with the video's `duration` (seconds) and the slides' `pages`.

- Read the **whole transcript and the whole slides text** for every lecture you plan. Do not plan from
  titles, chapters or memory.
- Slide text loses diagrams. When a page's text is fragments (an architecture figure, a plot, an equation
  drawn as an image), open those pages of `<lid>.slides.pdf` with the Read tool (`pages: "40-45"`) and look.
- Chapters (when the video has them) are the uploader's outline. Use them to check your unit boundaries,
  but set every boundary from the transcript.
- Course facts (assignments, their titles and URLs, lecture ids) come from `data/courses/<course-id>.json`.
- Never copy transcript or slide text into the output beyond a short term or title. Write in your own words.
  Never quote the lecturer.
- All text is English.

## Shape

```json
{
 "course": "stanford-cs329z",
 "updated": "2026-11-17",
 "overview": {
  "summary": "2–4 sentences: what the course builds up to, how it is paced, where it gets hard.",
  "approach": "2–4 sentences of advice on how to study it: which lectures to take slowly, what to do before each homework, what can be skimmed.",
  "background": [
   {"topic": "Conditional probability and the chain rule", "why": "Lecture 2 defines language models with them.", "lectures": ["l02"]}
  ],
  "phases": [
   {"title": "Foundations", "lectures": ["l01", "l02"], "summary": "One or two sentences."}
  ],
  "assignments": [
   {"title": "HW1: Build an Agentic Harness", "lectures": ["l02", "l03", "l04"], "note": "What it asks for and which ideas from those lectures it uses."}
  ]
 },
 "lectures": {
  "l02": {
   "summary": "2–3 sentences: what the lecture covers and the thread that ties it together.",
   "whyHard": "One sentence on what makes it hard, or null.",
   "difficulty": 4,
   "duration": 4673,
   "pages": 176,
   "background": ["Short items to review first."],
   "caveats": ["From 16:40 to 18:00 the lecturer sketches ReAct as one long completion on the board; it is not in the slides."],
   "goals": ["After this lecture you can explain why ...", "..."],
   "units": [
    {
     "title": "Language models and decoding",
     "start": 0, "end": 963,
     "pages": [1, 23],
     "depth": "core",
     "points": ["Tokens, vocabulary and next-token prediction", "Greedy decoding vs. sampling", "Temperature, top-k, top-p"],
     "use": "HW1 calls a chat-completion API and has to pick decoding settings."
    }
   ]
  }
 }
}
```

### Lecture plans

- Plan only lectures that have both a transcript and slides. Skip the rest; say which in your report.
- `duration` and `pages` are copied from `meta.json`.
- `difficulty` is 1–5 for a student who meets the course's prerequisites: 1 = a light overview,
  3 = steady work, 5 = dense and mathematical, needs several sittings.
- `units`: 4–9 per lecture, in the lecture's order, together covering the whole video.
  - `start`/`end` are seconds from the transcript's timestamps. The first unit starts at 0, each unit
    starts where the previous one ends, and the last one ends at `duration`.
  - Put Q&A, logistics and announcements into the neighbouring unit; don't give them their own unless they
    run over 5 minutes of real content.
  - `pages` is the first and last slide page of the unit, inclusive. Ranges go forward and don't overlap
    (consecutive units may share a boundary page). Use `null` when the unit has no slides (a live demo, a
    whiteboard part). Animation builds repeat a page several times; count them as the PDF numbers them.
  - `depth`: `core` (the lecture's substance: what someone must understand to say they learned this
    lecture) or `skim` (context, history, anecdotes, a guest's case study, Q&A, a demo that teaches no new
    idea). A guest lecture or the last lecture still has core parts.
  - `points`: 2–6 short phrases, in the order taught. Each is a concept, not a slide title.
  - `use`: one sentence tying the unit to a named assignment of this course, or null. Name the assignment
    as it appears in the course file. Don't invent links.
- `background`: 0–5 items, each a concept the lecture uses without teaching it.
- `caveats`: 0–4 items, each one sentence, on where the transcript and slides part ways, so a reader
  who studies from them without the video isn't lost. Examples: content drawn on a board or shown in a
  live demo (with its time), slides skipped or rushed for lack of time (with their pages), audience
  questions that are inaudible, auto-captions that garble names (give the right spelling). Leave out
  anything that doesn't change how someone studies the lecture.
- `goals`: 3–6 items that start with a verb (explain, compute, compare, choose, implement ...).

### Overview

Write it after the lecture plans, from them and the course file.

- `phases`: 3–6 consecutive groups covering every lecture in the course file, planned or not, in order.
- `background`: 3–8 items, the prerequisites the lectures actually lean on, each with the lectures that
  need it.
- `assignments`: every assignment in the course file whose content you can tell from the lectures or its
  title; `lectures` lists those it draws on. Skip the ones you can't place.

## Workflow

Work one lecture at a time, and save each plan as soon as it is done, so nothing is lost if your context
runs long:

1. Read the lecture's transcript, chapters (if any) and slides text; look at the diagram pages.
2. Write the plan (the object that goes under `lectures.<lid>`) to
   `pipeline/cache/study/<course-id>/<lid>.plan.json`.
3. Check it, and fix every error until it prints `OK`:
   ```bash
   python -I pipeline/validate_study.py <course-id> --plans <lid>
   ```

Several people may work on one course at once, each on their own lectures: touch only your own
`<lid>.plan.json` files.

The overview is written once all the course's plans exist, to `pipeline/cache/study/<course-id>/overview.json`
(the object that goes under `overview`). Then merge and check the whole guide:

```bash
python -I pipeline/build_study.py <course-id>
python -I pipeline/validate_study.py <course-id>
.venv/Scripts/python.exe -I pipeline/fetch_study_sources.py <course-id> --clean   # deletes the PDFs, which are large
```

Report one line per lecture: `<id> <lid>: OK, N units, difficulty D` or `<id> <lid>: skipped (reason)`.
