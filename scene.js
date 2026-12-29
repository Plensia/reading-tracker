"use strict";
// Real places behind the page, most of them moving. They follow the clock, and each day of reading opens a new one.

// Colours for the panels and the reader: hour, sky top, sky middle, horizon, deep.
const SKY = [
  [0, "#030617", "#0a1338", "#1d2c5e", "#050a1e", 0.2],
  [4.8, "#040820", "#0e1a48", "#2b3a78", "#060b22", 0.4],
  [5.6, "#1a2358", "#5a4a8c", "#ff9a78", "#171334", 0.62],
  [6.4, "#78a6e0", "#ffc6ae", "#ffe19a", "#2c2a4a", 0.7],
  [8, "#5cb4ea", "#b4e0f6", "#fff1d8", "#123a52", 0.58],
  [12.5, "#2f9ce6", "#8accf4", "#e4f5fc", "#0f3f5c", 0.36],
  [16, "#4fa8e2", "#f2dcc0", "#ffd596", "#2b3a50", 0.42],
  [17.8, "#ee9a62", "#ffbc74", "#ffe0a0", "#4a2436", 0.5],
  [18.5, "#e06a68", "#ff9466", "#ffc873", "#3a1734", 0.5],
  [19.1, "#241f60", "#87407f", "#ff7f5c", "#1a1034", 0.42],
  [19.8, "#0a1140", "#262a72", "#7a4c90", "#0a0c2a", 0.3],
  [21, "#030617", "#0a1338", "#1d2c5e", "#050a1e", 0.2],
  [24, "#030617", "#0a1338", "#1d2c5e", "#050a1e", 0.2],
].map(k => [k[0], k.slice(1, 5).map(x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16))), k[5]]);

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ramp = (x, a, b) => clamp((x - a) / (b - a));
const rgb = (c, a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;
const blend = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const wrap = h => ((h % 24) + 24) % 24;
const nowHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
function skyAt(hour) {
  const h = wrap(hour), i = SKY.findIndex(k => k[0] > h), a = SKY[i - 1], b = SKY[i], t = (h - a[0]) / (b[0] - a[0]);
  return { colours: a[1].map((c, n) => blend(c, b[1][n], t)), mist: a[2] + (b[2] - a[2]) * t };
}
const coloursAt = h => skyAt(h).colours;
const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const toneOf = c => light(blend(c[0], c[1], 0.7)) > 0.19 ? "light" : "dark";
const phaseOf = h => h < 5 || h >= 19 ? "night" : h < 9 ? "dawn" : h < 16 ? "day" : "golden";
const greeting = () => { const h = new Date().getHours(); return h >= 4 && h < 12 ? "Habari za asubuhi" : h >= 12 && h < 16 ? "Habari za mchana" : h >= 16 && h < 19 ? "Habari za jioni" : "Habari za usiku"; };

const STARTERS = 4;
const readingDays = () => Object.values(pagesByDay()).filter(p => p > 0).length;
const openCount = () => Math.min(PHOTOS.length, STARTERS + readingDays());
const readToday = () => (pagesByDay()[day()] || 0) > 0;
// Today's photograph: the one just opened, or the one waiting to be.
const todays = () => PHOTOS[Math.min(PHOTOS.length, openCount() + (readToday() ? 0 : 1)) - 1];
function photoFor(time) {
  const all = PHOTOS.slice(0, openCount()).filter(p => p.time === time), alive = all.filter(p => p.video), pool = alive.length ? alive : all;
  if (readToday() && todays().time === time) return todays();
  return pool[Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5) % pool.length];
}

// Moving scenes cost data and battery, so they stop when out of sight and can be switched off.
const MOTION_KEY = "reading-tracker-motion";
const moving = () => localStorage.getItem(MOTION_KEY) !== "off" && !navigator.connection?.saveData && !matchMedia("(prefers-reduced-motion: reduce)").matches;
const seen = box => !document.hidden && (box.id !== "sky" ? !!box.closest("dialog[open]") : !document.querySelector("#reading[open], #photo[open]") && $("reader").hidden && scrollY < innerHeight * 1.2);

