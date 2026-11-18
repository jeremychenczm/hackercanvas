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
    map: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6l10-1M6 8l5 8M18 7l-5 9"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    next: '<path d="M9 18l6-6-6-6"/>',
  };
  const icon = (name, cls = "") =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "check" ? 3.2 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;

  // ---------------------------------------------------------------- state
  // Progress lives in this browser only. Everything is marked by hand; Export/Import on the dashboard moves it.
  //   done: { courseId: [lectureId] }
  //   my:   { courseId: { status: "active" | "paused" | "finished", since: "YYYY-MM-DD", touched: ISO time } }
  //   hw:   { courseId: { "url|title": "doing" | "done" } }
  const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
  const done = () => store.get("done", {});
  const isDone = (cid, lid) => (done()[cid] || []).includes(lid);
  const myCourses = () => store.get("my", {});
  // Every progress write stamps "updated", which sync compares across browsers.
  function saveProgress(k, v) {
    store.set(k, v);
    store.set("updated", new Date().toISOString());
    if (syncCfg()) { clearTimeout(syncState.timer); syncState.timer = setTimeout(syncAndRefresh, 1500); }
  }
  function setCourse(cid, status) {
    const m = myCourses();
    if (status) m[cid] = { since: today(), ...m[cid], status, touched: new Date().toISOString() };
    else delete m[cid];
    saveProgress("my", m);
  }
  // Marking anything in a course adds it to My courses.
  const touch = (cid) => setCourse(cid, myCourses()[cid]?.status || "active");
  function toggleDone(cid, lid) {
    const d = done();
    const set = new Set(d[cid] || []);
    set.has(lid) ? set.delete(lid) : set.add(lid);
    d[cid] = [...set];
    saveProgress("done", d);
    touch(cid);
  }
  const HW_STATES = [["todo", "Not started"], ["doing", "In progress"], ["done", "Done"]];
  const hwKey = (a) => `${a.url}|${a.title}`;
  const hwAll = () => store.get("hw", {});
  const hwState = (cid, a) => hwAll()[cid]?.[hwKey(a)] || "todo";
  function setHw(cid, key, state) {
    const h = hwAll();
    const c = h[cid] || {};
    if (state === "todo") delete c[key]; else c[key] = state;
    h[cid] = c;
    saveProgress("hw", h);
    touch(cid);
  }
  // A module item names its assignment by URL and title, but some share a URL (15-213's labs page) or add a prefix.
  function assignmentFor(course, item) {
    const same = course.assignments.filter((a) => a.url === item.url);
    return same.find((a) => a.title === item.title) || (same.length === 1 ? same[0] : same.find((a) => item.title.includes(a.title))) || item;
  }
  function progressOf(course) {
    const order = lectureOrder(course);
    const d = new Set(done()[course.id] || []);
    const h = hwAll()[course.id] || {};
    return {
      lectures: order.length, lecturesDone: order.filter((id) => d.has(id)).length,
      hw: course.assignments.length, hwDone: course.assignments.filter((a) => h[hwKey(a)] === "done").length,
      hwDoing: course.assignments.filter((a) => h[hwKey(a)] === "doing"),
      next: order.find((id) => !d.has(id)),
    };
  }
  // Lecture marks made before My courses existed: put those courses on the list once.
  if (store.get("my", null) === null) {
    const now = new Date().toISOString();
    store.set("my", Object.fromEntries(Object.entries(done()).filter(([, ids]) => ids.length).map(([cid]) => [cid, { status: "active", since: today(), touched: now }])));
  }
  const PROGRESS_KEYS = ["done", "my", "hw"];
  // Marks made before "updated" existed get the oldest stamp, so a synced copy from another browser wins over them.
  if (!store.get("updated", null) && PROGRESS_KEYS.some((k) => Object.keys(store.get(k, {})).length)) store.set("updated", "1970-01-01T00:00:00.000Z");
  const progressData = () => ({ app: "hackercanvas", version: 1, updated: store.get("updated", null), ...Object.fromEntries(PROGRESS_KEYS.map((k) => [k, store.get(k, {})])) });
  function exportProgress() {
    const data = { ...progressData(), exported: new Date().toISOString() };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `hackercanvas-progress-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importProgress(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { alert("That file is not valid JSON."); return; }
    if (data?.app !== "hackercanvas" || !PROGRESS_KEYS.every((k) => data[k] && typeof data[k] === "object" && !Array.isArray(data[k]))) {
      alert("That file is not a HackerCanvas progress export."); return;
    }
    if (!confirm(`Replace the progress saved in this browser with the file from ${fmtDate(String(data.exported || "").slice(0, 10)) || "an unknown date"}?`)) return;
    PROGRESS_KEYS.forEach((k) => saveProgress(k, data[k]));
    await rerender();
  }

  // ---------------------------------------------------------------- sync (optional)
  // A secret GitHub Gist holds the same JSON as Export. Each browser keeps its own token (gist scope only).
  // On load and when the tab comes back, the copy with the newer "updated" wins; changes go up 1.5 s after they're made.
  const SYNC_FILE = "hackercanvas-progress.json";
  const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=gist&description=HackerCanvas%20sync";
  const syncCfg = () => store.get("sync", null); // { token, gist, last }
  const syncState = { busy: false, connecting: false, error: "", timer: null };
  const ghHeaders = (token, body) => ({ Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) });
  async function gh(token, path, opts = {}) {
    const r = await fetch("https://api.github.com" + path, { ...opts, cache: "no-store", headers: ghHeaders(token, opts.body) });
    if (r.status === 401) throw new Error("GitHub didn't accept the token. It may have expired or been revoked.");
    if (r.status === 403 || r.status === 404) throw new Error("GitHub refused. Check that the token has the gist scope.");
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    return r.json();
  }
  const pushBody = () => JSON.stringify({ files: { [SYNC_FILE]: { content: JSON.stringify(progressData(), null, 2) } } });
  // Returns true when the gist's copy replaced this browser's.
  async function syncNow() {
    const cfg = syncCfg();
    if (!cfg || syncState.busy) return false;
    clearTimeout(syncState.timer); syncState.timer = null;
    syncState.busy = true;
    let changed = false;
    try {
      const g = await gh(cfg.token, `/gists/${cfg.gist}`);
      let remote = null;
      try { remote = JSON.parse(g.files?.[SYNC_FILE]?.content || "null"); } catch { /* unreadable: overwrite it */ }
      const local = store.get("updated", null);
      if (remote?.app === "hackercanvas" && remote.updated && (!local || remote.updated > local)) {
        PROGRESS_KEYS.forEach((k) => store.set(k, remote[k] && typeof remote[k] === "object" ? remote[k] : {}));
        store.set("updated", remote.updated);
        changed = true;
      } else if (local && local !== remote?.updated) {
        await gh(cfg.token, `/gists/${cfg.gist}`, { method: "PATCH", body: pushBody() });
      }
      store.set("sync", { ...syncCfg(), last: new Date().toISOString() });
      syncState.error = "";
    } catch (err) { syncState.error = err.message; }
    syncState.busy = false;
    return changed;
  }
  async function syncAndRefresh() {
    const changed = await syncNow();
    // Don't redraw over a playing video; the new marks show on the next page.
    if (changed && !document.querySelector(".video-wrap iframe")) await rerender();
    else { const el = document.getElementById("sync-line"); if (el) el.innerHTML = syncLine(); }
  }
  async function syncConnect(token) {
    token = token.trim();
    if (!token) return;
    syncState.connecting = true; syncState.error = "";
    await rerender();
    try {
      let gist = null;
      for (let page = 1; page <= 10 && !gist; page++) { // reuse the gist another browser made
        const list = await gh(token, `/gists?per_page=100&page=${page}`);
        gist = list.find((g) => g.files?.[SYNC_FILE])?.id || null;
        if (list.length < 100) break;
      }
      if (!gist) {
        gist = (await gh(token, "/gists", { method: "POST", body: JSON.stringify({ description: "HackerCanvas progress, synced by hackercanvas.com", public: false,
          files: { [SYNC_FILE]: { content: JSON.stringify(progressData(), null, 2) } } }) })).id;
      }
      store.set("sync", { token, gist, last: null });
      syncState.connecting = false;
      await syncNow();
    } catch (err) { syncState.error = err.message; }
    syncState.connecting = false;
    await rerender();
  }
  function syncDisconnect() {
    store.set("sync", null);
    syncState.error = ""; clearTimeout(syncState.timer); syncState.timer = null;
  }
  const clock = (iso) => {
    const d = new Date(iso), mins = Math.round((Date.now() - d) / 60000);
    return mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : fmtDate(d.toLocaleDateString("en-CA"));
  };
  function syncLine() {
    const cfg = syncCfg();
    if (!cfg) return "Saved in this browser only. Export a file to back it up, or sync it to other devices through GitHub.";
    if (syncState.error) return `<span class="bad">Sync failed: ${esc(syncState.error)}</span>`;
    return `Synced through a secret GitHub Gist${cfg.last ? ` · last synced ${clock(cfg.last)}` : ""}.`;
  }
  function syncPanel() {
    const cfg = syncCfg();
    if (cfg) return `<div class="sync-panel">
      <p>This browser syncs with <a href="https://gist.github.com/${esc(cfg.gist)}" target="_blank" rel="noopener">your secret gist</a>. To add another device, open HackerCanvas there, press Sync and paste a token: this one, or a new one from <a href="${TOKEN_URL}" target="_blank" rel="noopener">GitHub</a>.</p>
      <div class="row"><button class="btn" data-action="sync-now">Sync now</button><button class="btn" data-action="sync-disconnect">Disconnect this browser</button></div>
      <p class="muted small">Disconnecting removes the token from this browser and leaves the gist. To stop sync everywhere, delete the token on GitHub.</p></div>`;
    return `<div class="sync-panel">
      <p><b>Sync across devices with a GitHub Gist.</b> Your progress goes into a secret gist in your GitHub account, and every browser you connect reads and writes it. A secret gist isn't listed or searchable, but anyone with its link can open it.</p>
      <ol><li><a href="${TOKEN_URL}" target="_blank" rel="noopener">Create a GitHub token</a> with only the <b>gist</b> scope (the link fills it in).</li><li>Paste it here. It is kept in this browser only.</li></ol>
      <div class="row"><input id="sync-token" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_…" aria-label="GitHub token">
        <button class="btn primary" data-action="sync-connect" ${syncState.connecting ? "disabled" : ""}>${syncState.connecting ? "Connecting…" : "Connect"}</button></div>
      ${syncState.error ? `<p class="bad small">${esc(syncState.error)}</p>` : ""}</div>`;
  }
  document.addEventListener("visibilitychange", () => {
    const cfg = syncCfg();
    if (!cfg) return;
    if (document.visibilityState === "hidden" && syncState.timer) { // leaving with an unsent change: send it now
      clearTimeout(syncState.timer); syncState.timer = null;
      fetch(`https://api.github.com/gists/${cfg.gist}`, { method: "PATCH", keepalive: true, headers: ghHeaders(cfg.token, true), body: pushBody() }).catch(() => {});
    } else if (document.visibilityState === "visible") syncAndRefresh();
  });
  const ui = { reviewFilter: "all", reviewSort: "newest", topic: "all", school: "all", sort: "new", q: "", syncOpen: false };

  // ---------------------------------------------------------------- data
  const loadCatalog = () => json("data/catalog.json");
  const loadCourse = (id) => json(`data/courses/${id}.json`);
  const loadReviews = (id) => json(`data/reviews/${id}.json`);
  const loadStudy = (course) => (course?.stats?.study ? json(`data/study/${course.id}.json`) : Promise.resolve(null));
  const hms = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const lectureOrder = (course) =>
    course.modules.flatMap((m) => m.items.filter((i) => i.type === "lecture").map((i) => i.id));
  const lectureLabel = (course, l) => {
    const id = Object.keys(course.lectures).find((k) => course.lectures[k] === l) || "";
    const label = id.startsWith("w") ? `Week ${l.num}` : id.startsWith("r") ? `Recording ${l.num}` : `Lecture ${l.num}`;
    return l.materialsTerm ? `${l.materialsTerm} · ${label}` : label; // materials kept from an older offering
  };
  const hasVideo = (l) => Boolean(l.youtube || l.playlist || l.panopto);
  // Official recordings in a school's public Panopto folder (e.g. CMU 15-213 Fall 2015).
  const panoptoBase = (p) => `https://${encodeURIComponent(p.host)}/Panopto`;
  const panoptoEmbed = (p, id = p.id) => `${panoptoBase(p)}/Pages/Embed.aspx?id=${encodeURIComponent(id)}&autoplay=true&offerviewer=true&showtitle=true&showbrand=false&interactivity=all`;
  const panoptoViewer = (p, id = p.id) => `${panoptoBase(p)}/Pages/Viewer.aspx?id=${encodeURIComponent(id)}`;
  const panoptoThumb = (p) => `${panoptoBase(p)}/Services/FrameGrabber.svc/FrameRedirect?objectId=${encodeURIComponent(p.id)}&mode=Delivery`;
  const videoPartCount = (l) => 1 + ((l.panopto ? l.panopto.parts : l.videoParts)?.length || 0);
  const codeOf = (c) => (/^\s*(tbd|n\/a)?\s*$/i.test(c.code || "") ? "" : c.code); // some new courses have no number yet
  const embedId = (id) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
  const embedSrc = (l) => l.panopto ? panoptoEmbed(l.panopto)
    : l.youtube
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
    ["search", "Search", "#/search"],
    ["map", "Map", "#/map"],
    ["topics", "Topics", "#/topics"],
    ["calendar", "Calendar", "#/calendar"],
    ["about", "About", "#/about"],
  ];
  function renderGlobalNav(active) {
    document.getElementById("global-nav").innerHTML =
      `<a class="logo" href="#/" title="HackerCanvas"><img src="assets/logo-96.png" alt="HackerCanvas" width="52" height="52"></a>` +
      NAV.map(([key, label, href]) =>
        `<a class="item ${key === active ? "active" : ""}" href="${href}">${icon(key)}<span>${label}</span></a>`).join("") +
      `<div class="spacer"></div>`;
  }

  const header = (crumbs, withBurger = false) =>
    `<div class="page-header">${withBurger ? `<button class="burger" data-action="toggle-nav" aria-label="Show or hide course navigation">${icon("burger")}</button>` : ""}
      <div class="crumbs">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span class="here">${esc(c[0])}</span>` : `<a href="${c[1]}">${esc(c[0])}</a><span class="sep">›</span>`)).join("")}</div></div>`;

  // ---------------------------------------------------------------- dashboard
  function courseCard(c, extra = "") {
    const lectures = c.stats.lectures;
    const watched = (done()[c.id] || []).length;
    const pct = lectures ? Math.round((watched / lectures) * 100) : 0;
    // Every card shows its course code on the image, with or without a video thumbnail.
    const hero = (c.cover
      ? `<img src="${thumb(c.cover)}" onerror="${thumbFallback(c.cover)}" alt="" loading="lazy"><div class="tint" style="background:${c.color}"></div>`
      : c.coverImg
      ? `<img src="${esc(c.coverImg)}" onerror="this.remove()" alt="" loading="lazy"><div class="tint" style="background:${c.color}"></div>`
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
      ${extra}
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
    const reviewed = catalog.filter((c) => c.hn?.hnScore).sort((a, b) => b.hn.hnScore - a.hn.hnScore);
    const reviews = (await Promise.all(reviewed.slice(0, 20).map((c) => loadReviews(c.id)))).filter(Boolean);
    const recent = reviews.flatMap((r) => r.reviews.map((x) => ({ ...x, course: catalog.find((c) => c.id === r.course) })))
      .filter((x) => REVIEW_STANCES.includes(x.stance) && x.quote)
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    const totals = catalog.reduce((a, c) => ({ l: a.l + c.stats.lectures, v: a.v + c.stats.videos, p: a.p + (c.hn?.people || 0) }), { l: 0, v: 0, p: 0 });
    // My courses: in progress first, then paused, then finished; most recently touched first within each.
    const mine = myCourses();
    const rank = { active: 0, paused: 1, finished: 2 };
    const myCats = catalog.filter((c) => mine[c.id])
      .sort((a, b) => rank[mine[a.id].status] - rank[mine[b.id].status] || String(mine[b.id].touched).localeCompare(String(mine[a.id].touched)));
    const myData = await Promise.all(myCats.map((c) => loadCourse(c.id)));
    const myCards = myCats.map((c, i) => {
      const course = myData[i];
      if (!course) return courseCard(c);
      const p = progressOf(course), st = mine[c.id].status;
      const nl = p.next && course.lectures[p.next];
      return courseCard(c, `<div class="mine">
        ${st !== "active" ? `<span class="status ${st}">${st === "paused" ? "Paused" : "Finished"}</span>` : ""}
        <span>${p.lecturesDone}/${p.lectures} lectures${p.hw ? ` · ${p.hwDone}/${p.hw} assignments` : ""}${p.hwDoing.length ? ` · ${p.hwDoing.length} in progress` : ""}</span>
        ${nl && st !== "finished" ? `<a class="next" href="#/c/${c.id}/lecture/${p.next}" title="${esc(nl.title)}">Up next: ${esc(nl.title)}</a>` : ""}</div>`);
    });
    const todo = myCats.flatMap((c, i) => (myData[i] && mine[c.id].status === "active" ? progressOf(myData[i]).hwDoing.map((a) => ({ c, a })) : []));
    return header([["Dashboard"]]) + `<div class="dash"><div class="dash-main">
      <h1>Dashboard</h1>
      <p class="muted">${plural(catalog.length, "course")} · ${totals.l} lectures · ${totals.v} videos · ${totals.p} HN reviewers · <a href="#/courses">Browse all courses</a></p>
      <a class="map-banner" href="#/map"><span>✦</span><div><b>Course map</b><br>See how all the courses connect: one lane per field, prerequisites from left to right.</div></a>
      <div class="section-head"><h2>My courses</h2>
        <button class="btn" data-action="export" title="Download your progress as a JSON file">Export progress</button>
        <label class="btn" title="Load a progress file exported earlier">Import<input type="file" accept=".json,application/json" data-action="import" hidden></label>
        <button class="btn ${ui.syncOpen ? "on" : ""}" data-action="sync-toggle" aria-expanded="${ui.syncOpen}" title="Sync your progress across devices">Sync</button></div>
      <p class="muted small" id="sync-line">${syncLine()}</p>
      ${ui.syncOpen ? syncPanel() : ""}
      ${myCards.length ? `<div class="cards">${myCards.join("")}</div>`
        : `<div class="notice">You haven't started a course yet. Open a course and press <b>Start this course</b>, then mark lectures and assignments as you finish them.</div>`}
      <h2 style="margin-top:40px">Newest courses</h2>
      <p class="muted small">Sorted by when the course was first taught.</p>
      <div class="cards">${catalog.slice(0, 8).map((c) => courseCard(c)).join("")}</div>
      ${reviewed.length ? `<h2 style="margin-top:40px">Most recommended on Hacker News</h2>
      <div class="cards">${reviewed.slice(0, 8).map((c) => courseCard(c)).join("")}</div>` : ""}</div>
      <aside class="right-side">
        ${todo.length ? `<div class="side-box"><h3>To do</h3>${todo.map(({ c, a }) => `<div class="feed-item">${icon("assignment").replace("<svg", '<svg width="18" height="18" style="flex:none;color:#0b6fb8"')}<div><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title)}</a><br><a class="muted" href="#/c/${c.id}/assignments">${esc(c.schoolShort)} ${esc(codeOf(c))}</a> <span class="muted">· in progress</span></div></div>`).join("")}</div>` : ""}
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
    ["", "Home"], ["modules", "Modules"], ["study", "Study guide"], ["assignments", "Assignments"], ["discussions", "Discussions"],
    ["grades", "Grades"], ["files", "Files"], ["syllabus", "Syllabus"], ["people", "People"],
  ];
  function courseFrame(course, reviews, active, title, inner, right = "", extraCrumbs = []) {
    const hidden = store.get("navHidden", false);
    const nav = COURSE_NAV.filter(([key]) => key !== "study" || course.stats?.study).map(([key, label]) => {
      const count = key === "discussions" && reviewList(reviews).length ? `<span class="count">${reviewList(reviews).length}</span>` : "";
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
    const me = myCourses()[course.id], p = progressOf(course);
    const myBar = me
      ? `<div class="my-bar">
          <select class="status-select" data-action="course-status" data-course="${course.id}" aria-label="Course status">
            ${[["active", "In progress"], ["paused", "Paused"], ["finished", "Finished"]].map(([v, t]) => `<option value="${v}" ${me.status === v ? "selected" : ""}>${t}</option>`).join("")}</select>
          <span>${p.lecturesDone}/${p.lectures} lectures${p.hw ? ` · ${p.hwDone}/${p.hw} assignments${p.hwDoing.length ? ` (${p.hwDoing.length} in progress)` : ""}` : ""} · started ${fmtDate(me.since)}</span>
          <button class="linkish" data-action="course-leave" data-course="${course.id}" title="Your checkmarks stay; start the course again to bring them back">Remove from my courses</button></div>`
      : `<div class="my-bar">
          <button class="btn primary" data-action="course-start" data-course="${course.id}">${icon("check")}Start this course</button>
          <span class="muted">Puts it on your dashboard, where you follow the lectures and assignments you mark done.</span></div>`;
    const inner = `
      <h1>${esc(course.name)}</h1>
      <p class="muted">${esc(course.school)} · ${esc(course.instructors.join(", "))}</p>
      ${myBar}
      <p class="home-summary">${esc(course.summary)}</p>
      ${course.card ? `<div class="course-card">
        ${course.card.whyHN ? `<p><b>Why Hacker News recommends it.</b> ${esc(course.card.whyHN)}</p>` : ""}
        <div class="card-facts">${course.card.level ? `<span>Level: <b>${esc(course.card.level)}</b></span>` : ""}${course.card.workload ? `<span>Workload: <b>${esc(course.card.workload)}</b></span>` : ""}${course.card.bestFor ? `<span>Best for: <b>${esc(course.card.bestFor)}</b></span>` : ""}</div>
        ${course.card.topics?.length ? `<div class="tags">${course.card.topics.map((t) => `<span class="tag" style="background:#eef2ff;color:#2d3b6b">${esc(t)}</span>`).join("")}</div>` : ""}</div>` : ""}
      <dl class="kv">
        <dt>Course</dt><dd>${esc(codeOf(course))}${course.formerly ? ` <span class="muted">(formerly ${esc(course.formerly)})</span>` : ""}</dd>
        <dt>Term</dt><dd>${esc(course.term)}</dd>
        <dt>Language</dt><dd>${esc(course.language || "—")}</dd>
        <dt>Prerequisites</dt><dd>${esc(course.prerequisites || "Not listed")}</dd>
        <dt>First offered</dt><dd>${esc(course.firstOffered || "—")}</dd>
        <dt>Materials</dt><dd>${course.stats.lectures} lectures · ${course.stats.videos} videos · ${course.stats.slides} slide decks · ${course.stats.assignments} assignments</dd>
        <dt>Videos</dt><dd>${esc(videoSummary(course))}${course.video?.playlist ? ` · <a href="https://www.youtube.com/playlist?list=${encodeURIComponent(course.video.playlist)}" target="_blank" rel="noopener">course playlist</a>` : ""}${course.video?.panoptoFolder ? ` · <a href="${panoptoBase(course.video.panoptoFolder)}/Pages/Sessions/List.aspx#folderID=%22${encodeURIComponent(course.video.panoptoFolder.id)}%22" target="_blank" rel="noopener">recordings on Panopto</a>` : ""}</dd>
        <dt>Official site</dt><dd><a href="${esc(course.officialUrl)}" target="_blank" rel="noopener">${esc(course.officialUrl)}</a></dd>
      </dl>
      <div class="notice">${esc(course.license)} Data fetched ${fmtDate(course.fetched)} from <a href="${esc(course.sourceUrl)}" target="_blank" rel="noopener">the course schedule</a>.</div>
      ${next ? `<h2 style="margin-top:28px">${nextId === order[0] && !isDone(course.id, nextId) ? "Start here" : "Up next"}</h2>
        ${lectureRow(course, nextId)}` : ""}`;
    const right = `
      <div class="side-box"><h3>Hacker News grade</h3>
        ${g ? `<div class="grade-total"><div class="grade-letter" style="background:${gradeColor(g)}">${esc(g)}</div>
          <div class="small">${reviews.counts.strong_rec + reviews.counts.rec} recommend<br>${reviews.counts.mixed} mixed · ${reviews.counts.critical} critical<br><span class="muted">from ${plural(reviews.counts.people, "reviewer")}</span></div></div>`
          : `<p class="muted small">Not enough HN reviews yet.</p>`}
        <a class="btn btn-block" href="#/c/${course.id}/discussions">${icon("chat")}Read HN reviews</a>
        <a class="btn btn-block" href="#/c/${course.id}/grades">${icon("assignment")}See the grade breakdown</a>
      </div>
      <div class="side-box"><h3>Course</h3>
        <a class="btn btn-block ${me ? "primary" : ""}" href="#/c/${course.id}/modules">${icon("courses")}View modules</a>
        <a class="btn btn-block" href="${esc(course.officialUrl)}" target="_blank" rel="noopener">${icon("external")}Open official site</a>
      </div>
      <div id="course-links"></div>`;
    setTimeout(() => fillCourseLinks(course));
    return courseFrame(course, reviews, "", "Home", inner, right);
  }
  // Prerequisites (stated by the course, with source) and courses the same HN users also recommend.
  async function fillCourseLinks(course) {
    const box = document.getElementById("course-links");
    if (!box) return;
    const [prereqs, related, catalog] = await Promise.all([json("data/prereqs.json"), json("data/related.json"), loadCatalog()]);
    const byId = Object.fromEntries((catalog || []).map((c) => [c.id, c]));
    const name = (c) => `${c.schoolShort} ${codeOf(c) || ""}`.trim();
    const pre = (prereqs || {})[course.id] || [];
    const rel = ((related || {})[course.id] || []).filter((r) => byId[r.id]);
    const after = Object.entries(prereqs || {}).filter(([, ps]) => ps.some((p) => p.catalogId === course.id)).map(([id]) => byId[id]).filter(Boolean);
    // alternatives ("CS 109 or STATS 116") share an anyOf key and show as one "one of" item
    const one = (p) => (p.catalogId && byId[p.catalogId] ? `<a href="#/c/${p.catalogId}">${esc(name(byId[p.catalogId]))}</a>` : `${esc(p.school || "")} ${esc(p.code)}`);
    const items = [], seenAlt = new Set();
    for (const p of pre) {
      if (!p.anyOf) { items.push({ p, head: `${one(p)}${p.catalogId && byId[p.catalogId] ? ` ${esc(byId[p.catalogId].name)}` : ""}` }); continue; }
      if (seenAlt.has(p.anyOf)) continue;
      seenAlt.add(p.anyOf);
      items.push({ p, head: `One of ${pre.filter((q) => q.anyOf === p.anyOf).map(one).join(", ")}` });
    }
    box.innerHTML = `
      ${pre.length ? `<div class="side-box"><h3>Before this course</h3>${items.map(({ p, head }) => `<div class="feed-item"><div>${head}
          <span class="muted">· ${p.kind === "recommended" ? "recommended" : "required"}</span>${p.quote ? `<q>${esc(clip(p.quote, 110))}</q>` : ""}${p.source ? `<a class="small" href="${esc(p.source)}" target="_blank" rel="noopener">source ↗</a>` : ""}</div></div>`).join("")}
          <p class="small"><a href="#/map/${course.id}">Show it on the course map →</a></p></div>` : ""}
      ${after.length ? `<div class="side-box"><h3>Courses that build on it</h3>${after.map((c) => `<div class="feed-item"><div><a href="#/c/${c.id}">${esc(name(c))}</a> ${esc(c.name)}</div></div>`).join("")}</div>` : ""}
      ${rel.length ? `<div class="side-box"><h3>Recommended together</h3>${rel.map((r) => `<div class="feed-item"><div><a href="#/c/${r.id}">${esc(name(byId[r.id]))}</a> ${esc(byId[r.id].name)} <span class="muted">· ${plural(r.shared, "shared recommender")}</span></div></div>`).join("")}</div>` : ""}`;
  }

  // ---------------------------------------------------------------- modules
  function lectureRow(course, lid) {
    const l = course.lectures[lid];
    const parts = videoPartCount(l);
    const tags = [hasVideo(l) && `Video${l.videoTerm || parts > 1 ? ` (${[l.videoTerm && esc(l.videoTerm), parts > 1 && `${parts} parts`].filter(Boolean).join(", ")})` : ""}`, l.slides && "Slides", l.notes && "Notes", l.readings?.length && "Readings"].filter(Boolean);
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
      const a = assignmentFor(course, item);
      const st = hwState(course.id, a), on = st === "done";
      return `<div class="item-row">${icon("assignment", "ico assignment")}
        <div class="main"><a class="title" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.title)} ${icon("external", "ext").replace("<svg", '<svg width="12" height="12"')}</a>
        <div class="meta">${st === "doing" ? `<span class="status doing">In progress</span>` : ""}${a.assigned ? `<span>Assigned ${fmtDate(a.assigned, { month: "short", day: "numeric" })}</span>` : ""}${a.due ? `<span>Due ${fmtDate(a.due, { month: "short", day: "numeric" })}</span>` : ""}<span>${a.unofficial ? "Student's GitHub copy" : "On the official site"}</span></div></div>
        <button class="check ${on ? "on" : ""}" data-action="hw-toggle" data-course="${course.id}" data-key="${esc(hwKey(a))}" title="${on ? "Marked done" : "Mark as done"}" aria-pressed="${on}">${icon("check")}</button></div>`;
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
  // ---------------------------------------------------------------- study guide
  const STUDY_LANGS = ["English", "Chinese (中文)", "Spanish (Español)", "Hindi (हिन्दी)", "Japanese (日本語)", "Korean (한국어)",
    "French (Français)", "German (Deutsch)", "Portuguese (Português)", "Vietnamese (Tiếng Việt)", "Arabic (العربية)", "Russian (Русский)"];
  const dots = (n) => `<span class="diff" title="Difficulty ${n} of 5" aria-label="Difficulty ${n} of 5">${"●".repeat(n)}<span>${"●".repeat(5 - n)}</span></span>`;
  const ytAt = (id, t) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&t=${Math.floor(t)}s`;
  const pageRange = (pg) => (pg[0] === pg[1] ? `slide ${pg[0]}` : `slides ${pg[0]}–${pg[1]}`);
  const hwFor = (study, lid) => (study?.overview?.assignments || []).filter((a) => a.lectures.includes(lid)).map((a) => a.title);

  function studyPrompt(course, lid, study) {
    const l = course.lectures[lid], p = study.lectures[lid];
    const lang = store.get("studyLang", "English");
    const about = store.get("studyAbout", "").trim();
    const hw = hwFor(study, lid);
    const lines = [
      `I want to study ${course.schoolShort} ${codeOf(course) || ""} "${course.name}", ${lectureLabel(course, l)}: "${l.title}"${l.lecturer ? ` (${l.lecturer})` : ""}, by working through its transcript and slides with you instead of watching the video.`.replace(/\s+/g, " "),
      "",
      "Materials (I'll attach or paste them):",
      l.slides && `- Slides (${p.pages} pages): ${l.slides}`,
      l.youtube && `- Video (${hms(p.duration)}): https://www.youtube.com/watch?v=${l.youtube}. The transcript is under the video's description: "Show transcript".`,
      course.officialUrl && `- Course site: ${course.officialUrl}`,
      "",
      `About me: ${about || "[what you already know, and what you find hard]"}`,
      `Goal: understand this lecture well${hw.length ? ` and be ready for ${hw.join(" and ")}` : ""}.`,
      "",
      "How to teach me:",
      "1. Follow the transcript and the slides together, in the lecture's order. Rebuild the lecturer's reasoning; don't just restate the slides.",
      "2. Keep apart what the lecturer says, what the slides show and what you add. Quote the lecturer only from the transcript. If the materials don't cover something, say so instead of guessing.",
      "3. One small idea at a time. Wait for me to say \"continue\" before the next one.",
      "4. For each formula, explain every symbol and each step. For diagrams and architectures, follow the data through them with a small concrete example.",
      "5. When the lecture assumes something I may not know, fill it in briefly, without going beyond the lecture.",
      "6. After each idea, ask me one or two short questions to check that I understood.",
      `7. Explain in ${lang}.${lang === "English" ? "" : " Keep technical terms in English the first time you use them."}`,
      "",
      "Lecture plan (video time, slide pages):",
      ...p.units.flatMap((u, i) => [
        `${i + 1}. ${u.title}${u.depth === "skim" ? " (context, go lighter)" : ""}: ${hms(u.start)}–${hms(u.end)}${u.pages ? `, ${pageRange(u.pages)}` : ""}`,
        `   ${u.points.join("; ")}`,
      ]),
      p.background.length ? "" : null,
      p.background.length ? `Background this lecture assumes: ${p.background.join("; ")}.` : null,
      "",
      "Where the transcript and slides part ways:",
      "- The transcript may be auto-generated: when a name or term looks garbled, use the spelling on the slides.",
      ...(p.caveats || []).map((x) => `- ${x}`),
      "",
      "Start with unit 1, first point.",
    ];
    return lines.filter((x) => x !== null && x !== undefined && x !== false).join("\n");
  }

  function studyPlanSection(course, lid, study) {
    const l = course.lectures[lid], p = study?.lectures?.[lid];
    if (!p) return "";
    const offsite = l.youtube && l.embed === false;
    const at = (t) => !l.youtube ? `<span>${hms(t)}</span>`
      : offsite ? `<a href="${esc(ytAt(l.youtube, t))}" target="_blank" rel="noopener">${hms(t)}</a>`
      : `<button class="linkish" data-action="seek" data-yt="${esc(l.youtube)}" data-t="${Math.floor(t)}" data-title="${esc(l.title)}">${hms(t)}</button>`;
    const units = p.units.map((u, i) => `
      <li class="unit ${u.depth}">
        <div class="unit-head"><span class="unit-num">${i + 1}</span><span class="unit-title">${esc(u.title)}</span>${u.depth === "skim" ? `<span class="tag skim" title="Context: lighter reading">Skim</span>` : `<span class="tag core" title="Needed for the rest of the course or the homework">Core</span>`}</div>
        <div class="unit-meta">${icon("video")}<span>${at(u.start)}–${hms(u.end)}</span> <span class="muted">(${Math.round((u.end - u.start) / 60)} min)</span>${u.pages && l.slides ? ` <span class="sep">·</span> ${icon("file")}<a href="${esc(l.slides)}#page=${u.pages[0]}" target="_blank" rel="noopener">${pageRange(u.pages)}</a>` : ""}</div>
        <ul class="points">${u.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        ${u.use ? `<div class="unit-use">${icon("assignment")}<span>${esc(u.use)}</span></div>` : ""}
      </li>`).join("");
    const lang = store.get("studyLang", "English");
    ui.studyCtx = { course, lid, study }; // the prompt box re-renders its text from this when its options change
    return `
      <section class="study" id="study-plan">
        <div class="study-head"><h2>Study plan</h2>
          <span class="muted small">${dots(p.difficulty)} · ${hms(p.duration)} video · ${p.pages} slide pages · ${p.units.length} parts</span></div>
        <p class="study-summary">${esc(p.summary)}</p>
        ${p.whyHard ? `<p class="small"><b>What makes it hard:</b> ${esc(p.whyHard)}</p>` : ""}
        <div class="study-cols">
          ${p.background.length ? `<div><h3>Review first</h3><ul>${p.background.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
          <div><h3>After this lecture you can</h3><ul>${p.goals.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        </div>
        ${p.caveats?.length ? `<div class="caveats"><h3>Studying from the transcript and slides</h3><ul>${p.caveats.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
        <ol class="units">${units}</ol>
        <details class="prompt-box" ${store.get("promptOpen", false) ? "open" : ""}>
          <summary data-action="prompt-open">${icon("chat")}Study this lecture with an AI chat</summary>
          <p class="small">Paste this into ChatGPT, Claude or another assistant, and attach the slides PDF and the video's transcript (on YouTube, under the description: <i>Show transcript</i>). It teaches one idea at a time and follows the plan above.</p>
          <div class="prompt-opts">
            <label>Explain in <select data-study="lang">${STUDY_LANGS.map((x) => `<option ${x === lang ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
            <label class="grow">About you <input data-study="about" type="text" value="${esc(store.get("studyAbout", ""))}" placeholder="e.g. I know Python and basic probability; attention is new to me"></label>
          </div>
          <textarea class="prompt-text" readonly rows="14" aria-label="Study prompt">${esc(studyPrompt(course, lid, study))}</textarea>
          <div class="row"><button class="btn primary" data-action="copy-prompt">${icon("check")}Copy prompt</button><span class="muted small copy-note" aria-live="polite"></span></div>
        </details>
        <p class="muted small">Written by Claude from this lecture's YouTube transcript and slides. Times and pages point into the originals; check them when something looks off.</p>
      </section>`;
  }

  function viewStudy(course, reviews, study) {
    if (!study) return courseFrame(course, reviews, "study", "Study guide", `<p class="empty">No study guide for this course yet.</p>`);
    const o = study.overview, P = study.lectures;
    const L = (lid) => course.lectures[lid];
    const ref = (lid) => `<a href="#/c/${course.id}/lecture/${lid}" title="${esc(L(lid).title)}">${esc(lectureLabel(course, L(lid)))}</a>`;
    const assignUrl = Object.fromEntries((course.assignments || []).map((a) => [a.title, a.url]));
    const phases = o.phases.map((ph) => `
      <div class="module phase"><div class="module-head static"><h3>${esc(ph.title)}</h3><span class="muted small">${plural(ph.lectures.length, "lecture")}</span></div>
        <p class="phase-sum">${esc(ph.summary)}</p>
        ${ph.lectures.map((lid) => { const l = L(lid), p = P[lid]; return `
        <div class="item-row">${icon(hasVideo(l) ? "video" : "page", "ico" + (hasVideo(l) ? " video" : ""))}<div class="main">
          <a class="title" href="#/c/${course.id}/lecture/${lid}${p ? "#study-plan" : ""}">${esc(lectureLabel(course, l))}: ${esc(l.title)}</a>
          <div class="meta">${p ? `${dots(p.difficulty)}<span>${hms(p.duration)}</span><span>${plural(p.units.length, "part")}</span>${p.units.some((u) => u.depth === "skim") ? `<span>${p.units.filter((u) => u.depth === "core").length} core</span>` : ""}` : `<span>No plan yet${hasVideo(l) && l.slides ? "" : !hasVideo(l) ? ": no video" : ": no slides"}</span>`}</div>
          ${p ? `<div class="small clamp2" title="${esc(p.summary)}">${esc(p.summary)}</div>` : ""}
        </div></div>`; }).join("")}
      </div>`).join("");
    const inner = `
      <h1>Study guide</h1>
      <p class="home-summary">${esc(o.summary)}</p>
      <div class="notice"><b>How to study it.</b> ${esc(o.approach)}</div>
      <h2 style="margin-top:28px">Before you start</h2>
      <div class="table-wrap"><table class="list"><thead><tr><th>Background</th><th>Why it matters</th><th>Used in</th></tr></thead><tbody>
        ${o.background.map((b) => `<tr><td><b>${esc(b.topic)}</b></td><td>${esc(b.why)}</td><td>${(b.lectures || []).map(ref).join(", ")}</td></tr>`).join("")}
      </tbody></table></div>
      <h2 style="margin-top:28px">Course map</h2>
      ${phases}
      ${o.assignments?.length ? `<h2 style="margin-top:28px">Assignments and the lectures they use</h2>
      <div class="table-wrap"><table class="list"><thead><tr><th>Assignment</th><th>What it needs</th><th>Lectures</th></tr></thead><tbody>
        ${o.assignments.map((a) => `<tr><td>${assignUrl[a.title] ? `<a href="${esc(assignUrl[a.title])}" target="_blank" rel="noopener">${esc(a.title)}</a>` : esc(a.title)}</td><td>${esc(a.note)}</td><td>${a.lectures.map(ref).join(", ")}</td></tr>`).join("")}
      </tbody></table></div>` : ""}
      <p class="muted small" style="margin-top:24px">Written by Claude from each lecture's YouTube transcript and slides (updated ${fmtDate(study.updated)}). Each lecture page has the full plan, with links to the video times and slide pages, and a prompt for studying it with an AI chat.</p>`;
    const planned = Object.keys(P).length;
    const right = `<div class="side-box"><h3>This guide</h3>
      <div class="feed-item"><div>${plural(planned, "lecture plan")} of ${course.stats.lectures} lectures</div></div>
      <div class="feed-item"><div>${hms(Object.values(P).reduce((s, p) => s + p.duration, 0))} of video mapped to ${Object.values(P).reduce((s, p) => s + p.pages, 0)} slide pages</div></div></div>`;
    return courseFrame(course, reviews, "study", "Study guide", inner, right);
  }

  function viewLecture(course, reviews, lid, study) {
    const l = course.lectures[lid];
    if (!l) return courseFrame(course, reviews, "modules", "Not found", `<p class="empty">This lecture does not exist.</p>`);
    const order = lectureOrder(course);
    const i = order.indexOf(lid);
    const prev = order[i - 1], next = order[i + 1];
    const on = isDone(course.id, lid);
    // Show the mid-video frame first; load the YouTube player only on click.
    const poster = l.panopto
      ? `<img src="${esc(panoptoThumb(l.panopto))}" onerror="this.remove()" alt="">`
      : l.youtube
      ? `<img src="${thumb(l.youtube)}" onerror="${thumbFallback(l.youtube)}" alt="">`
      : `<span class="poster" style="background:${course.color}">${esc(l.title)}<small>Plays item ${l.playlist?.index} of the course playlist</small></span>`;
    const older = l.videoTerm ? `<div class="notice small">Video from <b>${esc(l.videoTerm)}</b>, the newest offering with a public recording. Slides and notes are from ${esc(course.term)}.</div>` : "";
    const offsite = l.youtube && l.embed === false; // uploader turned off playback on other sites
    const video = offsite
      ? `${older}<div class="video-wrap"><a class="lite" href="https://www.youtube.com/watch?v=${encodeURIComponent(l.youtube)}" target="_blank" rel="noopener" aria-label="Watch on YouTube: ${esc(l.title)}">
          ${poster}<span class="play">${icon("external")}</span><span class="yt-note">Opens on YouTube: the uploader turned off playback on other sites</span></a></div>`
      : hasVideo(l)
      ? `${older}<div class="video-wrap"><button class="lite" data-action="play" data-src="${esc(embedSrc(l))}" data-title="${esc(l.title)}" aria-label="Play video: ${esc(l.title)}">
          ${poster}<span class="play">${icon("video")}</span></button></div>`
      : `<div class="no-video">No public video for this lecture. The notes and readings are below.${course.video?.playlist ? ` <a href="https://www.youtube.com/playlist?list=${encodeURIComponent(course.video.playlist)}" target="_blank" rel="noopener">Open the course playlist</a>.` : ""}</div>`;
    const res = [
      l.slides && `<a class="btn" href="${esc(l.slides)}" target="_blank" rel="noopener">${icon("file")}Slides (PDF)</a>`,
      l.notes && `<a class="btn" href="${esc(l.notes)}" target="_blank" rel="noopener">${icon("page")}${course.id === "mit-missing" ? "Lecture notes page" : "Lecture notes"}</a>`,
      l.youtube && `<a class="btn" href="https://www.youtube.com/watch?v=${encodeURIComponent(l.youtube)}" target="_blank" rel="noopener">${icon("external")}Open on YouTube</a>`,
      !l.youtube && l.playlist && `<a class="btn" href="https://www.youtube.com/playlist?list=${encodeURIComponent(l.playlist.list)}" target="_blank" rel="noopener">${icon("external")}Open playlist on YouTube</a>`,
      l.panopto && `<a class="btn" href="${esc(panoptoViewer(l.panopto))}" target="_blank" rel="noopener">${icon("external")}Open on Panopto</a>`,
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
        offsite ? `<a class="chip" href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}" target="_blank" rel="noopener">Part ${i + 1} ↗</a>`
        : `<button class="chip ${i === 0 ? "on" : ""}" data-action="part" data-src="${esc(embedId(id))}" data-title="${esc(l.title)}, part ${i + 1}">Part ${i + 1}</button>`).join("")}</div>` : ""}
      ${l.panopto?.parts?.length ? `<div class="filters part-bar" role="group" aria-label="Video parts">${[l.panopto.id, ...l.panopto.parts].map((id, i) =>
        `<button class="chip ${i === 0 ? "on" : ""}" data-action="part" data-src="${esc(panoptoEmbed(l.panopto, id))}" data-title="${esc(l.title)}, part ${i + 1}">Part ${i + 1}</button>`).join("")}</div>` : ""}
      <div class="resources">${res}</div>
      ${l.description ? `<p class="desc">${esc(l.description)}</p>` : ""}
      ${studyPlanSection(course, lid, study)}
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
    const rows = course.assignments.map((a) => {
      const st = hwState(course.id, a);
      return `<tr><td>${icon("assignment").replace("<svg", '<svg width="16" height="16" style="vertical-align:-3px;margin-right:6px;color:#0b6fb8"')}<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title)}</a></td><td>${fmtDate(a.assigned) || "—"}</td><td>${fmtDate(a.due) || "—"}</td>
        <td><select class="hw-select s-${st}" data-action="hw" data-course="${course.id}" data-key="${esc(hwKey(a))}" aria-label="Status of ${esc(a.title)}">${HW_STATES.map(([v, t]) => `<option value="${v}" ${st === v ? "selected" : ""}>${t}</option>`).join("")}</select></td></tr>`;
    }).join("");
    const p = progressOf(course);
    const inner = `<h1>Assignments</h1>
      ${rows ? `<p class="muted small">${p.hwDone} of ${p.hw} done${p.hwDoing.length ? ` · ${p.hwDoing.length} in progress` : ""}</p>
      <div class="table-wrap"><table class="list"><thead><tr><th>Assignment</th><th>Assigned</th><th>Due</th><th>My status</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small" style="margin-top:12px">${course.assignments.some((a) => a.unofficial)
        ? "The course doesn't post its assignments publicly, so these link to students' GitHub copies of the original handouts, not to their solutions."
        : "Assignments open on the course's own site."} Due dates are from the original term.</p>`
      : `<p class="empty">This course has no graded assignments listed on its site.</p>`}`;
    return courseFrame(course, reviews, "assignments", "Assignments", inner);
  }
  function lectureFiles(l) {
    const name = (u) => { try { return decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).pop() || new URL(u).host); } catch { return u; } };
    const files = [];
    if (l.slides) files.push({ kind: "Slides", icon: "file", url: l.slides, name: name(l.slides) });
    if (l.notes) files.push({ kind: "Notes", icon: "page", url: l.notes, name: name(l.notes) });
    for (const r of l.readings || []) if (r.url) files.push({ kind: "Reading", icon: "courses", url: r.url, name: r.title || name(r.url) });
    for (const x of l.links || []) files.push({ kind: x.kind === "code" ? "Code" : "Link", icon: x.kind === "code" ? "code" : "external", url: x.url, name: x.title || name(x.url) });
    return files;
  }
  function viewFiles(course, reviews) {
    const collapsed = store.get("filesOpen", {});
    const folders = [];
    for (const id of lectureOrder(course)) {
      const l = course.lectures[id];
      const files = lectureFiles(l);
      if (files.length) folders.push({ key: `${course.id}:${id}`, title: `${lectureLabel(course, l)}: ${l.title}`, lecture: id, files });
    }
    if (course.assignments?.length) {
      folders.push({ key: `${course.id}:assignments`, title: "Assignments", files: course.assignments.map((a) => ({ kind: "Assignment", icon: "assignment", url: a.url, name: a.title })) });
    }
    const total = folders.reduce((n, f) => n + f.files.length, 0);
    const folderHtml = folders.map((f) => {
      const open = collapsed[f.key];
      return `<div class="module folder ${open ? "" : "collapsed"}" data-key="${esc(f.key)}">
        <div class="module-head" data-action="toggle-folder" role="button" tabindex="0" aria-expanded="${Boolean(open)}">${icon("caret", "caret")}${icon("folder", "folder-ico")}<h3>${esc(f.title)}</h3><span class="done-count">${plural(f.files.length, "file")}</span></div>
        <div class="items">${f.files.map((x) => `<div class="item-row">${icon(x.icon, "ico")}<div class="main"><a class="title" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a><div class="meta"><span>${x.kind}</span></div></div></div>`).join("")}
          ${f.lecture ? `<div class="item-row"><span class="ico"></span><div class="main"><a class="small" href="#/c/${course.id}/lecture/${f.lecture}">Open this lecture's page</a></div></div>` : ""}</div></div>`;
    }).join("");
    const inner = `<h1>Files</h1>
      ${folders.length ? `<div class="toolbar"><span class="muted small" style="margin-right:auto;align-self:center">${plural(total, "file")} in ${plural(folders.length, "folder")}. Files stay on the course's own server; these are links.</span>
        <button class="btn" data-action="folders-open">Expand all</button><button class="btn" data-action="folders-close">Collapse all</button></div>${folderHtml}`
        : `<p class="empty">No downloadable files listed.</p>`}`;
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
  // Stances follow HackerTube's scheme (strong_rec, rec, reference, joke, critical) plus mixed and other.
  const STANCE = { strong_rec: ["Strong rec ★", "recommend"], rec: ["Recommends", "recommend"], mixed: ["Mixed", "mixed"], critical: ["Critical", "warn"], joke: ["Joke", "joke"] };
  const REVIEW_STANCES = ["strong_rec", "rec", "mixed", "critical"];
  const reviewList = (reviews) => (reviews?.reviews || []).filter((r) => REVIEW_STANCES.includes(r.stance));
  function reviewEntry(r) {
    const [label, cls] = STANCE[r.stance] || [r.stance, ""];
    return `<div class="entry">
      <div class="entry-head">${avatar(r.author)}<div><a class="who" href="https://news.ycombinator.com/user?id=${encodeURIComponent(r.author)}" target="_blank" rel="noopener">${esc(r.author)}</a>
        <div class="muted small">${fmtDate(r.date)}${r.story ? ` · in “${esc(clip(r.story, 70))}”` : ""}</div></div>
        <span style="flex:1"></span><span class="badge ${cls}">${label}</span></div>
      ${r.why ? `<div class="why">${esc(r.why)}</div>` : ""}
      ${r.quote ? `<blockquote>${esc(r.quote)}</blockquote>` : ""}
      ${(r.liked?.length || r.caveats?.length) ? `<div class="tags">${(r.liked || []).map((t) => `<span class="tag">+ ${esc(t)}</span>`).join("")}${(r.caveats || []).map((t) => `<span class="tag bad">− ${esc(t)}</span>`).join("")}</div>` : ""}
      <details><summary>Full comment</summary><p>${esc(r.text)}</p></details>
      <div class="foot">${r.background ? `<span>${esc(r.background)}</span>` : ""}${r.hours ? `<span>${r.hours} hours</span>` : ""}<a href="${esc(r.url)}" target="_blank" rel="noopener">View on Hacker News ↗</a></div>
    </div>`;
  }
  function viewDiscussions(course, reviews) {
    if (!reviews || !reviews.counts.mentions) return courseFrame(course, reviews, "discussions", "Discussions", `<h1>Discussions</h1><p class="empty">No Hacker News comment names this course yet.</p>`);
    const c = reviews.counts;
    const pool = (reviews.reviews || []).filter((r) => r.stance in STANCE);
    const groups = { all: REVIEW_STANCES, recommend: ["strong_rec", "rec"], mixed: ["mixed"], critical: ["critical"], joke: ["joke"] };
    const current = ui.reviewFilter in groups ? ui.reviewFilter : "all";
    const n = (key) => pool.filter((r) => groups[key].includes(r.stance)).length;
    const list = pool.filter((r) => groups[current].includes(r.stance));
    list.sort(ui.reviewSort === "oldest" ? (a, b) => a.date.localeCompare(b.date)
      : ui.reviewSort === "strongest" ? (a, b) => ((b.stance === "strong_rec") - (a.stance === "strong_rec")) || b.date.localeCompare(a.date)
      : (a, b) => b.date.localeCompare(a.date));
    const chip = (key, label) => `<button class="chip ${current === key ? "on" : ""}" data-action="review-filter" data-v="${key}">${label}</button>`;
    const sortChip = (key, label) => `<button class="chip ${ui.reviewSort === key ? "on" : ""}" data-action="review-sort" data-v="${key}">${label}</button>`;
    const inner = `<h1>Discussions</h1>
      <p>${plural(c.mentions, "Hacker News comment")} from ${plural(c.mentionPeople, "person")} name this course, across ${plural(c.mentionMonths, "month")}.
        Of the ${c.people} reviewers (each counted once): <b style="color:var(--ok)">${c.strong_rec + c.rec} recommend</b> · <b style="color:var(--mixed)">${c.mixed} mixed</b> · <b style="color:var(--warn)">${c.critical} critical</b>.</p>
      <div class="filters">${chip("all", `All reviews (${n("all")})`)}${chip("recommend", `Recommend (${n("recommend")})`)}${chip("mixed", `Mixed (${n("mixed")})`)}${chip("critical", `Critical (${n("critical")})`)}${n("joke") ? chip("joke", `Jokes (${n("joke")})`) : ""}
        <span style="width:16px"></span>${sortChip("newest", "Newest")}${sortChip("oldest", "Oldest")}${sortChip("strongest", "Most enthusiastic")}</div>
      ${list.map(reviewEntry).join("") || `<p class="empty">No comments with this label.</p>`}
      <p class="muted small">Comments come from the full Hacker News archive. One comment per person, up to 60 spread over time, was labeled by an LLM (Claude Sonnet); labels can be wrong. Every review links to the original comment. Built ${fmtDate(reviews.generated)}.</p>`;
    return courseFrame(course, reviews, "discussions", "Discussions", inner);
  }

  // ---------------------------------------------------------------- grades
  function bars(items, bad, max) {
    if (!items.length) return `<p class="muted small">Nothing mentioned yet.</p>`;
    return items.map((t) => `<div class="bar-row"><span>${esc(t.phrase)}</span><div class="bar ${bad ? "bad" : ""}"><span style="width:${Math.max(6, (t.count / max) * 100)}%"></span></div><span class="muted">${t.count}</span></div>`).join("");
  }
  function viewGrades(course, reviews) {
    if (!reviews || !reviews.counts.people) return courseFrame(course, reviews, "grades", "Grades", `<h1>Grades</h1><p class="empty">No Hacker News reviews yet.</p>`);
    const c = reviews.counts;
    const row = (name, score, out, note) => `<tr><td>${name}<div class="muted small">${note}</div></td><td class="num"><b>${score}</b></td><td class="num muted">${out}</td></tr>`;
    const max = Math.max(1, ...reviews.liked.map((x) => x.count), ...reviews.caveats.map((x) => x.count));
    const years = Object.entries(reviews.byYear || {});
    const maxY = Math.max(1, ...years.map(([, n]) => n));
    const letterBox = reviews.grade
      ? `<div class="grade-letter" style="background:${gradeColor(reviews.grade)}">${esc(reviews.grade)}</div>`
      : `<div class="grade-letter" style="background:#8a949c;font-size:16px">n/a</div>`;
    const gradeNote = reviews.grade
      ? "Recommend counts 1, mixed ½, critical 0, plus two neutral “prior” votes so small samples don't get an automatic A+."
      : "A letter grade needs 3+ reviewers in 3+ different months.";
    const inner = `<h1>Grades</h1>
      <p class="muted">How Hacker News grades this course, from ${plural(c.people, "reviewer")} across ${plural(c.reviewMonths, "month")}. Each person counts once.</p>
      <div class="grade-total">${letterBox}<div><div style="font-size:22px">${Math.round(reviews.score * 100)}%</div><div class="muted small">${gradeNote}</div></div></div>
      <div class="table-wrap" style="max-width:760px"><table class="list"><thead><tr><th>Item</th><th class="num">Score</th><th class="num">Out of</th></tr></thead><tbody>
        ${row("Recommended", c.strong_rec + c.rec, c.people, "Points people to the course")}
        ${row("Strong recommendation ★", c.strong_rec, c.people, "“Best course I've taken”")}
        ${row("Mixed", c.mixed, c.people, "Clear pros and cons")}
        ${row("Critical", c.critical, c.people, "Criticizes it or advises against it")}
        ${row("HN score", reviews.hnScore, "", `HackerTube's score: ${plural(reviews.recMonths, "month")} with a recommendation + ½ × ${plural(reviews.strongMonths, "month")} with a strong one`)}
        ${row("Reported hours", reviews.hours.length ? `${reviews.hoursMedian} h` : "—", reviews.hours.length ? `median of ${reviews.hours.length}` : "", "Total time spent, when someone said")}
      </tbody></table></div>
      <div class="two-col" style="margin-top:28px">
        <div><h3>Loved for</h3>${bars(reviews.liked, false, max)}</div>
        <div><h3>Watch out for</h3>${bars(reviews.caveats, true, max)}</div>
      </div>
      ${years.length ? `<h3 style="margin-top:28px">Mentions by year</h3><div style="max-width:760px">${years.map(([y, n]) => `<div class="bar-row"><span>${y}</span><div class="bar"><span style="width:${(n / maxY) * 100}%;background:var(--link)"></span></div><span class="muted">${n}</span></div>`).join("")}</div>` : ""}`;
    return courseFrame(course, reviews, "grades", "Grades", inner);
  }

  // ---------------------------------------------------------------- global pages
  async function viewCourses() {
    const catalog = (await loadCatalog()) || [];
    const topics = [...new Set(catalog.map((c) => c.topic))].sort();
    const schools = [...new Set(catalog.map((c) => c.schoolShort))].sort();
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;
    const rows = catalog.map((c, i) => `<tr data-i="${i}" data-text="${esc([c.code, c.name, c.school, c.schoolShort, c.topic, c.formerly].join(" ").toLowerCase())}"
        data-topic="${esc(c.topic)}" data-school="${esc(c.schoolShort)}" data-people="${c.hn?.hnScore || 0}" data-score="${c.hn?.score ?? -1}" data-name="${esc((c.schoolShort + " " + c.code).toLowerCase())}">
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
        <select id="course-sort" aria-label="Sort">${opt("new", "Newest first", ui.sort || "new")}${opt("people", "Most recommended on HN", ui.sort)}${opt("grade", "Best HN grade", ui.sort)}${opt("az", "A to Z", ui.sort)}</select>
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
    catalog.forEach((c) => (c.topics || [c.topic]).forEach((t) => (groups[t] ??= []).push(c))); // a course can sit under 1-3 topics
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
        <li><b>Reviews</b>: Hacker News comments that name the course, from the full open-index/hacker-news archive (the method of Karpathy's HackerTube). An LLM labels one comment per person, up to 60 per course, as strong recommendation, recommendation, mixed, critical, joke or plain reference, with a one-line reason and a verbatim quote.</li>
      </ul>
      <h3 style="margin-top:20px">What this site does not do</h3>
      <ul>
        <li>It does not copy slides or files. Every file link goes to the course's own server.</li>
        <li>It has no accounts. Your progress (started courses, lecture checkmarks, assignment status) stays in your browser. Use Export progress on the dashboard to back it up.</li>
      </ul>
      <div class="notice">HackerCanvas is a personal project. It is not affiliated with Instructure, Canvas, Y Combinator, Hacker News or any university.</div></div>`;
  }

  // ---------------------------------------------------------------- semantic search (HackerTube-style)
  // Courses and lectures are embedded offline with BAAI/bge-small-en-v1.5 (pipeline/build_embeddings.py).
  // The query is embedded in the browser with the same model via transformers.js, then ranked by dot product.
  const TRANSFORMERS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2";
  let searchData = null, searchModel = null;
  async function loadSearchData() {
    if (!searchData) {
      const [meta, buf] = await Promise.all([json("data/search/items.json"), fetch("data/search/vectors.bin").then((r) => r.arrayBuffer())]);
      searchData = { ...meta, vecs: new Int8Array(buf) };
    }
    return searchData;
  }
  async function loadSearchModel() {
    if (!searchModel) {
      const { pipeline } = await import(TRANSFORMERS);
      searchModel = await pipeline("feature-extraction", "Xenova/bge-small-en-v1.5", { dtype: "q8" });
    }
    return searchModel;
  }
  function searchResults(hits) {
    if (!hits.length) return `<p class="empty">No matches.</p>`;
    return hits.map(({ it, s }) => it.t === "c"
      ? `<div class="item-row">${icon("courses", "ico")}<div class="main"><a class="title" href="#/c/${it.c}">${esc(it.n)}</a><div class="meta"><span>Course</span>${s != null ? `<span>match ${s.toFixed(2)}</span>` : ""}</div></div></div>`
      : `<div class="item-row">${icon(it.v ? "video" : "page", "ico " + (it.v ? "video" : ""))}<div class="main"><a class="title" href="#/c/${it.c}/lecture/${it.l}">${esc(it.n)}</a><div class="meta"><span>${esc(it.k)}</span>${it.v ? "<span>Video</span>" : ""}${s != null ? `<span>match ${s.toFixed(2)}</span>` : ""}</div></div></div>`).join("");
  }
  async function runSearch() {
    const q = (document.getElementById("search-q")?.value || "").trim();
    ui.searchQ = q;
    const status = document.getElementById("search-status"), out = document.getElementById("search-results");
    if (!q || !out) return;
    const data = await loadSearchData();
    try {
      status.textContent = searchModel ? "Searching…" : "Loading the search model (about 30 MB, first time only)…";
      const model = await loadSearchModel();
      const qv = (await model(q, { pooling: "cls", normalize: true })).data;
      const { vecs, dim, items } = data;
      const scored = items.map((it, i) => {
        let s = 0;
        for (let j = 0, o = i * dim; j < dim; j++) s += qv[j] * vecs[o + j];
        return { it, s: s / 127 };
      }).sort((a, b) => b.s - a.s).slice(0, 30);
      status.textContent = `Top ${scored.length} by meaning (bge-small embeddings)`;
      out.innerHTML = searchResults(scored);
    } catch (err) {
      console.error(err);
      const words = q.toLowerCase().split(/\s+/);
      const hits = data.items.filter((it) => words.every((w) => `${it.n} ${it.k || ""}`.toLowerCase().includes(w))).slice(0, 30).map((it) => ({ it, s: null }));
      status.textContent = "The search model could not load, so these are plain keyword matches.";
      out.innerHTML = searchResults(hits);
    }
  }
  function viewSearch() {
    setTimeout(() => { if (ui.searchQ) runSearch(); document.getElementById("search-q")?.focus(); });
    return header([["Search"]]) + `<div class="dash-main" style="max-width:980px"><h1>Search</h1>
      <p class="muted">Search every course and lecture by meaning, for example “how databases recover after a crash” or “intro to transformers”.</p>
      <div class="filters"><input id="search-q" class="search" type="search" placeholder="What do you want to learn?" value="${esc(ui.searchQ || "")}" aria-label="Search courses and lectures">
        <button class="btn primary" data-action="search">Search</button></div>
      <p id="search-status" class="muted small"></p>
      <div class="module"><div class="items" id="search-results"></div></div></div>`;
  }

  // ---------------------------------------------------------------- course map (lanes)
  // One lane per field; columns are prerequisite steps (the longest chain of stated prerequisites
  // before a course, so every arrow points right). Only arrows inside a lane are drawn; links to
  // other fields show as dots on the card and are drawn when a course is hovered or selected.
  // "Any one of" alternatives meet at an "or" pill. Plain DOM + SVG, no library.
  const MAP_COLOR = { "Foundations": "#3a78b8", "Systems": "#23917f", "Machine Learning": "#7357b8", "LLMs & Agents": "#c7792a" };
  function viewMap(pin) {
    setTimeout(() => drawMap(pin));
    const line = (cls, style, label) => `<span><i class="ln ${cls}"${style ? ` style="${style}"` : ""}></i>${label}</span>`;
    return header([["Course map"]]) + `<div class="dash-main map-page">
      <h1>Course map</h1>
      <p class="muted map-intro">One lane per field. Left to right is prerequisite order: a Step 1 course needs nothing else on the map, a Step 2 course needs a Step 1 course, and so on. Arrows are drawn inside a lane only; a dot on a card means it connects to another field. Hover or click a course to draw its whole chain. Every prerequisite comes from the course's own pages.</p>
      <div class="filters map-tools"><input id="map-q" class="search" type="search" placeholder="Find a course on the map (Enter selects it)" aria-label="Find a course on the map"></div>
      <div class="map-legend">
        ${Object.entries(MAP_COLOR).map(([g, c]) => `<span><i class="sw" style="background:${c}"></i>${esc(g)}</span>`).join("")}
        ${line("", "", "required")}${line("dash", "", "recommended")}<span><i class="or">or</i>any one of</span>
        ${line("", "border-color:var(--brand)", "comes before")}${line("", "border-color:var(--map-next)", "comes after")}${line("dot", "border-color:var(--map-rel)", "recommended together on HN")}
      </div>
      <div class="map-wrap"><div class="map-stage" id="map"><p class="loading">Drawing the map…</p></div><aside class="map-panel empty" id="map-panel" aria-live="polite"></aside></div>
    </div>`;
  }
  async function drawMap(pinId) {
    const stage = document.getElementById("map"), panel = document.getElementById("map-panel");
    if (!stage) return;
    const graph = await json("data/graph.json");
    if (!stage.isConnected) return;
    if (!graph) { stage.innerHTML = `<p class="loading">No map data yet: run pipeline/build_graph.py.</p>`; return; }
    const nodes = graph.nodes, alts = graph.anyOf || {};
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const P = graph.edges.filter((e) => e.type === "prereq" && byId.has(e.source) && byId.has(e.target));
    const R = graph.edges.filter((e) => e.type === "related" && byId.has(e.source) && byId.has(e.target));
    const pre = new Map(nodes.map((n) => [n.id, []])), nxt = new Map(nodes.map((n) => [n.id, []])), rel = new Map(nodes.map((n) => [n.id, []]));
    for (const e of P) { pre.get(e.target).push(e); nxt.get(e.source).push(e); }
    for (const e of R) { rel.get(e.source).push(e.target); rel.get(e.target).push(e.source); }
    const step = new Map();
    const stepOf = (id, seen = new Set()) => {
      if (step.has(id)) return step.get(id);
      if (seen.has(id)) return 0; // a cycle in the data: stop here
      seen.add(id);
      const v = pre.get(id).reduce((m, e) => Math.max(m, 1 + stepOf(e.source, seen)), 0);
      seen.delete(id); step.set(id, v);
      return v;
    };
    nodes.forEach((n) => stepOf(n.id));
    const steps = Math.max(...step.values()) + 1;
    const alone = (n) => !pre.get(n.id).length && !nxt.get(n.id).length;
    const hasCode = (n) => n.code && n.code !== "TBD";
    const code = (n) => (hasCode(n) ? n.code : n.name);
    const full = (n) => (hasCode(n) ? `${n.school} ${n.code}` : `${n.school} · ${n.name}`);
    const CW = 122, CH = 40, GX = 30, GY = 9, COL = CW + GX, gridW = steps * COL - GX;

    let html = `<div class="lanes" style="--cw:${CW}px;--ch:${CH}px;--col:${COL}px;--gridw:${gridW}px"><svg class="lane-edges" aria-hidden="true"></svg>
      <div class="lane-steps">${Array.from({ length: steps }, (_, i) => `<span>Step ${i + 1}</span>`).join("")}</div>`;
    for (const g of graph.constellations) {
      const ns = nodes.filter((n) => n.group === g), color = MAP_COLOR[g] || "#8a949c";
      const chain = ns.filter((n) => !alone(n)), solo = ns.filter(alone).sort((a, b) => (b.hnScore || 0) - (a.hnScore || 0));
      const cols = Array.from({ length: steps }, (_, d) => chain.filter((n) => step.get(n.id) === d)
        .sort((a, b) => (b.hnScore || 0) - (a.hnScore || 0) || a.id.localeCompare(b.id)));
      const rows = Math.max(1, ...cols.map((c) => c.length));
      // order each column by the average row of its neighbours in this lane (barycenter sweeps) to cut crossings
      const slot = new Map();
      const assign = () => cols.forEach((c) => c.forEach((n, i) => slot.set(n.id, (rows - c.length) / 2 + i)));
      const sweep = (d, up) => {
        const key = new Map(cols[d].map((n) => {
          const ids = (up ? pre.get(n.id).map((e) => e.source) : nxt.get(n.id).map((e) => e.target)).filter((x) => slot.has(x));
          return [n.id, ids.length ? ids.reduce((s, x) => s + slot.get(x), 0) / ids.length : slot.get(n.id)];
        }));
        cols[d].sort((a, b) => key.get(a.id) - key.get(b.id));
        assign();
      };
      assign();
      for (let it = 0; it < 10; it++) { for (let d = 1; d < steps; d++) sweep(d, true); for (let d = steps - 2; d >= 0; d--) sweep(d, false); }
      const dots = (ids, side) => {
        const gs = [...new Set(ids.map((id) => byId.get(id).group))].filter((x) => x !== g);
        return gs.length ? `<span class="xdots ${side}">${gs.map((x) => `<i style="--c:${MAP_COLOR[x]}" title="${side === "l" ? "Needs a course from" : "Leads into"} ${esc(x)}"></i>`).join("")}</span>` : "";
      };
      const card = (n, d) => `<button type="button" class="lane-card" data-id="${n.id}" style="--g:${color};left:${d * COL}px;top:${slot.get(n.id) * (CH + GY)}px">${dots(pre.get(n.id).map((e) => e.source), "l")}${dots(nxt.get(n.id).map((e) => e.target), "r")}
          <span class="c1"><span class="code">${esc(code(n))}</span>${n.grade ? `<span class="grade" title="Hacker News grade">${esc(n.grade)}</span>` : ""}</span>
          <span class="c2">${esc(n.school)}${hasCode(n) ? ` · ${esc(n.name)}` : ""}</span></button>`;
      const chip = (n) => `<button type="button" class="lane-chip" data-id="${n.id}" style="--g:${color}"><i></i><b>${esc(clip(code(n), 22))}</b><span>${esc(n.school)}</span></button>`;
      html += `<section class="lane" style="--g:${color}"><div class="lane-head"><b>${esc(g)}</b><small>${plural(ns.length, "course")}</small></div>
        <div class="lane-grid" style="height:${rows * (CH + GY) - GY}px">${cols.map((c, d) => c.map((n) => card(n, d)).join("")).join("")}</div>
        ${solo.length ? `<div class="lane-solo"><span class="lbl">No prerequisite links on the map</span>${solo.map(chip).join("")}</div>` : ""}</section>`;
    }
    stage.innerHTML = html + `</div>`;

    const root = stage.querySelector(".lanes"), svg = root.querySelector(".lane-edges");
    const cards = new Map([...root.querySelectorAll("[data-id]")].map((el) => [el.dataset.id, el]));
    const closure = (id, up) => {
      const out = new Set(), todo = [id];
      while (todo.length) for (const e of up ? pre.get(todo.pop()) : nxt.get(todo.pop())) { const y = up ? e.source : e.target; if (!out.has(y)) { out.add(y); todo.push(y); } }
      return out;
    };
    let pinned = byId.has(pinId) ? pinId : null, hover = null, query = "", f = null;
    const roleOf = (id) => (!f ? null : id === f.id ? "focus" : f.anc.has(id) ? "anc" : f.desc.has(id) ? "desc" : f.rel.has(id) ? "rel" : "dim");
    const edgeRole = (e) => {
      if (!f) return null;
      if ((e.target === f.id || f.anc.has(e.target)) && f.anc.has(e.source)) return "anc";
      if ((e.source === f.id || f.desc.has(e.source)) && f.desc.has(e.target)) return "desc";
      return null;
    };
    const curve = (x1, y1, x2, y2) => { const dx = Math.max(24, (x2 - x1) / 2); return `M${x1},${y1}C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`; };
    const edgeCls = (e, role) => `e${e.kind === "recommended" ? " rec" : ""}${role ? " " + role : f ? " dim" : ""}`;
    function drawEdges() {
      if (!root.isConnected) return;
      const cr = root.getBoundingClientRect();
      if (!cr.width) return;
      svg.setAttribute("width", root.scrollWidth); svg.setAttribute("height", root.scrollHeight);
      const box = (id) => { const r = cards.get(id).getBoundingClientRect(); return { l: r.left - cr.left, r: r.right - cr.left, t: r.top - cr.top, b: r.bottom - cr.top, x: r.left - cr.left + r.width / 2, y: r.top - cr.top + r.height / 2 }; };
      const shown = P.filter((e) => edgeRole(e) || byId.get(e.source).group === byId.get(e.target).group);
      const joins = new Map(), perCard = new Map(); // anyOf group -> its visible edges; target -> its groups
      for (const e of shown) if (e.anyOf) { if (!joins.has(e.anyOf)) joins.set(e.anyOf, []); joins.get(e.anyOf).push(e); }
      for (const [k, es] of joins) {
        if (es.length < 2) { joins.delete(k); continue; }
        if (!perCard.has(es[0].target)) perCard.set(es[0].target, []);
        perCard.get(es[0].target).push(k);
      }
      const pill = (k) => { const t = joins.get(k)[0].target, b = box(t), ks = perCard.get(t); return { b, x: b.l - 16, y: b.y + (ks.indexOf(k) - (ks.length - 1) / 2) * 15 }; };
      const parts = [];
      for (const e of shown) {
        const a = box(e.source), role = edgeRole(e), j = joins.has(e.anyOf);
        const end = j ? pill(e.anyOf) : { x: box(e.target).l - 1, y: box(e.target).y };
        parts.push([!!role, `<path class="${edgeCls(e, role)}${j ? " to-or" : ""}" style="--ec:${MAP_COLOR[byId.get(e.source).group]}" d="${curve(a.r, a.y, end.x, end.y)}"/>`]);
      }
      for (const [k, es] of joins) {
        const { b, x, y } = pill(k), role = es.map(edgeRole).find(Boolean) || null, state = role ? " " + role : f ? " dim" : "";
        parts.push([!!role, `<path class="${edgeCls(es[0], role)}" d="M${x + 9},${y}C${x + 13},${y} ${b.l - 5},${b.y} ${b.l - 1},${b.y}"/><g class="or-pill${state}" transform="translate(${x},${y})"><rect x="-9" y="-6.5" width="18" height="13" rx="6.5"/><text y="3" text-anchor="middle">or</text></g>`]);
      }
      if (f) for (const id of f.rel) {
        let a = box(f.id), b = box(id);
        if (a.x > b.x) [a, b] = [b, a];
        let d;
        if (b.l > a.r + 8) d = curve(a.r, a.y, b.l, b.y);
        else { const [p, q] = a.y < b.y ? [a, b] : [b, a], dy = Math.max(20, (q.t - p.b) / 2); d = `M${p.x},${p.b}C${p.x},${p.b + dy} ${q.x},${q.t - dy} ${q.x},${q.t}`; }
        parts.push([true, `<path class="e relx" d="${d}"/>`]);
      }
      parts.sort((p, q) => p[0] - q[0]); // highlighted paths on top
      svg.innerHTML = `<defs>${["base", "anc", "desc"].map((k) => `<marker id="mk-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${k === "base" ? 7 : 8}" markerHeight="${k === "base" ? 7 : 8}" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,1.5L10,5L0,8.5z"/></marker>`).join("")}</defs>${parts.map((p) => p[1]).join("")}`;
    }
    const pick = (id) => { const m = byId.get(id); return `<button type="button" class="pick" data-pick="${id}"><i style="background:${MAP_COLOR[m.group]}"></i><b>${esc(code(m))}</b><span>${esc(m.school)}</span></button>`; };
    const quote = (e) => (e.quote ? `<div class="q"><em>${e.kind === "recommended" ? "recommended" : "required"}</em>“${esc(clip(e.quote, 120))}”${e.url ? ` <a href="${esc(e.url)}" target="_blank" rel="noopener">source ↗</a>` : ""}</div>` : "");
    function renderPanel() {
      panel.classList.toggle("empty", !f);
      if (!f) {
        panel.innerHTML = `<p class="muted"><b>Hover a course</b> to see what comes before and after it. Click to keep it selected; press Esc or click empty space to clear. Double-click opens the course.</p>
          <ul class="map-key"><li><i style="background:var(--brand)"></i>Plum: everything to take first</li><li><i style="background:var(--map-next)"></i>Green: courses that build on it</li><li><i class="ring"></i>Gold: the same HN users also recommend</li></ul>`;
        return;
      }
      const n = byId.get(f.id), needs = [], groupsSeen = new Set();
      for (const e of pre.get(n.id)) {
        if (!e.anyOf) { needs.push(`<li>${pick(e.source)}${quote(e)}</li>`); continue; }
        if (groupsSeen.has(e.anyOf)) continue;
        groupsSeen.add(e.anyOf);
        const inMap = pre.get(n.id).filter((x) => x.anyOf === e.anyOf), outside = (alts[e.anyOf] || []).filter((a) => !a.id).map((a) => a.code);
        needs.push(`<li><div class="alts"><span class="tag">one of</span>${inMap.map((x) => pick(x.source)).join("")}${outside.length ? `<span class="out">or ${esc(outside.join(", "))} (not on the map)</span>` : ""}</div>${quote(e)}</li>`);
      }
      const after = nxt.get(n.id), together = rel.get(n.id);
      panel.innerHTML = `<div class="mp-group" style="color:${MAP_COLOR[n.group]}">${esc(n.group)} · Step ${step.get(n.id) + 1}</div>
        <h2><a href="#/c/${n.id}">${esc(full(n))}</a></h2><div>${esc(n.name)}</div>
        <div class="muted small">${[n.grade ? `HN grade <b>${esc(n.grade)}</b>` : "not graded on HN", n.videos ? plural(n.videos, "video") : "no public video"].join(" · ")}</div>
        <a class="btn mp-open" href="#/c/${n.id}">Open course</a>
        <h3><i style="background:var(--brand)"></i>Prerequisites</h3>
        ${needs.length ? `<ul>${needs.join("")}</ul>` : `<p class="none">None on the map: its pages name no prerequisite, or only courses outside this catalog.</p>`}
        <h3><i style="background:var(--map-next)"></i>Leads to</h3>
        ${after.length ? `<ul class="flat">${after.map((e) => `<li>${pick(e.target)}</li>`).join("")}</ul>` : `<p class="none">Nothing on the map lists it as a prerequisite.</p>`}
        ${together.length ? `<h3><i class="ring"></i>Recommended together on HN</h3><ul class="flat">${together.map((id) => `<li>${pick(id)}</li>`).join("")}</ul>` : ""}
        <p class="muted small mp-hint">${plural(f.anc.size, "course")} before it, ${f.desc.size} after it. ${pinned ? "Press Esc or click empty space to clear." : "Click to keep it selected."}</p>`;
    }
    function refresh() {
      const id = hover || pinned;
      f = id ? { id, anc: closure(id, true), desc: closure(id, false), rel: new Set(rel.get(id)) } : null;
      for (const [cid, el] of cards) {
        const r = roleOf(cid), n = byId.get(cid);
        for (const c of ["focus", "anc", "desc", "rel", "dim"]) el.classList.toggle(c, r === c);
        el.classList.toggle("miss", !f && !!query && !`${n.school} ${n.code} ${n.name}`.toLowerCase().includes(query));
      }
      drawEdges();
      renderPanel();
    }
    // scroll the map sideways and the page up/down only as far as needed to show a card
    const reveal = (id, behavior = "smooth") => {
      const r = cards.get(id).getBoundingClientRect(), s = stage.getBoundingClientRect();
      if (r.left < s.left) stage.scrollBy({ left: r.left - s.left - 24, behavior });
      else if (r.right > s.right) stage.scrollBy({ left: r.right - s.right + 24, behavior });
      if (r.top < 0 || r.bottom > window.innerHeight) window.scrollBy({ top: r.top - window.innerHeight / 2, behavior });
    };
    const select = (id) => { pinned = id; hover = null; refresh(); if (id) reveal(id); };
    for (const [id, el] of cards) {
      el.addEventListener("mouseenter", () => { hover = id; refresh(); });
      el.addEventListener("mouseleave", () => { hover = null; refresh(); });
      el.addEventListener("click", (ev) => { ev.stopPropagation(); pinned = pinned === id ? null : id; hover = null; refresh(); });
      el.addEventListener("dblclick", () => { location.hash = `#/c/${id}`; });
    }
    root.addEventListener("click", () => { if (pinned) select(null); });
    panel.addEventListener("click", (ev) => { const b = ev.target.closest("[data-pick]"); if (b) select(b.dataset.pick); });
    const onKey = (ev) => { if (!stage.isConnected) return document.removeEventListener("keydown", onKey); if (ev.key === "Escape") select(null); };
    document.addEventListener("keydown", onKey);
    const q = document.getElementById("map-q");
    q.addEventListener("input", () => { query = q.value.trim().toLowerCase(); refresh(); });
    q.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || !query) return;
      const hit = nodes.find((n) => `${n.school} ${n.code} ${n.name}`.toLowerCase().includes(query));
      if (hit) select(hit.id);
    });
    new ResizeObserver(drawEdges).observe(root);
    document.fonts?.ready.then(drawEdges);
    refresh();
    if (pinned) reveal(pinned, "auto");
  }

  // ---------------------------------------------------------------- router
  async function route() {
    const [path, anchor] = (location.hash.replace(/^#\/?/, "") || "").split("#"); // "#/c/x/lecture/l02#study-plan"
    const parts = (path || "").split("/").filter(Boolean);
    const view = document.getElementById("view");
    let html, nav = "dashboard";
    try {
      if (!parts.length) html = await viewDashboard();
      else if (parts[0] === "courses") { nav = "courses"; html = await viewCourses(); }
      else if (parts[0] === "topics") { nav = "topics"; html = await viewTopics(); }
      else if (parts[0] === "search") { nav = "search"; html = viewSearch(); }
      else if (parts[0] === "map") { nav = "map"; html = viewMap(parts[1]); }
      else if (parts[0] === "calendar") { nav = "calendar"; html = await viewCalendar(); }
      else if (parts[0] === "about") { nav = "about"; html = viewAbout(); }
      else if (parts[0] === "c" && parts[1]) {
        nav = "courses";
        const [course, reviews] = await Promise.all([loadCourse(parts[1]), loadReviews(parts[1])]);
        if (!course) html = header([["Not found"]]) + `<div class="dash-main"><p class="empty">No course “${esc(parts[1])}”.</p></div>`;
        else {
          const page = parts[2] || "";
          const study = page === "study" || page === "lecture" ? await loadStudy(course) : null;
          html = page === "modules" ? viewModules(course, reviews)
            : page === "lecture" ? viewLecture(course, reviews, parts[3], study)
            : page === "study" ? viewStudy(course, reviews, study)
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
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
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
    else if (a === "seek") {
      const wrap = document.querySelector(".video-wrap");
      if (wrap) {
        wrap.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(t.dataset.yt)}?autoplay=1&rel=0&start=${Number(t.dataset.t) || 0}" title="${esc(t.dataset.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"></iframe>`;
        wrap.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    else if (a === "prompt-open") store.set("promptOpen", !t.closest("details").open);
    else if (a === "copy-prompt") {
      const box = t.closest(".prompt-box"), ta = box.querySelector(".prompt-text"), note = box.querySelector(".copy-note");
      try { await navigator.clipboard.writeText(ta.value); note.textContent = "Copied."; }
      catch { ta.focus(); ta.select(); note.textContent = "Press Ctrl+C (⌘C) to copy the selected text."; }
    }
    else if (a === "toggle-done") { e.preventDefault(); toggleDone(t.dataset.course, t.dataset.lid); await rerender(); }
    else if (a === "hw-toggle") {
      e.preventDefault();
      const cur = hwAll()[t.dataset.course]?.[t.dataset.key];
      setHw(t.dataset.course, t.dataset.key, cur === "done" ? "todo" : "done");
      await rerender();
    }
    else if (a === "course-start") { setCourse(t.dataset.course, "active"); await rerender(); }
    else if (a === "course-leave") { setCourse(t.dataset.course, null); await rerender(); }
    else if (a === "export") exportProgress();
    else if (a === "sync-toggle") { ui.syncOpen = !ui.syncOpen; await rerender(); }
    else if (a === "sync-connect") syncConnect(document.getElementById("sync-token")?.value || "");
    else if (a === "sync-now") syncAndRefresh();
    else if (a === "sync-disconnect") { syncDisconnect(); await rerender(); }
    else if (a === "toggle-nav") { store.set("navHidden", !store.get("navHidden", false)); document.querySelector(".course-layout")?.classList.toggle("nav-hidden"); }
    else if (a === "toggle-module") {
      const mod = t.closest(".module"); const key = mod.dataset.key; const c = store.get("collapsed", {});
      c[key] = !c[key]; store.set("collapsed", c); mod.classList.toggle("collapsed", c[key]); t.setAttribute("aria-expanded", String(!c[key]));
    } else if (a === "toggle-folder") {
      const f = t.closest(".module"); const o = store.get("filesOpen", {});
      o[f.dataset.key] = !o[f.dataset.key]; store.set("filesOpen", o); f.classList.toggle("collapsed", !o[f.dataset.key]); t.setAttribute("aria-expanded", String(o[f.dataset.key]));
    } else if (a === "folders-open" || a === "folders-close") {
      const o = store.get("filesOpen", {});
      document.querySelectorAll(".module.folder[data-key]").forEach((m) => { o[m.dataset.key] = a === "folders-open"; m.classList.toggle("collapsed", a !== "folders-open"); });
      store.set("filesOpen", o);
    } else if (a === "collapse-all" || a === "expand-all") {
      const c = store.get("collapsed", {});
      document.querySelectorAll(".module[data-key]").forEach((m) => { c[m.dataset.key] = a === "collapse-all"; m.classList.toggle("collapsed", a === "collapse-all"); });
      store.set("collapsed", c);
    } else if (a === "review-filter") { ui.reviewFilter = t.dataset.v; await rerender(); }
    else if (a === "review-sort") { ui.reviewSort = t.dataset.v; await rerender(); }
    else if (a === "topic") { ui.topic = t.dataset.v; await rerender(); }
    else if (a === "search") { runSearch(); }
  });
  document.addEventListener("input", (e) => { if (e.target.matches?.("#course-q, #course-topic, #course-school, #course-sort")) applyCourseFilter(); });
  const studyOption = (e) => {
    const t = e.target, k = t.dataset?.study;
    if (!k || !ui.studyCtx) return;
    store.set(k === "lang" ? "studyLang" : "studyAbout", t.value);
    const ta = t.closest(".prompt-box")?.querySelector(".prompt-text");
    if (ta) ta.value = studyPrompt(ui.studyCtx.course, ui.studyCtx.lid, ui.studyCtx.study);
  };
  document.addEventListener("input", studyOption);
  document.addEventListener("change", async (e) => {
    const t = e.target, a = t.dataset?.action;
    if (a === "hw") { setHw(t.dataset.course, t.dataset.key, t.value); await rerender(); }
    else if (a === "course-status") { setCourse(t.dataset.course, t.value); await rerender(); }
    else if (a === "import" && t.files?.[0]) { const f = t.files[0]; t.value = ""; await importProgress(f); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".module-head[data-action]")) { e.preventDefault(); e.target.click(); }
    if (e.key === "Enter" && e.target.id === "search-q") { e.preventDefault(); runSearch(); }
    if (e.key === "Enter" && e.target.id === "sync-token") { e.preventDefault(); syncConnect(e.target.value); }
  });
  window.addEventListener("hashchange", async () => {
    ui.reviewFilter = "all";
    await route();
    window.scrollTo(0, 0);
  });
  route();
  if (syncCfg()) syncAndRefresh();
})();
