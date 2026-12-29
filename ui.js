"use strict";
// Everything you see. Data, saving and sync live in app.js.

const TIMER_KEY = "reading-tracker-timer";
const PALETTES = [
  ["#0b5d57", "#ffc145", "#fff4dc"], ["#e2472f", "#ffd9a0", "#fff8ec"], ["#ffc145", "#d13d2a", "#2b0b04"],
  ["#14408a", "#ff8a6b", "#f2f7ff"], ["#f6b7a6", "#0b5d57", "#3a0f14"], ["#7a1f3d", "#f7a072", "#fff0e6"],
];
const ART = {
  coins: c => [[60, 5], [104, 4], [148, 2], [192, 1]].map(([x, n], i) => Array.from({ length: i + 2 }, (_, k) =>
    `<ellipse cx="${x - 26}" cy="${238 - k * 17}" rx="21" ry="9" fill="#00000040"/><ellipse cx="${x - 26}" cy="${233 - k * 17}" rx="21" ry="9" fill="${c}"/>`).join("")).join(""),
  star: c => `<g fill="${c}">${Array.from({ length: 16 }, (_, i) => `<path d="M100 175 94 ${i % 2 ? 118 : 96}h12z" transform="rotate(${i * 22.5} 100 175)"/>`).join("")}</g><circle cx="100" cy="175" r="20" fill="#fff"/>`,
  script: c => `<g fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round">${[150, 180, 210, 240].map((y, i) => `<path d="M26 ${y}q12-16 24 0t24 0 24 0 24 0${i < 3 ? " 24 0 24 0" : ""}"/>`).join("")}</g>`,
  arcs: c => `<g fill="none" stroke="${c}" stroke-width="14">${[20, 48, 76, 104].map(r => `<circle cx="200" cy="250" r="${r}"/>`).join("")}</g>`,
  moon: c => `<circle cx="108" cy="190" r="56" fill="${c}"/><circle cx="130" cy="174" r="46" fill="#00000030"/>`,
};
const FIXED = { "psychology-of-money": [0, "coins"], "big-magic": [1, "star"], "how-to-write-clearly": [3, "script"], "courage-to-be-disliked": [2, "moon"] };
const lookOf = b => {
  if (FIXED[b.id]) return FIXED[b.id];
  let h = 7;
  for (const ch of b.title) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [h % PALETTES.length, ["star", "arcs", "moon", "script"][(h >>> 4) % 4]];
};

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
const btn = (text, onclick, className = "") => el("button", { type: "button", className, onclick }, text);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function cover(b, level) {
  const [p, art] = lookOf(b), [bg, shape, ink] = PALETTES[p];
  const box = el("div", { className: "cover" });
  // Only fixed colours and shapes go in as markup; titles are always added as text.
  box.innerHTML = `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="${bg}"/>${ART[art](shape)}</svg>`;
  box.style.color = ink;
  // Size the title so its longest word fits beside the ribbon.
  const longest = Math.max(...b.title.split(/\s+/).map(w => w.length)), room = level === "h2" ? 64 : 77;
  const title = el(level, {}, b.title);
  title.style.fontSize = `${Math.min(b.title.length > 26 ? 12 : 15, room / (longest * 0.66)).toFixed(1)}cqw`;
  box.append(title, el("p", {}, b.author || ""));
  return box;
}

let toast;
function say(text) {
  $("message").textContent = text;
  clearTimeout(toast);
  toast = setTimeout(() => { $("message").textContent = ""; }, 5000);
}

// ---------- current book ----------
const field = (id, text, value, min) => el("label", {}, text,
  el("input", { type: "number", id, name: id, inputMode: "numeric", required: true, min, value }));

