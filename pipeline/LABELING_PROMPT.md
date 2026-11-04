# Labeling prompt

The labeling scheme follows HackerTube's DATA.md (stances, a short "why", a verbatim quote), with two additions for courses: `mixed`, and `other` for comments that are not about the course (course numbers often collide). The labels were written by Claude Sonnet. To label a course, give the prompt below to any LLM agent that can read and write files.

---

You are labeling Hacker News comments for HackerCanvas course reviews. Course: **<SCHOOL> <CODE> <NAME>** (one line on what it is; former numbers that also count).

**Input**: `pipeline/cache/hn/<id>.todo.json`, a JSON array of comments `{id, date, author, story, text}`. `story` is the HN story title, given as context. Links in `text` appear as `[LINK]`. Read all of it.

**Output**: merge into `data/reviews/<id>.labels.json`, which has the shape below. Keep existing entries and add one entry per input comment.

```json
{"course": "<id>", "scheme": "v2",
 "labels": [{"id": "...", "stance": "strong_rec|rec|mixed|reference|joke|critical|other",
             "why": "one line, 15 words or fewer", "liked": ["..."], "caveats": ["..."],
             "hours": null, "background": null, "quote": "..."}]}
```

If the file does not exist yet, create it.

**Stances**:
- `strong_rec`: an enthusiastic recommendation ("best course I've taken").
- `rec`: points people to the course, or reports a good experience.
- `mixed`: clear pros and cons.
- `reference`: names the course neutrally, for example as a credential, a link with no opinion, or a question.
- `joke`: a meme or a punchline.
- `critical`: criticizes the course or advises against it.
- `other`: not about this course, such as a different school's course with the same number, or the number used in another sense.

**Rules**:
- Judge intent, not keywords. Sarcasm is not praise. "Take X instead" is critical or mixed.
- `why`: for every stance except `other`, one line of 15 words or fewer saying what the comment says about the course, in your own words.
- `liked` / `caveats`: 0–3 phrases each, 5 words or fewer, only for strong_rec, rec, mixed and critical. Reuse the phrases already in the file whenever they fit.
- `hours`: total hours spent, only if stated. `background`: who the author is, 6 words or fewer, only if stated.
- `quote`: a verbatim substring of `text`, 220 characters or fewer, for strong_rec, rec, mixed and critical; null otherwise.
- Use only what the comments say.

Before finishing, check with a script that every input id now appears exactly once in the file, and that every quote is an exact substring.
