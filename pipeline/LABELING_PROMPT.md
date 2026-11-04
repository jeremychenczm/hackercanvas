# Labeling prompt

`build_reviews.py` needs `data/reviews/<course>.labels.json`. Those files were written by Claude Sonnet, one Claude Code subagent per course, with the prompt below. To label a new course, fill in the course line and the two paths and give the prompt to any LLM agent that can read and write files.

---

You are labeling Hacker News comments for a course-review site. Course: **<SCHOOL> <CODE> <NAME>** (<instructor; one line on what the course is; old course numbers that also count>).

Input: `pipeline/cache/hn/<id>.batch.json`, a JSON array of comments `{id, date, author, story, text}`. Read all of it.

Write `data/reviews/<id>.labels.json`:

```json
{"course": "<id>",
 "labels": [{"id": "...", "label": "recommend|mixed|warn|mention|other", "strong": false,
             "liked": ["..."], "caveats": ["..."], "hours": null, "background": null, "quote": "..."}],
 "notes": "one or two sentences on anything odd"}
```

One entry per input comment, same ids.

- `recommend`: endorses the course or reports a good experience. `strong: true` only when enthusiastic.
- `warn`: mainly negative, or advises against it.
- `mixed`: clear pros and cons.
- `mention`: names the course without judging it.
- `other`: not about this course.
- Judge intent, not keywords. Sarcasm is not praise. "Take X instead" is warn or mixed.
- `liked` / `caveats`: 0–3 phrases of 5 words or fewer, only for recommend/mixed/warn. Reuse identical strings across comments; at most 12 distinct phrases each.
- `hours`: total hours spent, only if stated. `background`: 6 words or fewer on who the author is, only if stated.
- `quote`: a verbatim substring of `text`, 220 characters or fewer, for recommend/mixed/warn; null otherwise.
- Use only what the comments say.

Before finishing, check with a script that every id appears once and every quote is an exact substring.