function setupForm(b) {
  const started = sessionsOf(data, b.id).length > 0;
  const form = el("form", {});
  if (!fileIds.has(b.id)) form.append(btn("Open your PDF or EPUB", () => $("bookFile").click(), "file"), el("p", {}, "It fills in the pages and lets you read right here. Or type them yourself:"));
  form.append(field("total", "How many pages does it have?", b.total || "", 1));
  if (!started) form.append(field("start", "What page are you on already?", b.start, 0));
  form.append(el("button", { type: "submit", className: "go" }, b.total ? "Save" : "Begin"));
  form.addEventListener("submit", e => {
    e.preventDefault();
    const total = Number(form.elements.total.value);
    const start = started ? b.start : Number(form.elements.start.value);
    const at = started ? pageOf(b) : start;
    if (at >= total) return say(`The total has to be more than page ${at}.`);
    change(b, { total, start });
    editing = false;
    commit("All set. Happy reading.");
  });
  return form;
}

let visiting = null; // a finished book whose world you've gone back to
function drawCurrent() {
  const box = $("current"), b = data.books.find(x => x.status === "reading");
  if (visiting) {
    const v = visiting, leave = () => { visiting = null; render(); };
    return box.replaceChildren(el("p", {}, "You walked all of"), el("h2", {}, v.title), el("div", { className: "row" }, btn(b ? `Back to ${b.title}` : "Leave", leave, "go"),
      btn("Read it again", () => { visiting = null; reopen(v); }, "link")));
  }
  if (!b) {
    return box.replaceChildren(el("div", { className: "do" }, el("h2", {}, "What are you reading next?"),
      el("p", {}, el("br"), btn("Choose a book", () => $("nextTitle").scrollIntoView({ behavior: "smooth" }), "go"))));
  }
  const head = [el("p", {}, `${greeting()}. You're reading`), el("h2", {}, b.title)];
  if (!b.total || editing) return box.replaceChildren(...head, setupForm(b));

  if (World.has(b)) World.show(b, $("sky"), pageOf(b));
  const page = pageOf(b), left = b.total - page, bar = el("i"), ahead = World.has(b) && World.next();
  bar.style.width = `${Math.min(100, page / b.total * 100)}%`;
  const end = shift(new Date(), Math.ceil(left / data.goal)).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const saved = Number(localStorage.getItem("reading-tracker-minutes")) || 20, running = timer();
  const act = el("div", { className: "row" });
  const go = running ? btn("Back to your book", () => fileIds.has(b.id) ? openReader(b) : openReading(), "go")
    : btn(`Read for ${saved} minutes`, () => {
      localStorage.setItem(TIMER_KEY, JSON.stringify({ at: Date.now(), mins: Number(localStorage.getItem("reading-tracker-minutes")) || 20 }));
      drawCurrent(); reads(true);
      if (fileIds.has(b.id)) openReader(b); else openReading();
    }, "go");
  const more = el("details", {}, el("summary", {}, "More"));
  if (!running) {
    const set = el("fieldset", { className: "lengths" }, el("legend", {}, "Minutes"));
    for (const n of [10, 20, 30, 45]) set.append(el("label", {}, el("input", { type: "radio", name: "minutes", value: n, id: `m${n}`, checked: n === saved, onchange: () => { localStorage.setItem("reading-tracker-minutes", n); go.textContent = `Read for ${n} minutes`; } }), el("span", {}, String(n))));
    more.append(set);
  }
  const tools = el("div", { className: "tools" }, btn("Just log a page", () => openLog(""), "link"), btn(fileIds.has(b.id) ? "Replace book file" : "Add your PDF or EPUB", () => $("bookFile").click(), "link"));
  if (sessionsOf(data, b.id).length) tools.append(btn("Undo last entry", () => undo(b), "link"));
  tools.append(btn("Change total", () => { editing = true; render(); }, "link"));
  more.append(tools);
  act.append(go, more);
  box.replaceChildren(...head, el("p", { className: "at" }, `Page ${page} of ${b.total}`), el("div", { className: "track" }, bar), act,
    el("p", { className: "soft" }, `${ahead ? `${plural(ahead.pages, "page")} to ${/[!?.]$/.test(ahead.title) ? ahead.title : ahead.title + "."}` : World.has(b) ? "The last stretch." : readToday() ? "Today's scene is yours." : "Read today and a new scene opens."} At ${data.goal} a day, you finish on ${end}.`));
}

