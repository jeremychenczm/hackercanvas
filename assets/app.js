/* HackerCanvas front end: a small hash-routed app over static JSON. */
(() => {
  "use strict";

  // ---------------------------------------------------------------- helpers
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("hc:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("hc:" + k, JSON.stringify(v)); } catch { /* storage off: state lives for this page only */ } },
  };
  const cache = {};
  const json = (url) => (cache[url] ??= fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const fmtDate = (iso, opts = { month: "short", day: "numeric", year: "numeric" }) =>
    iso ? new Date(iso + "T12:00:00").toLocaleDateString("en-US", opts) : "";
  const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const thumb = (yt) => `https://i.ytimg.com/vi/${yt}/hq2.jpg`; // YouTube's mid-video frame
  const thumbFallback = (yt) => `this.onerror=null;this.src='https://i.ytimg.com/vi/${yt}/hqdefault.jpg'`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  const ICON_PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    courses: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    topics: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    about: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    burger: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    caret: '<path d="M6 9l6 6 6-6"/>',
    video: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    page: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    assignment: '<path d="M9 3h6v4H9z"/><path d="M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><path d="M8 14l2.5 2.5L16 11"/>',
    event: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14L21 3"/>',
    check: '<path d="M5 12l5 5L20 7"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M13 2v7h7"/>',
    code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
    people: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    home: '<path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    prev: '<path d="M15 18l-6-6 6-6"/>',
    next: '<path d="M9 18l6-6-6-6"/>',
  };
  const icon = (name, cls = "") =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "check" ? 3.2 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;

  // ---------------------------------------------------------------- state
  const done = () => store.get("done", {});
  const isDone = (cid, lid) => (done()[cid] || []).includes(lid);
  function toggleDone(cid, lid) {
    const d = done();
    const set = new Set(d[cid] || []);
    set.has(lid) ? set.delete(lid) : set.add(lid);
    d[cid] = [...set];
    store.set("done", d);
  }
  const ui = { reviewFilter: "all", reviewSort: "newest", topic: "all", school: "all", sort: "new", q: "" };

  // ---------------------------------------------------------------- data
  const loadCatalog = () => json("data/catalog.json");
  const loadCourse = (id) => json(`data/courses/${id}.json`);
  const loadReviews = (id) => json(`data/reviews/${id}.json`);
  const lectureOrder = (course) =>
    course.modules.flatMap((m) => m.items.filter((i) => i.type === "lecture").map((i) => i.id));
  const lectureLabel = (course, l) => {
    const id = Object.keys(course.lectures).find((k) => course.lectures[k] === l) || "";
    const label = id.startsWith("w") ? `Week ${l.num}` : id.startsWith("r") ? `Recording ${l.num}` : `Lecture ${l.num}`;
    return l.materialsTerm ? `${l.materialsTerm} · ${label}` : label; // materials kept from an older offering
  };
  const hasVideo = (l) => Boolean(l.youtube || l.playlist);
  const codeOf = (c) => (/^\s*(tbd|n\/a)?\s*$/i.test(c.code || "") ? "" : c.code); // some new courses have no number yet
  const embedId = (id) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
  const embedSrc = (l) => l.youtube
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(l.youtube)}?autoplay=1&rel=0`
    : `https://www.youtube-nocookie.com/embed?listType=playlist&list=${encodeURIComponent(l.playlist.list)}&index=${l.playlist.index}&autoplay=1&rel=0`;
  const videoSummary = (course) => {
    const v = course.video || {}, s = course.stats || {};
    if (v.status === "latest") return `Recorded in ${course.term}`;
    if (v.status === "older") return `From ${v.term || "an older offering"}, the newest offering with public recordings`;
    if (v.status === "mixed") return `${course.term}, with some lectures from ${v.term || "an older offering"}`;
    return s.videos ? "Some lectures" : "No public recordings";
  };
  const gradeColor = (g) => (!g ? "#8a949c" : g.startsWith("A") ? "#0b874b" : g.startsWith("B") ? "#3c7d0b" : g.startsWith("C") ? "#b07a00" : "#c23c0d");

  // ---------------------------------------------------------------- global nav
  const NAV = [
    ["dashboard", "Dashboard", "#/"],
    ["courses", "Courses", "#/courses"],
    ["topics", "Topics", "#/topics"],
    ["calendar", "Calendar", "#/calendar"],
    ["about", "About", "#/about"],
  ];
  function renderGlobalNav(active) {
    document.getElementById("global-nav").innerHTML =
      `<a class="logo" href="#/" title="HackerCanvas"><span>HC</span></a>` +
      NAV.map(([key, label, href]) =>
        `<a class="item ${key === active ? "active" : ""}" href="${href}">${icon(key)}<span>${label}</span></a>`).join("") +
      `<div class="spacer"></div>`;
  }

  const header = (crumbs, withBurger = false) =>
    `<div class="page-header">${withBurger ? `<button class="burger" data-action="toggle-nav" aria-label="Show or hide course navigation">${icon("burger")}</button>` : ""}
      <div class="crumbs">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span class="here">${esc(c[0])}</span>` : `<a href="${c[1]}">${esc(c[0])}</a><span class="sep">›</span>`)).join("")}</div></div>`;

  // ---------------------------------------------------------------- dashboard
  function courseCard(c) {
    const lectures = c.stats.lectures;
    const watched = (done()[c.id] || []).length;
    const pct = lectures ? Math.round((watched / lectures) * 100) : 0;
    // Every card shows its course code on the image, with or without a video thumbnail.
    const hero = (c.cover
      ? `<img src="${thumb(c.cover)}" onerror="${thumbFallback(c.cover)}" alt="" loading="lazy"><div class="tint" style="background:${c.color}"></div>`
      : `<div class="tint" style="background:${c.color};opacity:1"></div>`)
      + `<span class="hero-code">${esc(codeOf(c) || c.schoolShort)}</span>`;
    const grade = c.hn?.grade ? `<span class="grade-badge" title="Grade from Hacker News reviews">HN ${esc(c.hn.grade)}</span>` : "";
    return `<div class="card">
      <a class="hero" href="#/c/${c.id}" aria-label="${esc(c.name)}">${hero}${grade}</a>
      <div class="body">
        <a class="code" style="color:${c.color}" href="#/c/${c.id}">${esc(c.name)}</a>
        <span class="name">${esc(c.schoolShort)} ${esc(codeOf(c))}</span>
        <span class="term">${esc(c.term)}</span>
      </div>
      <div class="progress" title="${watched} of ${lectures} lectures marked done"><span style="width:${pct}%"></span></div>
      <div class="icons">
        <span title="Lecture videos">${icon("video")}${c.stats.videos}</span>
        <span title="Slide decks">${icon("file")}${c.stats.slides}</span>
        <span title="Assignments">${icon("assignment")}${c.stats.assignments}</span>
        <a href="#/c/${c.id}/discussions" title="HN reviewers"><span>${icon("chat")}${c.hn?.people ?? 0}</span></a>
      </div>
    </div>`;
  }

  async function viewDashboard() {
    const catalog = (await loadCatalog()) || [];
    const reviewed = catalog.filter((c) => c.hn).sort((a, b) => b.hn.people - a.hn.people);
    const reviews = (await Promise.all(reviewed.slice(0, 20).map((c) => loadReviews(c.id)))).filter(Boolean);
    const recent = reviews.flatMap((r) => r.reviews.map((x) => ({ ...x, course: catalog.find((c) => c.id === r.course) })))
      .filter((x) => x.label === "recommend" || x.label === "mixed" || x.label === "warn")
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    const totals = catalog.reduce((a, c) => ({ l: a.l + c.stats.lectures, v: a.v + c.stats.videos, p: a.p + (c.hn?.people || 0) }), { l: 0, v: 0, p: 0 });
    return header([["Dashboard"]]) + `<div class="dash"><div class="dash-main">
      <h1>Dashboard</h1>
      <p class="muted">${plural(catalog.length, "course")} · ${totals.l} lectures · ${totals.v} videos · ${totals.p} HN reviewers · <a href="#/courses">Browse all courses</a></p>
      <h2 style="margin-top:28px">Newest courses</h2>
      <p class="muted small">Sorted by when the course was first taught.</p>
      <div class="cards">${catalog.slice(0, 8).map(courseCard).join("")}</div>
      ${reviewed.length ? `<h2 style="margin-top:40px">Most discussed on Hacker News</h2>
      <div class="cards">${reviewed.slice(0, 8).map(courseCard).join("")}</div>` : ""}</div>
      <aside class="right-side">
        <div class="side-box"><h3>Recent HN reviews</h3>
          ${recent.map((r) => `<div class="feed-item">${avatar(r.author, 28)}<div><span class="who">${esc(r.author)}</span> on <a href="#/c/${r.course.id}/discussions">${esc(codeOf(r.course))}</a> <span class="muted">· ${fmtDate(r.date, { month: "short", year: "numeric" })}</span><q>${esc(clip(r.quote, 120))}</q></div></div>`).join("") || `<p class="muted small">No reviews yet.</p>`}
        </div>
      </aside></div>`;
  }
  const clip = (s, n) => (!s ? "" : s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  const avatar = (name, size = 36) =>
    `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;background:hsl(${hue(name)} 45% 42%)">${esc(String(name || "?").slice(0, 2))}</span>`;

  // ---------------------------------------------------------------- course frame
  const COURSE_NAV = [
    ["", "Home"], ["modules", "Modules"], ["assignments", "Assignments"], ["discussions", "Discussions"],
    ["grades", "Grades"], ["files", "Files"], ["syllabus", "Syllabus"], ["people", "People"],
  ];
  function courseFrame(course, reviews, active, title, inner, right = "", extraCrumbs = []) {
    const hidden = store.get("navHidden", false);
    const nav = COURSE_NAV.map(([key, label]) => {
      const count = key === "discussions" && reviews ? `<span class="count">${reviews.counts.reviews}</span>` : "";
      return `<a class="${key === active ? "active" : ""}" href="#/c/${course.id}${key ? "/" + key : ""}">${label}${count}</a>`;
    }).join("");
    const crumbs = [[codeOf(course) || course.schoolShort, `#/c/${course.id}`], ...extraCrumbs, [title]];
    return header(crumbs, true) +
      `<div class="course-layout ${hidden ? "nav-hidden" : ""}">
        <nav class="course-nav" aria-label="Course navigation"><div class="term">${esc(course.term)}</div>${nav}</nav>
        <div class="content">${inner}</div>${right ? `<aside class="right-side">${right}</aside>` : ""}
      </div>`;
  }

  // ---------------------------------------------------------------- course home
  function viewHome(course, reviews) {
    const order = lectureOrder(course);
    const nextId = order.find((id) => !isDone(course.id, id)) || order[0];
    const next = course.lectures[nextId];
    const g = reviews?.grade;
    const inner = `
      <h1>${esc(course.name)}</h1>
      <p class="muted">${esc(course.school)} · ${esc(course.instructors.join(", "))}</p>
      <p class="home-summary">${esc(course.summary)}</p>
      <dl class="kv">
        <dt>Course</dt><dd>${esc(codeOf(course))}${course.formerly ? ` <span class="muted">(formerly ${esc(course.formerly)})</span>` : ""}</dd>
        <dt>Term</dt><dd>${esc(course.term)}</dd>
        <dt>Language</dt><dd>${esc(course.language || "—")}</dd>
        <dt>Prerequisites</dt><dd>${esc(course.prerequisites || "Not listed")}</dd>
        <dt>First offered</dt><dd>${esc(course.firstOffered || "—")}</dd>
        <dt>Materials</dt><dd>${course.stats.lectures} lectures · ${course.stats.videos} videos · ${course.stats.slides} slide decks · ${course.stats.assignments} assignments</dd>
        <dt>Videos</dt><dd>${esc(videoSummary(course))}${course.video?.playlist ? ` · <a href="https://www.youtube.com/playlist?list=${encodeURIComponent(course.video.playlist)}" target="_blank" rel="noopener">course playlist</a>` : ""}</dd>
        <dt>Official site</dt><dd><a href="${esc(course.officialUrl)}" target="_blank" rel="noopener">${esc(course.officialUrl)}</a></dd>
      </dl>
      <div class="notice">${esc(course.license)} Data fetched ${fmtDate(course.fetched)} from <a href="${esc(course.sourceUrl)}" target="_blank" rel="noopener">the course schedule</a>.</div>
      ${next ? `<h2 style="margin-top:28px">${nextId === order[0] && !isDone(course.id, nextId) ? "Start here" : "Up next"}</h2>
        ${lectureRow(course, nextId)}` : ""}`;
    const right = `
      <div class="side-box"><h3>Hacker News grade</h3>
        ${g ? `<div class="grade-total"><div class="grade-letter" style="background:${gradeColor(g)}">${esc(g)}</div>
          <div class="small">${reviews.counts.recommend} recommend<br>${reviews.counts.mixed} mixed · ${reviews.counts.warn} warn<br><span class="muted">from ${plural(reviews.counts.people, "reviewer")}</span></div></div>`
          : `<p class="muted small">Not enough HN reviews yet.</p>`}
        <a class="btn btn-block" href="#/c/${course.id}/discussions">${icon("chat")}Read HN reviews</a>
        <a class="btn btn-block" href="#/c/${course.id}/grades">${icon("assignment")}See the grade breakdown</a>
      </div>
      <div class="side-box"><h3>Course</h3>
        <a class="btn btn-block primary" href="#/c/${course.id}/modules">${icon("courses")}View modules</a>
        <a class="btn btn-block" href="${esc(course.officialUrl)}" target="_blank" rel="noopener">${icon("external")}Open official site</a>
      </div>`;
    return courseFrame(course, reviews, "", "Home", inner, right);
  }

  // ---------------------------------------------------------------- modules
  function lectureRow(course, lid) {
    const l = course.lectures[lid];
    const tags = [hasVideo(l) && `Video${l.videoTerm || l.videoParts?.length ? ` (${[l.videoTerm && esc(l.videoTerm), l.videoParts?.length && `${l.videoParts.length + 1} parts`].filter(Boolean).join(", ")})` : ""}`, l.slides && "Slides", l.notes && "Notes", l.readings?.length && "Readings"].filter(Boolean);
    const on = isDone(course.id, lid);
    return `<div class="item-row">
      ${icon(hasVideo(l) ? "video" : "page", "ico " + (hasVideo(l) ? "video" : ""))}
      <div class="main"><a class="title" href="#/c/${course.id}/lecture/${lid}">${esc(lectureLabel(course, l))}: ${esc(l.title)}</a>
        <div class="meta">${l.date ? `<span>${fmtDate(l.date)}</span>` : ""}${tags.map((t) => `<span>${t}</span>`).join("")}${l.lecturer ? `<span>${esc(l.lecturer)}</span>` : ""}</div></div>
      <button class="check ${on ? "on" : ""}" data-action="toggle-done" data-course="${course.id}" data-lid="${lid}" title="${on ? "Marked done" : "Mark as done"}" aria-pressed="${on}">${icon("check")}</button>
    </div>`;
  }
  function itemRow(course, item) {
    if (item.type === "lecture") return lectureRow(course, item.id);
    if (item.type === "assignment") {
      const a = course.assignments.find((x) => x.url === item.url) || item;
      return `<div class="item-row">${icon("assignment", "ico assignment")}
        <div class="main"><a class="title" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.title)} ${icon("external", "ext").replace("<svg", '<svg width="12" height="12"')}</a>
        <div class="meta">${a.assigned ? `<span>Assigned ${fmtDate(a.assigned, { month: "short", day: "numeric" })}</span>` : ""}${a.due ? `<span>Due ${fmtDate(a.due, { month: "short", day: "numeric" })}</span>` : ""}<span>On the official site</span></div></div></div>`;
    }
    return `<div class="item-row event">${icon("event", "ico")}<div class="main"><span class="title">${esc(item.title)}</span></div></div>`;
  }
  function viewModules(course, reviews) {
    const collapsed = store.get("collapsed", {});
    const order = lectureOrder(course);
    const doneCount = order.filter((id) => isDone(course.id, id)).length;
    const mods = course.modules.map((m, i) => {
      const key = `${course.id}:${i}`;
      const lids = m.items.filter((x) => x.type === "lecture").map((x) => x.id);
      const d = lids.filter((id) => isDone(course.id, id)).length;
      return `<div class="module ${collapsed[key] ? "collapsed" : ""}" data-key="${key}">
        <div class="module-head" data-action="toggle-module" role="button" tabindex="0" aria-expanded="${!collapsed[key]}">${icon("caret", "caret")}<h3>${esc(m.title)}</h3>${lids.length ? `<span class="done-count">${d}/${lids.length} done</span>` : ""}</div>
        <div class="items">${m.items.map((it) => itemRow(course, it)).join("")}</div></div>`;
    }).join("");
    const inner = `<div class="toolbar"><span class="muted small" style="margin-right:auto;align-self:center">${doneCount} of ${order.length} lectures done</span>
      <button class="btn" data-action="collapse-all">Collapse all</button><button class="btn" data-action="expand-all">Expand all</button></div>${mods}`;
    return courseFrame(course, reviews, "modules", "Modules", inner);
  }

  // ---------------------------------------------------------------- lecture view
  function viewLecture(course, reviews, lid) {
    const l = course.lectures[lid];
    if (!l) return courseFrame(course, reviews, "modules", "Not found", `<p class="empty">This lecture does not exist.</p>`);
    const order = lectureOrder(course);
    const i = order.indexOf(lid);
    const prev = order[i - 1], next = order[i + 1];
    const on = isDone(course.id, lid);
    // Show the mid-video frame first; load the YouTube player only on click.
    const poster = l.youtube
      ? `<img src="${thumb(l.youtube)}" onerror="${thumbFallback(l.youtube)}" alt="">`
      : `<span class="poster" style="background:${course.color}">${esc(l.title)}<small>Plays item ${l.playlist?.index} of the course playlist</small></span>`;
    const older = l.videoTerm ? `<div class="notice small">Video from <b>${esc(l.videoTerm)}</b>, the newest offering with a public recording. Slides and notes are from ${esc(course.term)}.</div>` : "";
    const video = hasVideo(l)
      ? `${older}<div class="video-wrap"><button class="lite" data-action="play" data-src="${esc(embedSrc(l))}" data-title="${esc(l.title)}" aria-label="Play video: ${esc(l.title)}">
          ${poster}<span class="play">${icon("video")}</span></button></div>`
      : `<div class="no-video">No public video for this lecture. The notes and readings are below.${course.video?.playlist ? ` <a href="https://www.youtube.com/playlist?list=${encodeURIComponent(course.video.playlist)}" target="_blank" rel="noopener">Open the course playlist</a>.` : ""}</div>`;
    const res = [
      l.slides && `<a class="btn" href="${esc(l.slides)}" target="_blank" rel="noopener">${icon("file")}Slides (PDF)</a>`,
      l.notes && `<a class="btn" href="${esc(l.notes)}" target="_blank" rel="noopener">${icon("page")}${course.id === "mit-missing" ? "Lecture notes page" : "Lecture notes"}</a>`,
      l.youtube && `<a class="btn" href="https://www.youtube.com/watch?v=${encodeURIComponent(l.youtube)}" target="_blank" rel="noopener">${icon("external")}Open on YouTube</a>`,
      !l.youtube && l.playlist && `<a class="btn" href="https://www.youtube.com/playlist?list=${encodeURIComponent(l.playlist.list)}" target="_blank" rel="noopener">${icon("external")}Open playlist on YouTube</a>`,
      ...(l.links || []).map((x) => `<a class="btn" href="${esc(x.url)}" target="_blank" rel="noopener">${icon(x.kind === "code" ? "code" : "external")}${esc(x.title)}</a>`),
      `<button class="btn ${on ? "primary" : ""}" data-action="toggle-done" data-course="${course.id}" data-lid="${lid}">${icon("check")}${on ? "Done" : "Mark as done"}</button>`,
    ].filter(Boolean).join("");
    const readings = (l.readings || []).length
      ? `<h3 style="margin-top:20px">Readings</h3><ul class="readings">${l.readings.map((r) => `<li>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}</li>`).join("")}</ul>` : "";
    const mod = course.modules.find((m) => m.items.some((x) => x.id === lid));
    const inner = `
      <div class="lecture-head"><h1>${esc(lectureLabel(course, l))}: ${esc(l.title)}</h1></div>
      <div class="muted small">${[l.date && fmtDate(l.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }), l.lecturer && `Lecturer: ${esc(l.lecturer)}`].filter(Boolean).join(" · ")}</div>
      ${video}
      ${l.youtube && l.videoParts?.length ? `<div class="filters part-bar" role="group" aria-label="Video parts">${[l.youtube, ...l.videoParts].map((id, i) =>
        `<button class="chip ${i === 0 ? "on" : ""}" data-action="part" data-src="${esc(embedId(id))}" data-title="${esc(l.title)}, part ${i + 1}">Part ${i + 1}</button>`).join("")}</div>` : ""}
      <div class="resources">${res}</div>
      ${l.description ? `<p class="desc">${esc(l.description)}</p>` : ""}
      ${readings}
      <div class="seq-footer">
        ${prev ? `<a class="btn" href="#/c/${course.id}/lecture/${prev}">${icon("prev")}Previous</a>` : "<span></span>"}
        ${next ? `<a class="btn primary" href="#/c/${course.id}/lecture/${next}">Next${icon("next")}</a>` : `<a class="btn" href="#/c/${course.id}/modules">Back to modules</a>`}
      </div>`;
    const right = mod ? `<div class="side-box"><h3>${esc(mod.title)}</h3>${mod.items.map((it) => it.type === "lecture"
      ? `<div class="feed-item">${icon(hasVideo(course.lectures[it.id]) ? "video" : "page").replace("<svg", '<svg width="18" height="18"')}<div>${it.id === lid ? `<b>${esc(course.lectures[it.id].title)}</b>` : `<a href="#/c/${course.id}/lecture/${it.id}">${esc(course.lectures[it.id].title)}</a>`}</div></div>`
      : it.type === "assignment" ? `<div class="feed-item">${icon("assignment").replace("<svg", '<svg width="18" height="18"')}<div><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a></div></div>` : "").join("")}</div>` : "";
    return courseFrame(course, reviews, "modules", l.title, inner, right, [["Modules", `#/c/${course.id}/modules`]]);
  }

  // ---------------------------------------------------------------- assignments, files, syllabus, people
  function viewAssignments(course, reviews) {
    const rows = course.assignments.map((a) => `<tr><td>${icon("assignment").replace("<svg", '<svg width="16" height="16" style="vertical-align:-3px;margin-right:6px;color:#0b6fb8"')}<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title)}</a></td><td>${fmtDate(a.assigned) || "—"}</td><td>${fmtDate(a.due) || "—"}</td></tr>`).join("");
    const inner = `<h1>Assignments</h1>
      ${rows ? `<div class="table-wrap"><table class="list"><thead><tr><th>Assignment</th><th>Assigned</th><th>Due</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small" style="margin-top:12px">Assignments open on the course's own site. Due dates are from the original term.</p>`
      : `<p class="empty">This course has no graded assignments listed on its site.</p>`}`;
    return courseFrame(course, reviews, "assignments", "Assignments", inner);
  }
  function viewFiles(course, reviews) {
    const files = [];
    for (const id of lectureOrder(course)) {
      const l = course.lectures[id];
      if (l.slides) files.push({ name: decodeURIComponent(l.slides.split("/").pop()), url: l.slides, kind: "Slides", l, id });
      if (l.notes && /\.(pdf|txt)$/i.test(l.notes)) files.push({ name: decodeURIComponent(l.notes.split("/").pop()), url: l.notes, kind: "Notes", l, id });
      for (const r of l.readings || []) if (r.url && /\.pdf$/i.test(r.url)) files.push({ name: decodeURIComponent(r.url.split("/").pop()), url: r.url, kind: "Reading", l, id });
    }
    const inner = `<h1>Files</h1>${files.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Name</th><th>Type</th><th>Lecture</th></tr></thead><tbody>
      ${files.map((f) => `<tr><td>${icon("file").replace("<svg", '<svg width="16" height="16" style="vertical-align:-3px;margin-right:6px"')}<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a></td><td>${f.kind}</td><td><a href="#/c/${course.id}/lecture/${f.id}">${esc(lectureLabel(course, f.l))}</a></td></tr>`).join("")}
      </tbody></table></div><p class="muted small" style="margin-top:12px">Files stay on the course's own server; these are links.</p>` : `<p class="empty">No downloadable files listed.</p>`}`;
    return courseFrame(course, reviews, "files", "Files", inner);
  }
  function viewSyllabus(course, reviews) {
    const rows = [];
    course.modules.forEach((m) => m.items.forEach((it) => {
      if (it.type === "lecture") { const l = course.lectures[it.id]; rows.push([l.date, m.title, `${icon("video").replace("<svg", '<svg width="15" height="15" style="vertical-align:-2px;margin-right:6px"')}<a href="#/c/${course.id}/lecture/${it.id}">${esc(lectureLabel(course, l))}: ${esc(l.title)}</a>`]); }
      else if (it.type === "assignment") { const a = course.assignments.find((x) => x.url === it.url) || {}; rows.push([a.assigned, m.title, `${icon("assignment").replace("<svg", '<svg width="15" height="15" style="vertical-align:-2px;margin-right:6px"')}<a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a>${a.due ? ` <span class="muted">· due ${fmtDate(a.due, { month: "short", day: "numeric" })}</span>` : ""}`]); }
      else rows.push([null, m.title, `<span class="muted">${esc(it.title)}</span>`]);
    }));
    const inner = `<h1>Syllabus</h1><p class="home-summary">${esc(course.summary)}</p>
      <h2 style="margin-top:24px">Course summary</h2>
      <div class="table-wrap"><table class="list"><thead><tr><th>Date</th><th>Module</th><th>Details</th></tr></thead><tbody>
      ${rows.map(([d, m, html]) => `<tr><td style="white-space:nowrap">${d ? fmtDate(d, { weekday: "short", month: "short", day: "numeric" }) : "—"}</td><td class="muted" style="white-space:nowrap">${esc(m)}</td><td>${html}</td></tr>`).join("")}
      </tbody></table></div>`;
    return courseFrame(course, reviews, "syllabus", "Syllabus", inner);
  }
  function viewPeople(course, reviews) {
    const inner = `<h1>People</h1><div class="table-wrap"><table class="list"><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody>
      ${course.instructors.map((n) => `<tr><td style="display:flex;align-items:center;gap:10px">${avatar(n.split(" ").map((w) => w[0]).join(""), 32)}${esc(n)}</td><td>Instructor</td></tr>`).join("")}
      </tbody></table></div><p class="muted small" style="margin-top:12px">Instructor names are as listed on the course site for ${esc(course.term)}.${reviews ? ` ${plural(reviews.counts.people, "HN commenter")} reviewed this course; see <a href="#/c/${course.id}/discussions">Discussions</a>.` : ""}</p>`;
    return courseFrame(course, reviews, "people", "People", inner);
  }

  // ---------------------------------------------------------------- discussions (HN reviews)
  const LABEL_TEXT = { recommend: "Recommends", mixed: "Mixed", warn: "Warns" };
  function reviewEntry(r) {
    return `<div class="entry">
      <div class="entry-head">${avatar(r.author)}<div><a class="who" href="https://news.ycombinator.com/user?id=${encodeURIComponent(r.author)}" target="_blank" rel="noopener">${esc(r.author)}</a>
        <div class="muted small">${fmtDate(r.date)}${r.story ? ` · in “${esc(clip(r.story, 70))}”` : ""}</div></div>
        <span style="flex:1"></span><span class="badge ${r.label}">${LABEL_TEXT[r.label]}${r.strong ? " ★" : ""}</span></div>
      ${r.quote ? `<blockquote>${esc(r.quote)}</blockquote>` : ""}
      ${(r.liked?.length || r.caveats?.length) ? `<div class="tags">${(r.liked || []).map((t) => `<span class="tag">+ ${esc(t)}</span>`).join("")}${(r.caveats || []).map((t) => `<span class="tag bad">− ${esc(t)}</span>`).join("")}</div>` : ""}
      <details><summary>Full comment</summary><p>${esc(r.text)}</p></details>
      <div class="foot">${r.background ? `<span>${esc(r.background)}</span>` : ""}${r.hours ? `<span>${r.hours} hours</span>` : ""}<a href="${esc(r.url)}" target="_blank" rel="noopener">View on Hacker News ↗</a></div>
    </div>`;
  }
  function viewDiscussions(course, reviews) {
    if (!reviews) return courseFrame(course, reviews, "discussions", "Discussions", `<h1>Discussions</h1><p class="empty">No Hacker News reviews collected yet.</p>`);
    const c = reviews.counts;
    const all = reviews.reviews.filter((r) => ["recommend", "mixed", "warn"].includes(r.label));
    const n = (label) => all.filter((r) => r.label === label).length;
    let list = ui.reviewFilter === "all" ? [...all] : all.filter((r) => r.label === ui.reviewFilter);
    list.sort(ui.reviewSort === "oldest" ? (a, b) => a.date.localeCompare(b.date)
      : ui.reviewSort === "strongest" ? (a, b) => (b.strong - a.strong) || b.date.localeCompare(a.date)
      : (a, b) => b.date.localeCompare(a.date));
    const chip = (key, label) => `<button class="chip ${ui.reviewFilter === key ? "on" : ""}" data-action="review-filter" data-v="${key}">${label}</button>`;
    const sortChip = (key, label) => `<button class="chip ${ui.reviewSort === key ? "on" : ""}" data-action="review-sort" data-v="${key}">${label}</button>`;
    const inner = `<h1>Discussions</h1>
      <p>${plural(c.people, "Hacker News commenter")} reviewed this course: <b style="color:var(--ok)">${c.recommend} recommend</b> · <b style="color:var(--mixed)">${c.mixed} mixed</b> · <b style="color:var(--warn)">${c.warn} warn</b> (each person counted once). Another ${plural(c.mention, "comment")} mention it without judging it.</p>
      <div class="filters">${chip("all", `All (${all.length})`)}${chip("recommend", `Recommend (${n("recommend")})`)}${chip("mixed", `Mixed (${n("mixed")})`)}${chip("warn", `Warn (${n("warn")})`)}
        <span style="width:16px"></span>${sortChip("newest", "Newest")}${sortChip("oldest", "Oldest")}${sortChip("strongest", "Most enthusiastic")}</div>
      ${list.map(reviewEntry).join("") || `<p class="empty">No reviews with this label.</p>`}
      <p class="muted small">An LLM (Claude Sonnet) labeled each comment and picked the quote; labels can be wrong. Every review links to the original comment. ${plural(reviews.scanned, "comment")} scanned, collected ${fmtDate(reviews.generated)}.</p>`;
    return courseFrame(course, reviews, "discussions", "Discussions", inner);
  }

  // ---------------------------------------------------------------- grades
  function bars(items, bad, max) {
    if (!items.length) return `<p class="muted small">Nothing mentioned yet.</p>`;
    return items.map((t) => `<div class="bar-row"><span>${esc(t.phrase)}</span><div class="bar ${bad ? "bad" : ""}"><span style="width:${Math.max(6, (t.count / max) * 100)}%"></span></div><span class="muted">${t.count}</span></div>`).join("");
  }
  function viewGrades(course, reviews) {
    if (!reviews) return courseFrame(course, reviews, "grades", "Grades", `<h1>Grades</h1><p class="empty">No grade yet.</p>`);
    const c = reviews.counts;
    const row = (name, score, out, note) => `<tr><td>${name}<div class="muted small">${note}</div></td><td class="num"><b>${score}</b></td><td class="num muted">${out}</td></tr>`;
    const max = Math.max(1, ...reviews.liked.map((x) => x.count), ...reviews.caveats.map((x) => x.count));
    const years = Object.entries(reviews.byYear || {});
    const maxY = Math.max(1, ...years.map(([, n]) => n));
    const inner = `<h1>Grades</h1>
      <p class="muted">How Hacker News grades this course, from ${plural(c.people, "reviewer")}. Each person counts once.</p>
      <div class="grade-total"><div class="grade-letter" style="background:${gradeColor(reviews.grade)}">${esc(reviews.grade)}</div>
        <div><div style="font-size:22px">${Math.round(reviews.score * 100)}%</div><div class="muted small">Recommend counts 1, mixed ½, warn 0, plus two neutral “prior” votes so small samples don't get an automatic A+.</div></div></div>
      <div class="table-wrap" style="max-width:760px"><table class="list"><thead><tr><th>Item</th><th class="num">Score</th><th class="num">Out of</th></tr></thead><tbody>
        ${row("Recommended", c.recommend, c.people, "Said to take or watch it")}
        ${row("Mixed", c.mixed, c.people, "Clear pros and cons")}
        ${row("Warned against", c.warn, c.people, "Mainly negative")}
        ${row("Enthusiastic ★", c.strong, c.people, "“Best course I've taken”")}
        ${row("Reported hours", reviews.hours.length ? `${reviews.hoursMedian} h` : "—", reviews.hours.length ? `median of ${reviews.hours.length}` : "", "Total time spent, when someone said")}
      </tbody></table></div>
      <div class="two-col" style="margin-top:28px">
        <div><h3>Loved for</h3>${bars(reviews.liked, false, max)}</div>
        <div><h3>Watch out for</h3>${bars(reviews.caveats, true, max)}</div>
      </div>
      ${years.length ? `<h3 style="margin-top:28px">Reviews by year</h3><div style="max-width:760px">${years.map(([y, n]) => `<div class="bar-row"><span>${y}</span><div class="bar"><span style="width:${(n / maxY) * 100}%;background:var(--link)"></span></div><span class="muted">${n}</span></div>`).join("")}</div>` : ""}`;
    return courseFrame(course, reviews, "grades", "Grades", inner);
  }

  // ---------------------------------------------------------------- global pages
  async function viewCourses() {
    const catalog = (await loadCatalog()) || [];
    const topics = [...new Set(catalog.map((c) => c.topic))].sort();
    const schools = [...new Set(catalog.map((c) => c.schoolShort))].sort();
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;
    const rows = catalog.map((c, i) => `<tr data-i="${i}" data-text="${esc([c.code, c.name, c.school, c.schoolShort, c.topic, c.formerly].join(" ").toLowerCase())}"
        data-topic="${esc(c.topic)}" data-school="${esc(c.schoolShort)}" data-people="${c.hn?.people || 0}" data-score="${c.hn?.score ?? -1}" data-name="${esc((c.schoolShort + " " + c.code).toLowerCase())}">
      <td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c.color};margin-right:8px"></span><a href="#/c/${c.id}">${esc(codeOf(c))} ${esc(c.name)}</a>${c.formerly ? ` <span class="muted small">(was ${esc(c.formerly)})</span>` : ""}</td>
      <td>${esc(c.schoolShort)}</td><td>${esc(c.topic)}</td><td style="white-space:nowrap">${esc(c.firstOffered || "—")}</td><td style="white-space:nowrap">${esc(c.term)}</td>
      <td class="num">${c.stats.lectures}</td>
      <td class="num">${c.stats.videos}${c.stats.olderVideos ? ` <span class="muted small" title="from an older offering">(${c.stats.olderVideos} older)</span>` : ""}</td>
      <td class="num"><b style="color:${gradeColor(c.hn?.grade)}">${esc(c.hn?.grade || "—")}</b> <span class="muted small">${c.hn ? `(${c.hn.people})` : ""}</span></td></tr>`).join("");
    setTimeout(applyCourseFilter);
    return header([["Courses"]]) + `<div class="dash-main"><h1>All courses</h1>
      <div class="filters">
        <input id="course-q" class="search" type="search" placeholder="Search by name, code or school" value="${esc(ui.q || "")}" aria-label="Search courses">
        <select id="course-topic" aria-label="Topic">${opt("all", "All topics", ui.topic)}${topics.map((t) => opt(t, t, ui.topic)).join("")}</select>
        <select id="course-school" aria-label="School">${opt("all", "All schools", ui.school || "all")}${schools.map((s) => opt(s, s, ui.school)).join("")}</select>
        <select id="course-sort" aria-label="Sort">${opt("new", "Newest first", ui.sort || "new")}${opt("people", "Most discussed on HN", ui.sort)}${opt("grade", "Best HN grade", ui.sort)}${opt("az", "A to Z", ui.sort)}</select>
        <span id="course-count" class="muted small" style="align-self:center"></span>
      </div>
      <div class="table-wrap"><table class="list" id="course-table"><thead><tr><th>Course</th><th>School</th><th>Topic</th><th>First offered</th><th>Latest term</th><th class="num">Lectures</th><th class="num">Videos</th><th class="num">HN grade</th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>`;
  }
  function applyCourseFilter() {
    const tbody = document.querySelector("#course-table tbody");
    if (!tbody) return;
    ui.q = document.getElementById("course-q").value;
    ui.topic = document.getElementById("course-topic").value;
    ui.school = document.getElementById("course-school").value;
    ui.sort = document.getElementById("course-sort").value;
    const words = ui.q.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = [...tbody.rows];
    let shown = 0;
    for (const r of rows) {
      const ok = words.every((w) => r.dataset.text.includes(w)) && (ui.topic === "all" || r.dataset.topic === ui.topic) && (ui.school === "all" || r.dataset.school === ui.school);
      r.style.display = ok ? "" : "none";
      shown += ok;
    }
    const key = { new: (r) => +r.dataset.i, people: (r) => -r.dataset.people, grade: (r) => -r.dataset.score, az: (r) => r.dataset.name }[ui.sort];
    rows.sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : +a.dataset.i - +b.dataset.i; }).forEach((r) => tbody.appendChild(r));
    document.getElementById("course-count").textContent = `${shown} of ${rows.length} courses`;
  }
  async function viewTopics() {
    const catalog = (await loadCatalog()) || [];
    const groups = {};
    catalog.forEach((c) => (groups[c.topic] ??= []).push(c));
    return header([["Topics"]]) + `<div class="dash-main"><h1>Topics</h1>${Object.entries(groups).map(([t, cs]) =>
      `<div class="module"><div class="module-head" style="cursor:default"><h3>${esc(t)}</h3><span class="done-count">${plural(cs.length, "course")}</span></div><div class="items">
        ${cs.map((c) => `<div class="item-row">${icon("courses", "ico")}<div class="main"><a class="title" href="#/c/${c.id}">${esc(c.schoolShort)} ${esc(codeOf(c))}: ${esc(c.name)}</a><div class="meta"><span>${esc(c.term)}</span><span>${c.stats.videos} videos</span>${c.hn ? `<span>HN ${esc(c.hn.grade)}</span>` : ""}</div></div></div>`).join("")}
      </div></div>`).join("")}</div>`;
  }
  async function viewCalendar() {
    const catalog = (await loadCatalog()) || [];
    const courses = (await Promise.all(catalog.map((c) => loadCourse(c.id)))).filter(Boolean);
    const events = courses.flatMap((c) => Object.entries(c.lectures).filter(([, l]) => l.date).map(([id, l]) => ({ c, id, l })))
      .sort((a, b) => a.l.date.localeCompare(b.l.date));
    const byMonth = {};
    events.forEach((e) => (byMonth[e.l.date.slice(0, 7)] ??= []).push(e));
    const undated = courses.filter((c) => Object.values(c.lectures).every((l) => !l.date));
    return header([["Calendar"]]) + `<div class="dash-main"><h1>Calendar</h1><p class="muted">Every dated lecture across all courses, in the order it was taught.</p>
      ${Object.entries(byMonth).map(([m, es]) => `<div class="module"><div class="module-head" style="cursor:default"><h3>${fmtDate(m + "-01", { month: "long", year: "numeric" })}</h3><span class="done-count">${plural(es.length, "lecture")}</span></div><div class="items">
        ${es.map(({ c, id, l }) => `<div class="item-row"><span style="width:58px;flex:none" class="muted small">${fmtDate(l.date, { month: "short", day: "numeric" })}</span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c.color};flex:none"></span><div class="main"><a class="title" href="#/c/${c.id}/lecture/${id}">${esc(l.title)}</a><div class="meta"><span>${esc(c.schoolShort)} ${esc(codeOf(c))}</span></div></div></div>`).join("")}
      </div></div>`).join("")}
      ${undated.length ? `<p class="muted small">Not on the calendar because the site lists no lecture dates: ${undated.map((c) => `<a href="#/c/${c.id}/modules">${esc(codeOf(c))}</a>`).join(", ")}.</p>` : ""}</div>`;
  }
  function viewAbout() {
    return header([["About"]]) + `<div class="dash-main" style="max-width:860px"><h1>About HackerCanvas</h1>
      <p class="home-summary">University CS courses, laid out lecture by lecture in a familiar learning-management layout, with reviews from Hacker News. Inspired by Karpathy's HackerTube.</p>
      <h3 style="margin-top:20px">Where the data comes from</h3>
      <ul>
        <li><b>Course structure</b>: parsed from each course's public schedule page. Each lecture links its video, slides, notes and readings.</li>
        <li><b>Videos</b>: embedded from the public YouTube uploads the course links to.</li>
        <li><b>Reviews</b>: Hacker News comments that name the course, found with the HN Algolia API. An LLM labels each one as recommend, mixed, warn or just a mention, and picks a verbatim quote. Each person counts once in the grade.</li>
      </ul>
      <h3 style="margin-top:20px">What this site does not do</h3>
      <ul>
        <li>It does not copy slides or files. Every file link goes to the course's own server.</li>
        <li>It has no accounts. Progress checkmarks stay in your browser.</li>
      </ul>
      <div class="notice">HackerCanvas is a personal project. It is not affiliated with Instructure, Canvas, Y Combinator, Hacker News or any university.</div></div>`;
  }

  // ---------------------------------------------------------------- router
  async function route() {
    const parts = (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
    const view = document.getElementById("view");
    let html, nav = "dashboard";
    try {
      if (!parts.length) html = await viewDashboard();
      else if (parts[0] === "courses") { nav = "courses"; html = await viewCourses(); }
      else if (parts[0] === "topics") { nav = "topics"; html = await viewTopics(); }
      else if (parts[0] === "calendar") { nav = "calendar"; html = await viewCalendar(); }
      else if (parts[0] === "about") { nav = "about"; html = viewAbout(); }
      else if (parts[0] === "c" && parts[1]) {
        nav = "courses";
        const [course, reviews] = await Promise.all([loadCourse(parts[1]), loadReviews(parts[1])]);
        if (!course) html = header([["Not found"]]) + `<div class="dash-main"><p class="empty">No course “${esc(parts[1])}”.</p></div>`;
        else {
          const page = parts[2] || "";
          html = page === "modules" ? viewModules(course, reviews)
            : page === "lecture" ? viewLecture(course, reviews, parts[3])
            : page === "assignments" ? viewAssignments(course, reviews)
            : page === "discussions" ? viewDiscussions(course, reviews)
            : page === "grades" ? viewGrades(course, reviews)
            : page === "files" ? viewFiles(course, reviews)
            : page === "syllabus" ? viewSyllabus(course, reviews)
            : page === "people" ? viewPeople(course, reviews)
            : viewHome(course, reviews);
          document.title = `${page ? page[0].toUpperCase() + page.slice(1) + ": " : ""}${course.code} · HackerCanvas`;
        }
      } else html = header([["Not found"]]) + `<div class="dash-main"><p class="empty">Page not found. <a href="#/">Go to the dashboard</a>.</p></div>`;
    } catch (err) {
      console.error(err);
      html = header([["Error"]]) + `<div class="dash-main"><p class="empty">Could not load the data. Serve this folder over HTTP (for example <code>python -m http.server</code>) instead of opening the file directly.</p></div>`;
    }
    if (!parts.length || parts[0] !== "c") document.title = "HackerCanvas";
    renderGlobalNav(nav);
    view.innerHTML = html;
  }

  // Re-render in place (keeps scroll) after a state change.
  async function rerender() { const y = window.scrollY; await route(); window.scrollTo(0, y); }

  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-action]");
    if (!t) return;
    const a = t.dataset.action;
    if (a === "part") {
      const wrap = document.querySelector(".video-wrap");
      if (wrap) wrap.innerHTML = `<iframe src="${esc(t.dataset.src)}" title="${esc(t.dataset.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"></iframe>`;
      t.parentElement.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === t));
    }
    else if (a === "play") {
      const wrap = t.closest(".video-wrap");
      wrap.innerHTML = `<iframe src="${esc(t.dataset.src)}" title="${esc(t.dataset.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"></iframe>`;
    }
    else if (a === "toggle-done") { e.preventDefault(); toggleDone(t.dataset.course, t.dataset.lid); await rerender(); }
    else if (a === "toggle-nav") { store.set("navHidden", !store.get("navHidden", false)); document.querySelector(".course-layout")?.classList.toggle("nav-hidden"); }
    else if (a === "toggle-module") {
      const mod = t.closest(".module"); const key = mod.dataset.key; const c = store.get("collapsed", {});
      c[key] = !c[key]; store.set("collapsed", c); mod.classList.toggle("collapsed", c[key]); t.setAttribute("aria-expanded", String(!c[key]));
    } else if (a === "collapse-all" || a === "expand-all") {
      const c = store.get("collapsed", {});
      document.querySelectorAll(".module[data-key]").forEach((m) => { c[m.dataset.key] = a === "collapse-all"; m.classList.toggle("collapsed", a === "collapse-all"); });
      store.set("collapsed", c);
    } else if (a === "review-filter") { ui.reviewFilter = t.dataset.v; await rerender(); }
    else if (a === "review-sort") { ui.reviewSort = t.dataset.v; await rerender(); }
    else if (a === "topic") { ui.topic = t.dataset.v; await rerender(); }
  });
  document.addEventListener("input", (e) => { if (e.target.matches?.("#course-q, #course-topic, #course-school, #course-sort")) applyCourseFilter(); });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".module-head[data-action]")) { e.preventDefault(); e.target.click(); }
  });
  window.addEventListener("hashchange", async () => {
    ui.reviewFilter = "all";
    await route();
    window.scrollTo(0, 0);
  });
  route();
})();
