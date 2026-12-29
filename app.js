"use strict";

const DATA_KEY = "reading-tracker-data";
const TOKEN_KEY = "reading-tracker-token";
const FILE = "reading-tracker.json";
const $ = id => document.getElementById(id);

// Fixed ids and updated: 0 mean a new device never overwrites synced progress.
const starter = () => ({
  goal: 30, goalUpdated: 0, sessions: [],
  books: [
    { id: "psychology-of-money", title: "The Psychology of Money", author: "Morgan Housel", status: "reading", start: 0, total: 0, updated: 0 },
    { id: "big-magic", title: "Big Magic", author: "Elizabeth Gilbert", status: "next", start: 0, total: 0, updated: 0 },
    { id: "how-to-write-clearly", title: "How To Write Clearly", author: "Tom Albrighton", status: "next", start: 0, total: 0, updated: 0 },
    { id: "courage-to-be-disliked", title: "The Courage To Be Disliked", author: "Ichiro Kishimi and Fumitake Koga", status: "finished", finished: "2026-08-23", start: 0, total: 0, updated: 0 },
  ],
});

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(DATA_KEY));
    if (d && Array.isArray(d.books) && Array.isArray(d.sessions)) return d;
  } catch (e) { console.error(e); }
  return starter();
}

let data = load();
let editing = false;

// ---------- dates and totals ----------
const day = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sessionsOf = (d, id) => d.sessions.filter(s => s.book === id && !s.deleted && s.kind !== "line").sort((a, b) => a.at - b.at);
const pageOf = b => { const s = sessionsOf(data, b.id); return s.length ? s[s.length - 1].page : b.start; };

// Each entry stores only the page reached, so corrections and offline entries still add up.
function pagesByDay() {
  const out = {};
  for (const b of data.books) {
    let prev = b.start;
    for (const s of sessionsOf(data, b.id)) {
      out[s.date] = (out[s.date] || 0) + s.page - prev;
      prev = s.page;
    }
  }
  for (const k in out) out[k] = Math.max(0, out[k]);
  return out;
}

// ---------- merge: newest copy of each item wins ----------
function merge(a, b) {
  const join = (x, y) => {
    const m = new Map(x.map(i => [i.id, i]));
    for (const i of y) if (!m.has(i.id) || i.updated > m.get(i.id).updated) m.set(i.id, i);
    return [...m.values()].sort((p, q) => (p.id < q.id ? -1 : 1));
  };
  const newer = b.goalUpdated > a.goalUpdated ? b : a;
  const out = { goal: newer.goal, goalUpdated: newer.goalUpdated, books: join(a.books, b.books), sessions: join(a.sessions, b.sessions) };
  // Two devices can each start a different book while offline; keep the latest one.
  const reading = out.books.filter(x => x.status === "reading").sort((p, q) => q.updated - p.updated);
  for (const extra of reading.slice(1)) out.books[out.books.indexOf(extra)] = { ...extra, status: "next" };
  return out;
}

// ---------- saving ----------
function store() {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
}
function commit(text) {
  try { store(); say(text || ""); } catch (e) { say("This browser wouldn't save that. Check that storage isn't blocked or full."); console.error(e); }
  render();
  sync();
}
function change(book, props) {
  Object.assign(book, props, { updated: Date.now() });
}

// ---------- actions ----------
function startBook(b) {
  visiting = null;
  for (const x of data.books) if (x.status === "reading") change(x, { status: "next" });
  change(b, { status: "reading", finished: "" });
  editing = false;
  commit(`Now reading ${b.title}.`);
}
function savePage(b, page, note, minutes) {
  const before = pageOf(b), now = Date.now();
  data.sessions.push({ id: newId(), book: b.id, date: day(), page, note, minutes, at: now, updated: now });
  if (page >= b.total) {
    change(b, { status: "finished", finished: day() });
    commit(`You finished ${b.title}!`);
  } else {
    const n = page - before;
    commit(n > 0 ? `Saved. ${n} ${n === 1 ? "page" : "pages"} read.` : `Saved. You're on page ${page}.`);
  }
}
function undo(b) {
  const last = sessionsOf(data, b.id).pop();
  if (!last) return;
  Object.assign(last, { deleted: true, note: "", updated: Date.now() });
  commit("Last entry removed.");
}