// ---------- reading session ----------
function timer() {
  try { const t = JSON.parse(localStorage.getItem(TIMER_KEY)); return t && t.at && t.mins ? t : null; } catch { return null; }
}
let ticking, lock;
function tick() {
  const t = timer();
  if (!t) return $("reading").close();
  const secs = Math.max(0, Math.floor((Date.now() - t.at) / 1000)), part = Math.min(1, secs / (t.mins * 60));
  const left = Math.abs(t.mins * 60 - secs), over = secs >= t.mins * 60;
  $("clock").textContent = `${over ? "+" : ""}${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  $("readText").textContent = over
    ? "It's in focus, and you made it. Keep going if it's getting good."
    : "Read, and today's scene comes into focus. The time keeps running if you switch apps.";
  develop();
}
async function openReading() {
  $("readTitle").textContent = data.books.find(b => b.status === "reading")?.title || "";
  tick();
  if (!$("reading").open) $("reading").showModal();
  wakeAll();
  clearInterval(ticking);
  ticking = setInterval(tick, 1000);
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* the screen may dim; the time still counts */ }
}

function openLog(minutes, page = "") {
  const b = data.books.find(x => x.status === "reading");
  if (!b) return;
  const f = $("logForm");
  f.reset(); f.hidden = false; $("result").hidden = true;
  f.elements.page.max = b.total;
  f.elements.page.placeholder = pageOf(b);
  f.elements.page.value = page;
  f.elements.minutes.value = minutes;
  $("log").showModal();
}

// ---------- the rest of the page ----------
function streak(by) {
  const now = new Date();
  let n = 0, d = by[day(now)] > 0 ? now : shift(now, -1);
  while (by[day(d)] > 0) { n++; d = shift(d, -1); }
  return n;
}
function drawStats() {
  const by = pagesByDay(), now = new Date(), today = by[day(now)] || 0, run = streak(by);
  const monday = shift(now, -((now.getDay() + 6) % 7));
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name, i) => ({ name, k: day(shift(monday, i)) }));
  const total = days.reduce((s, d) => s + (by[d.k] || 0), 0);
  const keys = new Set(days.map(d => d.k));
  const mins = data.sessions.filter(s => !s.deleted && keys.has(s.date)).reduce((s, x) => s + (x.minutes || 0), 0);
  $("weekTitle").textContent = total ? `${plural(total, "page")} this week` : "A fresh week, wide open";
  const goal = today >= data.goal ? `You passed today's ${data.goal}.` : today ? `${data.goal - today} more to reach today's goal.` : `Today's goal is ${plural(data.goal, "page")}. Even five counts.`;
  $("weekText").textContent = [run > 1 ? `You've read ${run} days in a row.` : "", mins ? `${plural(mins, "minute")} with your book so far.` : "", goal].filter(Boolean).join(" ");
  const top = Math.max(data.goal, ...days.map(d => by[d.k] || 0));
  $("week").replaceChildren(...days.map(d => {
    const p = by[d.k] || 0, bar = el("i");
    bar.style.height = `${p / top * 70}%`;
    return el("li", { className: `${p >= data.goal ? "hit" : ""} ${d.k === day(now) ? "now" : ""}` }, el("b", {}, p ? String(p) : ""), bar, el("span", {}, d.name));
  }));
}

let lineId;
function drawLine(move) {
  const all = data.sessions.filter(s => s.note && !s.deleted).sort((a, b) => b.at - a.at);
  let i = Math.max(0, all.findIndex(s => s.id === lineId));
  if (move) i = (i + 1) % all.length;
  const s = all[i];
  lineId = s?.id;
  $("line").textContent = s ? s.note : "The sentences that stop you will live here.";
  $("line").className = s && s.note.length > 110 ? "long" : "";
  $("lineFrom").textContent = s ? `${data.books.find(b => b.id === s.book)?.title || "A book"}, page ${s.page}` : "Finish a reading session and save the first one.";
  $("another").hidden = all.length < 2;
  $("dropLine").hidden = !s;
}

