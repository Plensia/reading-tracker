"use strict";
// Reads PDF and EPUB files kept on this device. Files are never uploaded or synced.

// ---------- files on this device ----------
const fileIds = new Set();
let dbPromise;
function db() {
  return dbPromise ??= new Promise((ok, no) => {
    const r = indexedDB.open("reading-tracker-files", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function files(mode, run) {
  const tx = (await db()).transaction("files", mode), req = run(tx.objectStore("files"));
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

// ---------- PDF ----------
const PDF_BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/";
const PDF_FILES = { "pdf.min.mjs": "sha512-K759UcqPOazaRfbfxhXn1AEIDPCD6G7v8GJtV2nnAxWkrsVAZ4aIPqqiak9jch/1fCrMClzcJ8CGwsS/kv6yUg==", "pdf.worker.min.mjs": "sha512-LkP/Nl1ZM0kBlm2mLvBeAea2ARsIkbvJ/uXCI3P7K3ofDmlRYnnahPvHLQWZd5p40VSrhtgdfmZ76mpAUHwsSQ==" };
let pdfLib;
function loadPdfLib() {
  pdfLib ??= (async () => {
    const get = async name => {
      const r = await fetch(PDF_BASE + name, { integrity: PDF_FILES[name] });
      if (!r.ok) throw new TypeError("PDF reader unavailable");
      return URL.createObjectURL(new Blob([await r.text()], { type: "text/javascript" }));
    };
    const [main, worker] = await Promise.all(Object.keys(PDF_FILES).map(get));
    const lib = await import(main);
    lib.GlobalWorkerOptions.workerPort = new Worker(worker, { type: "module" });
    return lib;
  })().catch(e => { pdfLib = null; throw e; });
  return pdfLib;
}

async function openPdf(blob) {
  const lib = await loadPdfLib();
  const doc = await lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise;
  return {
    kind: "pdf", pages: doc.numPages, close: () => doc.destroy(),
    async contents() {
      const out = [];
      const walk = async (items, depth) => {
        for (const i of items || []) {
          try {
            const dest = typeof i.dest === "string" ? await doc.getDestination(i.dest) : i.dest;
            if (dest) out.push({ title: i.title, depth, page: (typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0])) + 1 });
          } catch (e) { console.warn("Skipped a contents entry", e); }
          if (depth < 2) await walk(i.items, depth + 1);
        }
      };
      await walk(await doc.getOutline(), 0);
      return out;
    },
    async text(n) { return reflow((await (await doc.getPage(n)).getTextContent()).items); },
    async draw(n, width, stale) {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width }), sharp = Math.min(2, devicePixelRatio || 1);
      const canvas = el("canvas", { width: Math.round(viewport.width * sharp), height: Math.round(viewport.height * sharp) });
      canvas.setAttribute("aria-hidden", "true");
      await page.render({ canvasContext: canvas.getContext("2d"), viewport, transform: [sharp, 0, 0, sharp, 0, 0] }).promise;
      if (stale()) return null;
      const layer = el("div", { className: "textLayer" }), box = el("div", { className: "sheetpage" }, canvas, layer);
      box.style.width = `${viewport.width}px`; box.style.height = `${viewport.height}px`;
      layer.style.setProperty("--scale-factor", viewport.scale);
      await new lib.TextLayer({ textContentSource: await page.getTextContent(), container: layer, viewport }).render();
      return box;
    },
  };
}

// Turns the fixed lines of a PDF page into paragraphs that fit any screen.
function reflow(items) {
  const lines = [];
  let line = null;
  for (const i of items) {
    if (typeof i.str !== "string") continue;
    if (!line && i.str.trim()) line = { text: "", x: i.transform[4], y: i.transform[5], h: Math.abs(i.transform[3]) || i.height || 10 };
    if (line) line.text += i.str;
    if (i.hasEOL && line) { lines.push(line); line = null; }
  }
  if (line) lines.push(line);
  const good = lines.filter((l, i) => l.text.trim() && !((i === 0 || i === lines.length - 1) && /^\s*[\divxlc]+\s*$/i.test(l.text)));
  if (!good.length) return [];
  const mid = a => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const h = mid(good.map(l => l.h)), left = mid(good.map(l => l.x));
  const gaps = good.slice(1).map((l, i) => good[i].y - l.y).filter(g => g > 0), gap = gaps.length ? mid(gaps) : h * 1.3;
  const out = [];
  good.forEach((l, i) => {
    const prev = good[i - 1], head = l.h > h * 1.2, last = out[out.length - 1];
    const fresh = !prev || head !== last.head || prev.y - l.y > gap * 1.45 || l.y > prev.y + h || (l.x > left + h * 0.7 && Math.abs(l.x - prev.x) > h * 0.7);
    const t = l.text.replace(/\s+/g, " ").trim();
    if (fresh) out.push({ head, text: t });
    else last.text = /[a-z]-$/.test(last.text) && /^[a-z]/.test(t) ? last.text.slice(0, -1) + t : `${last.text} ${t}`;
  });
  return out.map(p => el(p.head ? "h3" : "p", {}, p.text));
}

// ---------- EPUB ----------
async function unzip(blob) {
  const buf = await blob.arrayBuffer(), v = new DataView(buf), names = new TextDecoder();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This isn't a readable EPUB");
  const map = new Map();
  for (let i = 0, p = v.getUint32(end + 16, true), n = v.getUint16(end + 10, true); i < n; i++) {
    const len = v.getUint16(p + 28, true);
    map.set(names.decode(new Uint8Array(buf, p + 46, len)), { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return {
    has: name => map.has(name),
    async read(name, type = "") {
      const f = map.get(name);
      if (!f) throw new Error(`Missing from the book: ${name}`);
      const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
      const raw = new Blob([new Uint8Array(buf, start, f.size)]);
      const bytes = f.how === 0 ? raw : await new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
      return new Blob([bytes], { type });
    },
  };
}
const resolve = (base, href) => {
  const u = new URL(href, "http://book/" + base.split("/").map(encodeURIComponent).join("/"));
  return { path: decodeURIComponent(u.pathname.slice(1)), id: decodeURIComponent(u.hash.slice(1)), inside: u.host === "book" };
};
function parse(text, strict) {
  const p = new DOMParser(), x = p.parseFromString(text, strict ? "application/xml" : "application/xhtml+xml");
  return x.querySelector("parsererror") && !strict ? p.parseFromString(text, "text/html") : x;
}
const all = (node, name) => [...node.getElementsByTagNameNS("*", name)];

const BLOCKS = "p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,dt,dd,figcaption,tr,div,section,article,aside,table,ul,ol,figure";
const INLINE = new Set(["em", "strong", "i", "b", "sup", "sub", "br", "code", "small", "cite"]);
const SKIP = new Set(["script", "style", "head", "title", "iframe", "object", "embed", "form", "input", "button", "template", "math"]);
const PAGE_CHARS = 1800; // An EPUB has no fixed pages, so this keeps the numbers equal on every device.

// Rebuilds a chapter from plain text and a few safe tags. Nothing from the file is inserted as markup.
function chapter(doc, path, emit) {
  const pic = n => {
    const src = n.getAttribute("src") || n.getAttribute("href") || n.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (!src || /^data:/i.test(src)) return null;
    const to = resolve(path, src);
    if (!to.inside) return null;
    const img = el("img", { alt: n.getAttribute("alt") || "" });
    img.dataset.file = to.path;
    return img;
  };
  const inline = n => {
    if (n.nodeType === 3) return [n.data];
    if (n.nodeType !== 1) return [];
    const tag = n.localName.toLowerCase();
    if (SKIP.has(tag)) return [];
    if (tag === "img" || tag === "image") { const i = pic(n); return i ? [i] : []; }
    const kids = [...n.childNodes].flatMap(inline);
    return INLINE.has(tag) ? [el(tag, {}, ...kids)] : kids;
  };
  const put = (tag, kids, ids) => {
    const block = el(tag, {}, ...kids), size = block.textContent.trim().length;
    if (size || block.querySelector("img")) emit(block, size || 500, ids);
    else return ids;
    return [];
  };
  let waiting = [];
  const walk = (n, quote) => {
    let loose = [];
    const flush = () => { if (loose.length) { waiting = put(quote ? "blockquote" : "p", loose, waiting); loose = []; } };
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) { loose.push(...inline(c)); continue; }
      const tag = c.localName.toLowerCase();
      if (SKIP.has(tag)) continue;
      if (c.id) waiting.push(c.id);
      if (!c.matches(BLOCKS) && !c.querySelector(BLOCKS)) { loose.push(...inline(c)); continue; }
      flush();
      for (const d of c.querySelectorAll("[id]")) if (!c.querySelector(BLOCKS)) waiting.push(d.id);
      if (tag === "tr") waiting = put("p", [...c.children].flatMap((cell, i) => [i ? " | " : "", ...inline(cell)]), waiting);
      else if (c.querySelector(BLOCKS)) walk(c, quote || tag === "blockquote");
      else {
        const as = /^h[1-6]$/.test(tag) ? (tag < "h3" ? "h2" : "h3") : tag === "pre" ? "pre" : quote || tag === "blockquote" ? "blockquote" : "p";
        waiting = put(as, tag === "li" ? ["• ", ...inline(c)] : inline(c), waiting);
      }
    }
    flush();
  };
  walk(doc.body || all(doc, "body")[0] || doc.documentElement, false);
}

async function openEpub(blob) {
  const zip = await unzip(blob), read = async p => (await zip.read(p)).text();
  const opfPath = all(parse(await read("META-INF/container.xml"), true), "rootfile")[0].getAttribute("full-path");
  const opf = parse(await read(opfPath), true);
  const items = new Map(all(opf, "item").map(i => [i.getAttribute("id"), { path: resolve(opfPath, i.getAttribute("href")).path, type: i.getAttribute("media-type") || "", props: i.getAttribute("properties") || "" }]));
  const pages = [], where = new Map(), types = new Map([...items.values()].map(i => [i.path, i.type]));
  for (const ref of all(opf, "itemref")) {
    const item = items.get(ref.getAttribute("idref"));
    if (!item || !zip.has(item.path)) continue;
    let used = Infinity;
    chapter(parse(await read(item.path)), item.path, (block, size, ids) => {
      if (used && used + size > PAGE_CHARS) { pages.push([]); used = 0; }
      pages[pages.length - 1].push(block);
      used += size;
      if (!where.has(item.path)) where.set(item.path, pages.length);
      for (const id of ids) where.set(`${item.path}#${id}`, pages.length);
    });
  }
  if (!pages.length) throw new Error("No readable text in this EPUB. It may be copy protected");
  let urls = [];
  const clear = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
  return {
    kind: "epub", pages: pages.length, close: clear,
    async contents() {
      const out = [], add = (from, href, title, depth) => {
        const to = resolve(from, href), page = where.get(to.id ? `${to.path}#${to.id}` : to.path) || where.get(to.path);
        if (page && title.trim()) out.push({ title: title.trim(), depth, page });
      };
      const nav = [...items.values()].find(i => /\bnav\b/.test(i.props)), ncx = [...items.values()].find(i => i.type.includes("dtbncx"));
      if (nav) {
        const doc = parse(await read(nav.path)), list = all(doc, "nav")[0];
        for (const a of list ? all(list, "a") : []) {
          let depth = -1;
          for (let p = a.parentElement; p && p !== list; p = p.parentElement) if (p.localName === "ol") depth++;
          add(nav.path, a.getAttribute("href") || "", a.textContent, Math.max(0, depth));
        }
      } else if (ncx) {
        for (const p of all(parse(await read(ncx.path), true), "navPoint")) {
          add(ncx.path, all(p, "content")[0]?.getAttribute("src") || "", all(p, "text")[0]?.textContent || "", p.parentElement.localName === "navPoint" ? 1 : 0);
        }
      }
      return out;
    },
    async text(n) {
      clear();
      const blocks = pages[n - 1].map(b => b.cloneNode(true));
      for (const img of blocks.flatMap(b => [...b.querySelectorAll("img")])) {
        try {
          const url = URL.createObjectURL(await zip.read(img.dataset.file, types.get(img.dataset.file)));
          urls.push(url); img.src = url;
        } catch (e) { console.warn(e); img.remove(); }
      }
      return blocks;
    },
  };
}

const openFile = blob => blob.slice(0, 1024).text().then(t => {
  if (t.includes("%PDF-")) return openPdf(blob);
  if (t.startsWith("PK")) return openEpub(blob);
  throw new Error("Choose a PDF or EPUB file");
});
function explain(e) {
  console.error(e);
  if (e?.name === "PasswordException") return "That PDF needs a password, so it can't open here.";
  if (e?.name === "QuotaExceededError") return "There isn't enough space on this device for that book.";
  if (e instanceof TypeError && pdfLib == null) return "Connect to the internet once so the PDF reader can load.";
  return `${e?.message || "That file wouldn't open"}.`;
}

// ---------- adding a file to a book ----------
async function attach(b, file) {
  say("Opening your book…");
  try {
    const book = await openFile(file), count = book.pages;
    book.close();
    if (b.total && b.total !== count && !confirm(`This file has ${count} pages, but the book was set to ${b.total}. Change it to ${count} and convert your progress to match?`)) return say("Nothing changed.");
    await files("readwrite", s => s.put(file, b.id));
    navigator.storage?.persist?.().catch(() => {});
    fileIds.add(b.id);
    if (opened?.id === b.id) { opened.book.close(); opened = null; }
    if (!b.total) {
      change(b, { total: count });
      editing = true;
    } else if (b.total !== count) {
      const fit = p => Math.min(count - 1, Math.round(p * count / b.total)), now = Date.now();
      for (const s of data.sessions) if (s.book === b.id && !s.deleted) Object.assign(s, { page: fit(s.page), updated: now });
      change(b, { total: count, start: fit(b.start) });
    }
    commit(editing ? "Your book is in. What page are you on?" : "Your book is ready to read here.");
  } catch (e) { say(explain(e)); }
}
async function detach(b) {
  if (!confirm(`Remove the file for ${b.title} from this device? Your progress and lines stay.`)) return;
  try {
    await files("readwrite", s => s.delete(b.id));
    fileIds.delete(b.id);
    if (opened?.id === b.id) { opened.book.close(); opened = null; }
    $("contents").close(); closeReader();
    say("File removed from this device.");
  } catch (e) { say(explain(e)); }
}

// ---------- the reader ----------
const PLACE_KEY = "reading-tracker-place", LOOK_KEY = "reading-tracker-look";
const saved = key => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
let opened, spot = 1, turn = 0, readerTicking, picked = "";
let look = { size: 20, zoom: 1, plain: null, ...saved(LOOK_KEY) };
const plain = () => opened.book.kind === "epub" || (look.plain ?? innerWidth < 720);
const keepLook = () => localStorage.setItem(LOOK_KEY, JSON.stringify(look));

async function openReader(b) {
  try {
    if (opened?.id !== b.id) {
      say("Opening your book…");
      const blob = await files("readonly", s => s.get(b.id));
      if (!blob) { fileIds.delete(b.id); render(); throw new Error("The book file is no longer on this device. Add it again"); }
      const book = await openFile(blob);
      opened?.book.close();
      opened = { id: b.id, book };
    }
  } catch (e) { return say(explain(e)); }
  say("");
  const place = saved(PLACE_KEY)[b.id], last = sessionsOf(data, b.id).pop();
  spot = place && place.at > (last?.at || 0) ? place.page : Math.max(1, pageOf(b));
  $("rTitle").textContent = b.title;
  $("rSlide").max = opened.book.pages;
  $("reader").hidden = false;
  document.body.classList.add("inbook");
  for (const n of document.querySelectorAll(".hero, main, footer")) n.inert = true;
  clearInterval(readerTicking);
  readerTicking = setInterval(readerTick, 1000);
  readerTick(); stayAwake();
  await show(spot);
  $("rScroll").focus();
}
function closeReader() {
  if ($("reader").hidden) return;
  $("reader").hidden = true;
  document.body.classList.remove("inbook");
  for (const n of document.querySelectorAll(".hero, main, footer")) n.inert = false;
  clearInterval(readerTicking);
  lock?.release(); lock = null;
  hidePick(); render(); heroSky.run();
}
async function stayAwake() {
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* the screen may dim */ }
}
function readerTick() {
  const t = timer();
  if (!t) { $("rClock").textContent = ""; dress($("reader"), coloursAt(nowHour())); return; }
  const s = Math.max(0, Math.floor((Date.now() - t.at) / 1000)), left = t.mins * 60 - s;
  $("rClock").textContent = left > 0 ? `${Math.ceil(left / 60)} min left` : `${Math.floor(s / 60)} min read`;
  dress($("reader"), coloursAt(sessionHour()));
}

async function show(n) {
  const mine = ++turn, { book, id } = opened, stale = () => mine !== turn;
  spot = Math.min(book.pages, Math.max(1, n));
  hidePick();
  $("rSlide").value = spot;
  $("rWhere").textContent = `${spot} of ${book.pages}`;
  $("rPrev").disabled = spot === 1; $("rNext").disabled = spot === book.pages;
  $("rMode").hidden = book.kind === "epub";
  $("rMode").textContent = plain() ? "Original page" : "Easy text";
  localStorage.setItem(PLACE_KEY, JSON.stringify({ ...saved(PLACE_KEY), [id]: { page: spot, at: Date.now() } }));
  const box = $("rPage");
  try {
    let kids = plain() ? await book.text(spot) : null;
    if (stale()) return;
    const picture = !kids || (book.kind === "pdf" && !kids.length);
    if (picture) {
      const room = $("rScroll").clientWidth - (innerWidth < 720 ? 0 : 48);
      const page = await book.draw(spot, Math.min(room, 860) * look.zoom, stale);
      if (!page || stale()) return;
      kids = [page];
    }
    box.className = picture ? "picture" : "";
    box.style.fontSize = picture ? "" : `${look.size}px`;
    box.replaceChildren(...kids);
    $("rScroll").scrollTo(0, 0);
  } catch (e) { if (!stale()) box.replaceChildren(el("p", {}, explain(e))); }
}
function resizeText(by) {
  if ($("rPage").className === "picture") look.zoom = Math.min(3, Math.max(1, look.zoom + by * 0.25));
  else look.size = Math.min(34, Math.max(15, look.size + by * 2));
  keepLook(); show(spot);
}

function hidePick() { picked = ""; $("rKeep").hidden = true; }
function pick() {
  if ($("reader").hidden) return;
  const s = getSelection(), text = s.toString().replace(/\s+/g, " ").trim();
  const inside = s.rangeCount && $("rPage").contains(s.getRangeAt(0).commonAncestorContainer);
  if (inside && text.length > 2) { picked = text; $("rKeep").hidden = false; } else hidePick();
}
function keepLine() {
  if (!picked) return;
  const now = Date.now(), text = picked.length > 1000 ? picked.slice(0, 999) + "…" : picked;
  data.sessions.push({ id: newId(), book: opened.id, kind: "line", date: day(), page: spot, note: text, at: now, updated: now });
  lineId = null;
  getSelection().removeAllRanges(); hidePick();
  commit("Kept. You'll find it on your page of lines.");
}

async function showContents() {
  const list = $("rList");
  list.replaceChildren(el("li", {}, "Looking…"));
  $("contents").showModal();
  try {
    const items = await opened.book.contents();
    list.replaceChildren(...(items.length ? items.map(i => {
      const li = el("li", {}, btn(i.title, () => { $("contents").close(); show(i.page); }), el("span", {}, String(i.page)));
      li.style.paddingLeft = `${i.depth * 1.25}rem`;
      return li;
    }) : [el("li", {}, "This file has no contents list. Use the slider to move around.")]));
  } catch (e) { list.replaceChildren(el("li", {}, explain(e))); }
}

function wireReader() {
  files("readonly", s => s.getAllKeys()).then(keys => { keys.forEach(k => fileIds.add(k)); if (keys.length) drawCurrent(); }).catch(console.error);
  $("bookFile").onchange = e => {
    const f = e.target.files[0], b = data.books.find(x => x.status === "reading");
    if (f && b) attach(b, f);
    e.target.value = "";
  };
  $("rBack").onclick = closeReader;
  $("rDone").onclick = () => {
    const t = timer();
    openLog(t ? Math.min(1440, Math.max(1, Math.round((Date.now() - t.at) / 60000))) : "", spot);
  };
  $("rPrev").onclick = () => show(spot - 1);
  $("rNext").onclick = () => show(spot + 1);
  $("rSlide").oninput = e => { $("rWhere").textContent = `${e.target.value} of ${opened.book.pages}`; };
  $("rSlide").onchange = e => show(Number(e.target.value));
  $("rSmall").onclick = () => resizeText(-1);
  $("rLarge").onclick = () => resizeText(1);
  $("rMode").onclick = () => { look.plain = !plain(); keepLook(); show(spot); };
  $("rToc").onclick = showContents;
  $("rRemove").onclick = () => detach(data.books.find(b => b.id === opened.id));
  $("rKeep").onpointerdown = e => e.preventDefault();
  $("rKeep").onclick = keepLine;
  document.addEventListener("selectionchange", pick);
  document.addEventListener("keydown", e => {
    if ($("reader").hidden || document.querySelector("dialog[open]") || e.target.matches("input") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "ArrowRight" && spot < opened.book.pages) show(spot + 1);
    if (e.key === "ArrowLeft" && spot > 1) show(spot - 1);
    if (e.key === "Escape") closeReader();
  });
  let from = null;
  $("rScroll").addEventListener("touchstart", e => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  $("rScroll").addEventListener("touchend", e => {
    if (!from || picked || $("rScroll").scrollWidth > $("rScroll").clientWidth + 2) return;
    const to = e.changedTouches[0], dx = to.clientX - from.clientX, dy = to.clientY - from.clientY;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) show(spot + (dx < 0 ? 1 : -1));
  }, { passive: true });
  let wide = innerWidth;
  addEventListener("resize", () => { if (!$("reader").hidden && innerWidth !== wide && $("rPage").className === "picture") { wide = innerWidth; show(spot); } });
}