function reopen(b) {
  const last = sessionsOf(data, b.id).pop();
  if (last && last.page >= b.total) Object.assign(last, { deleted: true, note: "", updated: Date.now() });
  startBook(b);
}

// ---------- sync through a secret gist ----------
let syncing = false, again = false;
const status = t => { $("syncStatus").textContent = t; };

async function github(path, options = {}) {
  const r = await fetch("https://api.github.com" + path, {
    ...options, cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` },
  });
  if (!r.ok) throw Object.assign(new Error(`GitHub answered ${r.status}`), { status: r.status });
  return r.json();
}
async function findGist() {
  for (let page = 1; ; page++) {
    const list = await github(`/gists?per_page=100&page=${page}`);
    const hit = list.filter(g => g.files[FILE]).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0];
    if (hit) return hit.id;
    if (list.length < 100) return null;
  }
}
async function sync() {
  if (!localStorage.getItem(TOKEN_KEY)) return status("Sync is off");
  if (syncing) { again = true; return; }
  syncing = true;
  status("Syncing…");
  try {
    const id = await findGist();
    const body = () => JSON.stringify({ description: "Reading tracker data", public: false, files: { [FILE]: { content: JSON.stringify(data) } } });
    if (!id) {
      await github("/gists", { method: "POST", body: body() });
    } else {
      const remote = JSON.parse((await github(`/gists/${id}`)).files[FILE].content);
      if (!Array.isArray(remote.books) || !Array.isArray(remote.sessions)) throw new Error("The synced file isn't readable");
      const before = JSON.stringify(data);
      data = merge(data, remote);
      if (JSON.stringify(data) !== before) {
        store();
        // Don't wipe a page number or note that is half typed.
        const typing = [...$("current").querySelectorAll("input")].some(i => i === document.activeElement || (i.name === "note" && i.value));
        if (typing) { drawStats(); drawLists(); } else render();
      }
      if (JSON.stringify(data) !== JSON.stringify(remote)) {
        const { public: _, ...patch } = JSON.parse(body());
        await github(`/gists/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      }
    }
    status("Synced");
  } catch (e) {
    console.error(e);
    status(e.status === 401 ? "Token expired or wrong" : e.status === 403 || e.status === 404 ? "Token needs Gists access"
      : !navigator.onLine || e instanceof TypeError ? "Offline, saved here" : "Sync failed, tap to retry");
  } finally {
    syncing = false;
    if (again) { again = false; sync(); }
  }
}

// ---------- wiring ----------
$("addForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target, title = f.elements.title.value.trim();
  if (!title) return;
  data.books.push({ id: newId(), title, author: f.elements.author.value.trim(), status: "next", start: 0, total: 0, updated: Date.now() });
  f.reset(); $("add").close();
  commit(`${title} added to Up next.`);
});
$("goalForm").addEventListener("submit", e => {
  e.preventDefault();
  data.goal = Number(e.target.elements.goal.value);
  data.goalUpdated = Date.now();
  $("settings").close();
  commit(`Goal set to ${data.goal} pages a day.`);
});
$("syncForm").addEventListener("submit", e => {
  e.preventDefault();
  localStorage.setItem(TOKEN_KEY, e.target.elements.token.value.trim());
  e.target.reset(); render(); sync();
});
$("disconnect").addEventListener("click", () => { localStorage.removeItem(TOKEN_KEY); render(); sync(); });
$("syncStatus").addEventListener("click", () => {
  if (localStorage.getItem(TOKEN_KEY) && !/Token/.test($("syncStatus").textContent)) return sync();
  $("settings").showModal();
});
window.addEventListener("online", sync);
window.addEventListener("storage", e => { if (e.key === DATA_KEY) { data = load(); render(); } });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (!$("current").contains(document.activeElement)) render(); if ($("reading").open) openReading(); if (!$("reader").hidden) stayAwake(); sync(); } });

wire();
render();
sync();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