// Two players take turns, so a clip melts back into its own beginning.
function reel(box, layer, p) {
  const src = innerWidth < 720 ? p.light : p.video, fade = Math.min(1.5, (p.to - p.from) / 4);
  const pair = [0, 1].map(() => Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "none", src }));
  let now = 0, turning = false;
  const start = v => { v.currentTime = p.from; v.playbackRate = p.rate || 1; return v.play(); };
  layer.append(...pair);
  layer.wake = () => {
    if (!moving() || !seen(box)) return pair.forEach(v => v.pause());
    if (pair[now].paused) (pair[now].currentTime > p.from ? pair[now].play() : start(pair[now])).then(() => pair[now].classList.add("on")).catch(() => {}); // the still picture stays
  };
  pair.forEach((v, i) => v.ontimeupdate = () => {
    if (i !== now || turning || v.currentTime < p.to - fade) return;
    turning = true;
    const other = pair[1 - i];
    start(other).then(() => {
      other.classList.add("on"); v.classList.remove("on"); now = 1 - i;
      setTimeout(() => { v.pause(); turning = false; }, fade * 1000 / (p.rate || 1));
    }).catch(() => { v.currentTime = p.from; turning = false; });
  });
  layer.wake();
}
const wakeAll = () => World.wake() || document.querySelectorAll(".layer").forEach(l => l.wake?.());

// Fades one scene into the next once it has loaded.
function hang(box, photo, shown) {
  if (box.dataset.photo === photo.id) return wakeAll();
  box.dataset.photo = photo.id;
  const layer = el("div", { className: "layer" }), img = new Image();
  img.alt = ""; img.src = photo.src; img.style.objectPosition = photo.pos;
  layer.append(img);
  img.onload = () => {
    if (box.dataset.photo !== photo.id) return;
    const before = [...box.children];
    box.append(layer); layer.getBoundingClientRect(); layer.classList.add("in"); shown?.();
    if (photo.video) reel(box, layer, photo);
    setTimeout(() => before.forEach(n => { n.querySelectorAll("video").forEach(v => { v.pause(); v.removeAttribute("src"); v.load(); }); n.remove(); }), 2000);
  };
  img.onerror = () => { if (box.dataset.photo === photo.id) delete box.dataset.photo; }; // offline: the colours stay, and it tries again
}

// ---------- sound ----------
const SOUND_KEY = "reading-tracker-sound";
let voice = null, voiceOn = false;
// Sound starts with a reading session and stops with it, unless you switched it off.
function reads(on) { voiceOn = on && localStorage.getItem(SOUND_KEY) !== "off"; hum(); }
function hum() {
  const src = SOUNDS[playing || phaseOf(nowHour())], quiet = !voiceOn || (document.hidden && !timer());
  if (voice && (quiet || voice.dataset.src !== src)) { const old = voice; voice = null; swell(old, 0); }
  if (!quiet && !voice) {
    voice = new Audio(src); voice.dataset.src = src; voice.loop = true; voice.volume = 0;
    voice.play().then(() => voice && swell(voice, 0.45)).catch(() => { voiceOn = false; voice = null; label(); say("The sound couldn't play. Check your connection and try again."); });
  }
  label();
}
function swell(a, to) {
  clearInterval(a.swell);
  a.swell = setInterval(() => {
    a.volume = clamp(a.volume + Math.sign(to - a.volume) * 0.03);
    if (Math.abs(a.volume - to) < 0.03) { clearInterval(a.swell); a.volume = to; if (!to) a.pause(); }
  }, 60);
}
const label = () => { for (const b of document.querySelectorAll(".sound")) { b.textContent = voiceOn ? "Sound on" : "Sound off"; b.setAttribute("aria-pressed", voiceOn); } };

function dress(node, colours, tone = toneOf(colours)) {
  if (node.dataset.tone !== tone) node.dataset.tone = tone;
  ["--top", "--mid", "--low", "--deep"].forEach((k, i) => node.style.setProperty(k, rgb(colours[i])));
}
const HOURS = { dawn: 6.4, day: 12, golden: 18, night: 22 };
let playing = null;
function paintHero() {
  const time = playing || phaseOf(nowHour()), colours = coloursAt(playing ? HOURS[playing] : nowHour()), photo = photoFor(time);
  document.documentElement.dataset.time = time;
  const b = visiting || data.books.find(x => x.status === "reading") || data.books.filter(x => x.status === "finished" && World.has(x) && sessionsOf(data, x.id).length).sort((p, q) => q.updated - p.updated)[0];
  if (World.has(b)) { World.show(b, $("sky"), b.status === "finished" ? b.total : pageOf(b)); $("caption").onclick = openMap; return; }
  World.hide();
  dress(document.documentElement, colours, "dark");
  document.querySelector("meta[name=theme-color]").content = rgb(colours[3]);
  hang($("sky"), photo, () => { $("caption").textContent = photo.title; $("caption").onclick = () => showPhoto(photo); });
}
// While you read, today's scene comes into focus over the first two minutes, then keeps you company.
function develop() {
  const t = timer(), part = t ? clamp((Date.now() - t.at) / 120000) : 0;
  hang($("readSky"), todays());
  $("readSky").style.filter = `blur(${((1 - part) * 12).toFixed(2)}px)`;
}