function drawLists() {
  drawLine();
  const next = data.books.filter(b => b.status === "next");
  $("next").replaceChildren(...(next.length ? next.map(b => {
    const go = btn("Read this", () => { startBook(b); scrollTo({ top: 0, behavior: "smooth" }); });
    go.setAttribute("aria-label", `Read ${b.title}`);
    const remove = btn("Remove", () => { if (confirm(`Remove ${b.title} from your list?`)) { change(b, { status: "removed" }); commit(`${b.title} removed.`); } }, "link");
    remove.setAttribute("aria-label", `Remove ${b.title}`);
    return el("li", {}, cover(b, "h3"), el("div", {}, go, remove));
  }) : [el("li", { className: "none" }, "Nothing waiting. Add a book you're curious about.")]));

  const done = data.books.filter(b => b.status === "finished").sort((a, b) => (b.finished > a.finished ? 1 : -1));
  $("shelfTitle").textContent = done.length ? `${plural(done.length, "book")} on your shelf` : "Your shelf is waiting";
  $("done").replaceChildren(...(done.length ? done.map(b => {
    const [bg, , ink] = PALETTES[lookOf(b)[0]];
    const spine = btn(b.title, () => {
      if (World.has(b)) { visiting = b; render(); return scrollTo({ top: 0, behavior: "smooth" }); }
      if (confirm(`${b.title}\nFinished ${b.finished}\n\nTake it off the shelf and read it again?`)) reopen(b);
    });
    spine.style.background = bg; spine.style.color = ink;
    return el("li", {}, spine);
  }) : [el("li", { className: "none" }, "Every book you finish stands here.")]),
    ...Array.from({ length: Math.max(0, 16 - done.length) }, () => { const g = el("li", { className: "ghost" }); g.setAttribute("aria-hidden", "true"); return g; }));
}

function render() {
  drawCurrent(); drawStats(); drawLists(); drawAlbum(); paintHero();
  if (document.activeElement !== $("goal")) $("goal").value = data.goal;
  const on = !!localStorage.getItem(TOKEN_KEY);
  $("syncOff").hidden = on; $("syncOn").hidden = !on;
}

function wire() {
  wireScene();
  for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
  $("addOpen").onclick = () => $("add").showModal();
  $("settingsOpen").onclick = () => $("settings").showModal();
  $("another").onclick = () => drawLine(true);
  $("dropLine").onclick = () => {
    const s = data.sessions.find(x => x.id === lineId);
    if (!s || !confirm("Remove this line?")) return;
    Object.assign(s, s.kind === "line" ? { deleted: true, note: "" } : { note: "" }, { updated: Date.now() });
    commit("Line removed.");
  };
  wireReader();
  $("hide").onclick = () => $("reading").close();
  $("reading").addEventListener("close", () => { clearInterval(ticking); lock?.release(); lock = null; paintHero(); });
  $("stop").onclick = () => {
    const t = timer();
    $("reading").close();
    openLog(t ? Math.min(1440, Math.max(1, Math.round((Date.now() - t.at) / 60000))) : "");
  };
  $("logForm").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target.elements, b = data.books.find(x => x.status === "reading");
    if (!b) return;
    const before = pageOf(b), page = Number(f.page.value), had = readToday();
    localStorage.removeItem(TIMER_KEY); reads(false);
    closeReader();
    savePage(b, page, f.note.value.trim(), Number(f.minutes.value) || 0);
    lineId = null; drawLine();
    const n = page - before, run = streak(pagesByDay());
    $("resultBig").textContent = page >= b.total ? "You finished it!" : n > 0 ? `${plural(n, "page")} read` : `Page ${page}`;
    $("resultText").textContent = page >= b.total ? `${b.title} is on your shelf.` : run > 1 ? `That's ${run} days in a row. See you tomorrow.` : "Your place is saved.";
    const fresh = !had && readToday();
    $("resultPhoto").hidden = !fresh;
    if (fresh) { $("resultPhoto").src = todays().src; $("resultText").textContent += ` You opened a new scene: ${todays().title}.`; }
    e.target.hidden = true; $("result").hidden = false;
  });
}