// Every place in the book, as a list: the ones you've reached, and what's still ahead.
function openMap() {
  $("mapList").replaceChildren(...World.places().map(o => {
    const here = World.reached(o), b = btn("", () => { $("map").close(); World.visit(o); });
    b.append(el("b", {}, o.title), el("span", {}, `Page ${o.real}${here ? "" : ", still ahead"}${o.lines.length ? `, ${plural(o.lines.length, "line")} kept` : ""}`));
    return el("li", { className: here ? "" : "ahead" }, b);
  }));
  $("map").showModal();
  [...$("mapList").querySelectorAll("li:not(.ahead) button")].pop()?.focus();
}

function showPhoto(p) {
  $("photoBox").replaceChildren();
  delete $("photoBox").dataset.photo;
  hang($("photoBox"), p);
  $("photoTitle").textContent = p.title;
  $("photoAbout").textContent = p.about;
  $("photoBy").textContent = `${p.video ? "Filmed by" : "Photo:"} ${p.by}. ${p.license}`;
  $("photoBy").href = p.page;
  if (!$("photo").open) $("photo").showModal();
  wakeAll();
}
function drawAlbum() {
  const n = openCount(), left = PHOTOS.length - n, tile = p => { const i = new Image(); i.src = p.small; i.alt = ""; i.loading = "lazy"; i.style.objectPosition = p.pos; return i; };
  $("albumTitle").textContent = `${n} places are yours`;
  $("albumText").textContent = !left ? "You've opened every one." : readToday() ? `Today's is open. Come back tomorrow for the next. ${left} still to come.` : `Every day you read, a new one opens. ${left} still to come.`;
  const kids = PHOTOS.slice(0, n).reverse().map(p => {
    const b = btn("", () => showPhoto(p));
    b.append(tile(p), el("span", {}, p.title));
    if (p.video) b.append(el("i", {}, "Moving"));
    return el("li", {}, b);
  });
  if (left) kids.unshift(el("li", { className: "waiting" }, tile(PHOTOS[n]), el("span", {}, readToday() ? "Tomorrow's scene" : "Read today to open this one")));
  $("album").replaceChildren(...kids);
}

function wireScene() {
  World.wire();
  for (const d of ["log", "map", "reading"]) $(d).addEventListener("close", () => World.wake());
  setInterval(() => { if (!playing && !document.hidden) { paintHero(); if (voiceOn) hum(); } }, 60000);
  addEventListener("scroll", wakeAll, { passive: true });
  document.addEventListener("visibilitychange", () => { wakeAll(); hum(); });
  $("photo").addEventListener("close", wakeAll);
  for (const b of document.querySelectorAll(".sound")) b.onclick = () => { voiceOn = !voiceOn; localStorage.setItem(SOUND_KEY, voiceOn ? "on" : "off"); hum(); };
  $("motion").checked = localStorage.getItem(MOTION_KEY) !== "off";
  $("motion").onchange = e => { localStorage.setItem(MOTION_KEY, e.target.checked ? "on" : "off"); wakeAll(); if (World.on()) paintHero(); if (!e.target.checked) document.querySelectorAll(".layer video").forEach(v => v.classList.remove("on")); };
  let step;
  const stop = () => { clearInterval(step); playing = null; $("play").textContent = "Play the day"; paintHero(); };
  $("play").onclick = () => {
    if (playing) return stop();
    const order = Object.keys(HOURS), from = order.indexOf(phaseOf(nowHour()));
    let i = 1;
    const next = () => { if (i > 4) return stop(); playing = order[(from + i++) % 4]; paintHero(); if (voiceOn) hum(); };
    $("play").textContent = "Back to now";
    scrollTo({ top: 0, behavior: "smooth" });
    next(); step = setInterval(next, 7000);
  };
}
