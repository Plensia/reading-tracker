"use strict";
// A book as a place you walk through. Your page is where you stand; the forest grows as you read; the light follows the clock.

const WORLDS = {
  "psychology-of-money": {
    pages: 197, // the edition these chapter pages come from; other lengths are scaled
    places: [
      [7, "The Greatest Show On Earth", "gate", "A gate at the edge of an empty valley. One seed goes into the ground."],
      [14, "No One's Crazy", "houses", "Two neighbours look out at the same valley and see two different ones."],
      [26, "Luck & Risk", "windmill", "Some of the turning is the miller. Some of it is the wind."],
      [36, "Never Enough", "ladder", "A ladder with no top. You're allowed to step off."],
      [43, "Confounding Compounding", "saplings", "Small, small, small. Then suddenly not."],
      [50, "Getting Wealthy vs. Staying Wealthy", "stonehouse", "Not the grandest house. The one still standing after the storm."],
      [60, "Tails, You Win", "stones", "Most stones are only stones. One pays for the whole walk."],
      [70, "Freedom", "cage", "The door was the valuable part."],
      [77, "Man in the Car Paradox", "car", "Everyone looks at the car. Nobody looks at the driver."],
      [80, "Wealth is What You Don't See", "roots", "The best of it is under your feet."],
      [85, "Save Money", "jars", "Water jars, filled on the days nobody was thirsty."],
      [93, "Reasonable > Rational", "bench", "Not the perfect spot. The one where you sleep well."],
      [100, "Surprise!", "meteor", "It fell here one night. It wasn't on anybody's map."],
      [111, "Room for Error", "bridge", "A bridge twice as strong as it needs to be."],
      [120, "You'll Change", "signpost", "You painted these signs years ago. They point somewhere else now."],
      [126, "Nothing's Free", "toll", "The toll is real. So is the road behind it."],
      [133, "You & Me", "tents", "Two camps on two journeys. Don't follow their map."],
      [140, "The Seduction of Pessimism", "storm", "Everyone hears the storm. Nobody hears things growing."],
      [151, "When You'll Believe Anything", "fortune", "Step inside, and hear exactly what you were hoping for."],
      [162, "All Together Now", "fire", "Everyone you met on the way, around one fire."],
      [168, "Confessions", "home", "After all that, a home with the light on."],
      [176, "Postscript", "lookout", "Climb up, look back, and see how the valley got this way."],
    ],
  },
};

const STEP = 120; // how far one page is
const World = (() => {
  const canvas = document.createElement("canvas");
  let g, box, W = 0, H = 0, S = 1, VW = 0, VH = 0, base = 0;
  let book = null, def = null, places = [], total = 1, at = 0, goal = 0, look = null, cam = 0, peek = 0;
  let hour = 12, bucket = -1, sprites = [], milky, puff, raf = 0, last = 0, clock = 0, L = null, dark = 0, pal;
  const still = () => !moving();

  const rnd = (i, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7 + 11.3) * 43758.5453; return v - Math.floor(v); };
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const cache = new Map();
  // the colour of a thing in this light, and paler the further away it is
  function lit(c, far = 0, a = 1) {
    const key = c + far + "," + a;
    let v = cache.get(key);
    if (!v) { v = rgb(blend(hex(c).map((x, i) => Math.min(255, x * L[i])), pal[2], far), a); cache.set(key, v); }
    return v;
  }
  const LIGHT = [[0, .3, .38, .66], [4.8, .32, .38, .66], [6, .84, .68, .74], [7.5, 1.02, .92, .84], [10, 1, 1, .97], [15.5, 1, .99, .93], [17.6, 1.1, .84, .62], [18.6, .92, .6, .56], [19.4, .46, .42, .66], [20.5, .3, .38, .66], [24, .3, .38, .66]];
  function setLight() {
    const i = LIGHT.findIndex(k => k[0] > hour), a = LIGHT[i - 1], b = LIGHT[i], t = (hour - a[0]) / (b[0] - a[0]);
    L = [1, 2, 3].map(n => a[n] + (b[n] - a[n]) * t);
    dark = 1 - Math.max(0, Math.min(1, (L[1] - .4) / .4));
    pal = coloursAt(hour); cache.clear();
  }

  // ---------- painting tools ----------
  const O = (x, y, r, c, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); };
  const B = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const P = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const N = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  function glow(x, y, r, c, a = 1, how = "lighter") {
    if (a <= .01) return;
    const q = g.createRadialGradient(x, y, 0, x, y, r), k = hex(c);
    q.addColorStop(0, rgb(k, .55 * a)); q.addColorStop(.35, rgb(k, .2 * a)); q.addColorStop(1, rgb(k, 0));
    g.globalCompositeOperation = how; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = "source-over";
  }
  const lamp = (x, y, w = 9, h = 12) => { B(x - w / 2, y - h / 2, w, h, dark > .3 ? "#ffd98a" : lit("#7d8fa0")); glow(x, y, 60, "#ffb04a", dark); };
  const flag = (x, y, c) => { const s = Math.sin(clock * 3) * 4; P(lit(c), x, y, x + 24, y + 4 + s, x + 46, y + 2 - s, x + 44, y + 22 - s, x + 22, y + 26 + s, x, y + 22); };
  const house = (x, w, h, wall, roof, right = 1) => {
    B(x, -h, w, h, lit(wall)); P(rgb([10, 14, 40], .16), x + (right ? w * .6 : 0), -h, x + (right ? w : w * .4), -h, x + (right ? w : w * .4), 0, x + (right ? w * .6 : 0), 0);
    P(lit(roof), x - 10, -h + 2, x + w / 2, -h - w * .5, x + w + 10, -h + 2);
  };

  // Every place is drawn standing on the ground at 0, 0.
  const DRAW = {
    gate() { for (const x of [-58, 58]) { B(x - 9, -128, 18, 128, lit("#8a5a3c")); B(x - 9, -128, 6, 128, lit("#b07a50")); O(x, -134, 13, lit("#c9905c")); } P(lit("#6b4028"), -84, -118, 0, -140, 84, -118, 84, -104, 0, -126, -84, -104); lamp(0, -108); if (at < 24) { N(lit("#6fae62"), 3, 128, 0, 128, -14); O(134, -15, 6, lit("#8cd070"), 4); } else tree(0, 0, 150, 4, .1 + 1.25 * (at / total) ** 1.7); },
    houses() { house(-104, 78, 74, "#e6c9a0", "#b0452f"); house(22, 78, 74, "#9fc4c0", "#2f5a6b"); lamp(-65, -44, 22, 22); lamp(48, -50, 10, 30); lamp(76, -50, 10, 30); B(-94, -30, 16, 30, lit("#5a3526")); },
    windmill() { P(lit("#d9c5a2"), -34, 0, -22, -150, 22, -150, 34, 0); P(rgb([10, 14, 40], .16), 6, 0, 4, -150, 22, -150, 34, 0); P(lit("#a3442f"), -28, -148, 0, -182, 28, -148); lamp(0, -84); g.save(); g.translate(0, -148); g.rotate(clock * .35); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); N(lit("#5a3a2a"), 4, 0, 0, 0, -104); P(lit("#f1e6cc"), 2, -24, 24, -28, 24, -102, 2, -102); } g.restore(); O(0, -148, 7, lit("#5a3a2a")); },
    ladder() { const t = -330; N(lit("#a8733f"), 6, -20, 0, -9, t); N(lit("#a8733f"), 6, 22, 0, 9, t); for (let i = 1; i < 15; i++) { const y = -i * 22, w = 20 - i * .75; N(lit("#c98f55"), 4, -w, y, w, y); } g.drawImage(puff, -95, t - 60, 190, 100); g.drawImage(puff, -45, t - 50, 170, 84); },
    saplings() { [[-120, .16], [-86, .24], [-44, .38], [14, .62], [104, 1.05]].forEach(([x, s], i) => tree(i % 3, 0, x, 4, s)); },
    stonehouse() { house(-70, 140, 84, "#a7a59c", "#4d5560"); for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) B(-66 + x * 27 + (y % 2) * 8, -80 + y * 20, 20, 13, lit(rnd(x, y) > .5 ? "#94928a" : "#bab7ac")); lamp(-28, -42, 20, 20); lamp(36, -42, 20, 20); B(-9, -46, 22, 46, lit("#6b4028")); B(30, -150, 18, 46, lit("#8b8880")); smoke(39, -154); },
    stones() { for (let i = 0; i < 15; i++) { const x = -150 + i * 21, r = 8 + rnd(i, 4) * 11; if (i !== 9) { O(x, -r * .4, r, lit("#8d9298"), r * .75); O(x - r * .25, -r * .65, r * .5, lit("#b2b7bb"), r * .3); } } O(39, -12, 21, "#f0ac2e", 17); O(33, -20, 10, "#ffe08a", 6); glow(39, -14, 90, "#ffc23d", .5 + .2 * Math.sin(clock * 2)); },
    cage() { N(lit("#6b4028"), 7, 0, 0, 0, -196, 62, -196); N(lit("#c9a35a"), 2, 56, -196, 56, -172); for (let i = 0; i < 7; i++) { g.strokeStyle = lit("#e0b860"); g.lineWidth = 3; g.beginPath(); g.moveTo(56, -172); g.quadraticCurveTo(56 + (i - 3) * 15, -166, 56 + (i - 3) * 11, -98); g.stroke(); } B(20, -100, 72, 7, lit("#c08d3c")); P(lit("#e0b860"), 92, -150, 128, -158, 128, -106, 92, -98); for (let i = 0; i < 3; i++) bird(150 + i * 46 + Math.sin(clock * .6 + i) * 16, -210 - i * 34 + Math.cos(clock * .8 + i) * 10, 9, i, "#e8523a"); },
    car() { O(0, -2, 92, rgb([10, 12, 30], .25), 8); g.fillStyle = lit("#d8301f"); g.beginPath(); g.moveTo(-88, -14); g.quadraticCurveTo(-88, -36, -58, -39); g.quadraticCurveTo(-34, -66, -4, -66); g.quadraticCurveTo(26, -66, 44, -40); g.quadraticCurveTo(86, -37, 88, -14); g.closePath(); g.fill(); P(lit("#b9dfe8"), -44, -40, -26, -58, -4, -60, -4, -40); P(lit("#9accd8"), 2, -40, 2, -60, 18, -57, 34, -40); B(-86, -24, 172, 3, lit("#ff8a70")); for (const x of [-52, 52]) { O(x, -13, 16, lit("#1d1d26")); O(x, -13, 7, lit("#cfd4da")); } O(84, -27, 5, "#fff2c0"); glow(96, -26, 90, "#ffe9a8", dark); },
    roots() { tree(0, 0, 0, 3, .42); g.lineCap = "round"; for (let i = 0; i < 9; i++) { const d = (i - 4) * 27; g.strokeStyle = `rgba(255,205,96,${.75 + .2 * Math.sin(clock * 1.5 + i)})`; g.lineWidth = 5 - Math.abs(i - 4) * .7; g.beginPath(); g.moveTo(0, 4); g.bezierCurveTo(d * .3, 34, d * .5, 36, d, 72 + rnd(i, 3) * 34); g.stroke(); O(d, 74 + rnd(i, 3) * 34, 5, "#ffe08a"); } glow(0, 62, 170, "#ffb52e", .75); },
    jars() { [[-78, 1], [-28, 1.25], [30, .95], [76, 1.15]].forEach(([x, s], i) => { O(x, -28 * s, 24 * s, lit(["#b8603a", "#c97a48", "#9c4c30", "#d08a58"][i]), 28 * s); O(x - 8 * s, -36 * s, 7 * s, lit("#eab98c"), 12 * s); B(x - 10 * s, -62 * s, 20 * s, 12 * s, lit("#a8573a")); O(x, -62 * s, 13 * s, lit("#e2a877"), 4 * s); O(x, -62 * s, 9 * s, lit("#57b4cc"), 2.6 * s); }); },
    bench() { tree(2, 0, -56, 0, .95); B(20, -34, 104, 7, lit("#b07a45")); B(20, -62, 104, 6, lit("#c48b52")); B(20, -50, 104, 6, lit("#b07a45")); for (const x of [28, 112]) B(x, -62, 6, 62, lit("#5a3a2a")); B(88, -44, 11, 10, lit("#f4efe2")); if (!still()) smoke(93, -46, .4); lamp(4, -96, 11, 15); N(lit("#5a3a2a"), 3, 4, -122, 4, -104); },
    meteor() { O(0, 2, 118, lit("#4a3a30"), 13); O(0, 0, 90, lit("#2f2724"), 8); O(0, -36, 48, lit("#4b4654"), 42); O(-15, -50, 23, lit("#6d6678"), 16); for (const [x, y, r] of [[14, -30, 9], [-20, -24, 6], [22, -56, 6]]) O(x, y, r, lit("#35313f")); N("#ff8a4a", 3, -32, -20, -10, -34, 2, -22, 26, -40); glow(0, -34, 130, "#ff6a3a", .35 + .15 * Math.sin(clock * 2.2)); },
    bridge() { g.fillStyle = lit("#3d8ba3"); g.beginPath(); g.ellipse(0, 24, 118, 32, 0, 0, 7); g.fill(); for (let i = 0; i < 6; i++) B(-70 + rnd(i, 8) * 110, 12 + i * 6, 30, 2, lit("#a9dde6")); g.strokeStyle = lit("#8a8f98"); g.lineWidth = 22; g.lineCap = "butt"; g.beginPath(); g.arc(0, 94, 138, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); g.strokeStyle = lit("#b9bdc4"); g.lineWidth = 6; g.beginPath(); g.arc(0, 94, 152, Math.PI * 1.19, Math.PI * 1.81); g.stroke(); for (let i = -4; i <= 4; i++) { const a = -Math.PI / 2 + i * .21, x = Math.cos(a) * 152, y = 94 + Math.sin(a) * 152; N(lit("#d5d8dc"), 6, x, y, x, y - 28); } lamp(-90, -58); lamp(90, -58); },
    signpost() { B(-6, -190, 12, 190, lit("#7a4d32")); [[-172, 1, "#e2583c"], [-140, -1, "#f2b63c"], [-108, 1, "#3d9c92"], [-76, -1, "#f3ead6"]].forEach(([y, d, c]) => { P(lit(c), -14 * d, y, 74 * d, y, 92 * d, y + 12, 74 * d, y + 24, -14 * d, y + 24); B(d > 0 ? 6 : -58, y + 10, 52, 4, rgb([20, 16, 30], .3)); }); lamp(0, -202, 11, 13); },
    toll() { house(-112, 66, 78, "#f0dfc0", "#c2452e"); lamp(-79, -46, 26, 22); B(-34, -66, 12, 66, lit("#3c4350")); g.save(); g.translate(-28, -56); g.rotate(-.5); for (let i = 0; i < 8; i++) B(i * 19, -5, 19, 10, lit(i % 2 ? "#f7f1e4" : "#d8301f")); g.restore(); O(-28, -56, 9, lit("#ffc145")); },
    tents() { const t = (x, w, a, b) => { P(lit(a), x - w, 0, x, -w * 1.15, x + w * .35, 0); P(lit(b), x + w * .35, 0, x, -w * 1.15, x + w, 0); P(dark > .3 ? "#ffcf7a" : lit("#3a2a30"), x - w * .3, 0, x - w * .04, -w * .72, x + w * .2, 0); glow(x - 6, -20, 90, "#ffae48", dark); }; t(-82, 74, "#e8623f", "#b8432c"); t(88, 62, "#4aa9b5", "#2c7f8e"); flag(-82, -108, "#ffc145"); N(lit("#5a3a2a"), 3, -82, -84, -82, -108); flag(88, -96, "#f6d0de"); N(lit("#5a3a2a"), 3, 88, -71, 88, -96); },
    storm() { for (let i = 0; i < 26; i++) { const x = -132 + i * 10.5, h = 18 + rnd(i, 5) * 26; N(lit("#4f9a5a"), 2.5, x, 2, x + Math.sin(clock + i) * 2, -h); O(x + Math.sin(clock + i) * 2, -h, 6, lit(["#ff7a5c", "#ffc145", "#f58fc0", "#fff2dc"][i % 4])); } if (!still()) for (let i = 0; i < 30; i++) { const x = -96 + rnd(i, 2) * 200, y = (rnd(i, 3) * 150 + clock * 260) % 150; N(rgb([170, 200, 230], .5), 1.5, x, -206 + y, x - 4, -190 + y); } for (const [x, y, r] of [[-74, -212, 36], [-30, -236, 48], [26, -232, 52], [76, -210, 36], [0, -204, 46]]) O(x, y, r, lit("#5b6072")); for (const [x, y, r] of [[-38, -250, 28], [18, -252, 32]]) O(x, y, r, lit("#7d8396")); if (Math.sin(clock * 1.7) > .985) { P("#fff6c0", 4, -190, -18, -140, 0, -142, -14, -96, 24, -152, 6, -150, 22, -190); glow(0, -150, 260, "#dfe6ff", 1); } },
    fortune() { for (let i = 0; i < 8; i++) { const a = -84 + i * 21; P(lit(i % 2 ? "#f6e6c4" : "#6a3a9a"), a, 0, a * .72, -92, (a + 21) * .72, -92, a + 21, 0); P(lit(i % 2 ? "#ffc145" : "#8a4fc0"), a * .72 - (a < 0 ? 4 : 0), -92, 0, -168, (a + 21) * .72 + (a >= 0 ? 4 : 0), -92); } P(dark > .3 ? "#ffcf7a" : lit("#2a1838"), -22, 0, 0, -70, 22, 0); O(0, -18, 11, "#a9e8ff"); glow(0, -18, 100, "#7fd0ff", .6 + .25 * Math.sin(clock * 1.6)); flag(0, -196, "#ff7657"); N(lit("#5a3a2a"), 3, 0, -166, 0, -196); },
    fire() { for (const [x, c, h] of [[-96, "#c8452f", 40], [-62, "#2f8f9d", 46], [62, "#e0a030", 44], [98, "#7a4fa8", 38]]) { O(x, -h * .42, 14, lit(c), h * .45); O(x, -h - 2, 8, lit("#6b412c")); } N(lit("#5a3a2a"), 9, -24, -2, 22, -12); N(lit("#6b4530"), 9, 24, -2, -22, -12); for (let i = 0; i < 3; i++) { const f = Math.sin(clock * 9 + i * 2) * 5, k = 1 - i * .28; P(["#ff6a2a", "#ffa62e", "#ffe79a"][i], -20 * k, -8, -13 * k, -36 * k, f, -76 * k, 13 * k, -34 * k, 20 * k, -8); } if (!still()) for (let i = 0; i < 12; i++) { const q = (clock * .35 + rnd(i, 6)) % 1; O(Math.sin(q * 9 + i) * 24, -50 - q * 170, 1.8, `rgba(255,190,90,${1 - q})`); } glow(0, -36, 260, "#ff8a30", .45 + dark * .5 + Math.sin(clock * 8) * .04); },
    home() { house(-88, 150, 92, "#f3e2c6", "#a83f2c"); B(28, -166, 22, 44, lit("#8b5a44")); smoke(39, -170); lamp(-52, -54, 26, 28); lamp(28, -54, 26, 28); B(-22, -60, 28, 60, lit("#2f6a6b")); O(0, -30, 2, "#ffc145"); for (let i = 0; i < 11; i++) { if (i > 4 && i < 8) continue; O(-94 + i * 16, -9, 11, lit("#4f8f55")); O(-94 + i * 16, -15, 4, lit(i % 2 ? "#ff7a8a" : "#ffd27a")); } for (let x = 78; x < 150; x += 16) B(x, -30, 7, 30, lit("#f1e8d6")); B(74, -23, 78, 5, lit("#f1e8d6")); },
    lookout() { N(lit("#7a4d32"), 7, -44, 0, -26, -170); N(lit("#7a4d32"), 7, 44, 0, 26, -170); N(lit("#94603f"), 5, -38, -50, 32, -110); N(lit("#94603f"), 5, 38, -50, -32, -110); B(-52, -182, 104, 12, lit("#b07a45")); for (const x of [-46, 0, 46]) B(x - 3, -216, 6, 36, lit("#94603f")); B(-50, -218, 100, 5, lit("#b07a45")); P(lit("#b5452f"), -66, -252, 0, -290, 66, -252); for (const x of [-46, 42]) B(x, -254, 5, 40, lit("#7a4d32")); lamp(0, -238, 11, 14); flag(0, -318, "#ffc145"); N(lit("#5a3a2a"), 3, 0, -288, 0, -318); },
  };
  function smoke(x, y, s = 1) { for (let i = 0; i < 5; i++) { const q = (clock * .14 + i / 5) % 1; O(x + Math.sin(q * 5 + i) * 9 * s + q * 22 * s, y - q * 84 * s, (5 + q * 15) * s, rgb(blend([235, 235, 240].map((v, n) => v * L[n]), pal[1], .3), .4 * (1 - q))); } }
  function bird(x, y, s, i, c) { const f = Math.sin(clock * 7 + i * 1.7) * s * .6; g.strokeStyle = lit(c); g.lineWidth = s * .28; g.lineCap = "round"; g.beginPath(); g.moveTo(x - s, y - f); g.quadraticCurveTo(x - s * .4, y - f * .6 - s * .3, x, y); g.quadraticCurveTo(x + s * .4, y - f * .6 - s * .3, x + s, y - f); g.stroke(); }

  // ---------- trees: painted once for each light, then stamped ----------
  const KIND = [["#2c6240", "#4a8f50", "#8cc462"], ["#24564a", "#3b7f63", "#74b57e"], ["#4c6b2e", "#7a9a3e", "#c2cc62"], ["#5b3b85", "#8a63b8", "#cdaeea"], ["#a5301f", "#dc4f2c", "#ffa052"]];
  function paintTree(kind, far) {
    const c = document.createElement("canvas"); c.width = 300; c.height = 330;
    const old = g; g = c.getContext("2d");
    const [a, b, d] = KIND[kind], wide = kind === 2, tall = kind === 1;
    const rx = wide ? 122 : tall ? 54 : 92, ry = wide ? 48 : tall ? 118 : 82, cy = wide ? 92 : tall ? 142 : 118;
    P(lit("#4a3026", far), 139, 326, 146, 170, 156, 170, 164, 326);
    for (const s of [-1, 1, -.5, .6]) N(lit("#4a3026", far), 6, 150, 222, 150 + s * rx * .62, cy + ry * .34);
    const leaves = (n, col, dx, dy, k, size, seed) => { for (let i = 0; i < n; i++) { const t = rnd(i, seed + kind) * 6.283, r = Math.sqrt(rnd(i, seed + 9 + kind)) * k; O(150 + dx + Math.cos(t) * rx * r, cy + dy + Math.sin(t) * ry * r, size * (.6 + rnd(i, seed + 4) * .7), col); } };
    // dark underneath, light where the sun lands, in brush-sized dabs
    const mix = (p, q, t) => "#" + blend(hex(p), hex(q), t).map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
    leaves(60, lit(a, far), 0, 8, .9, 22, 1);
    leaves(150, lit(mix(a, b, .5), far), -3, 0, .97, 9, 2);
    leaves(170, lit(b, far), -7, -9, .9, 7.5, 3);
    leaves(150, lit(mix(b, d, .5), far), -13, -20, .78, 6, 5);
    leaves(110, lit(d, far), -20, -30, .62, 4.6, 6);
    g = old;
    return c;
  }
  const FAR = [0, .3, .58];
  function tree(kind, layer, x, y, s, sway = 0) {
    if (s <= .02) return;
    g.save(); g.translate(x, y); g.transform(1, 0, sway, 1, 0, 0);
    g.drawImage(sprites[layer][kind], -150 * s, -326 * s, 300 * s, 330 * s);
    g.restore();
  }
  function repaint() {
    setLight();
    sprites = FAR.map(f => KIND.map((_, k) => paintTree(k, f)));
    puff = document.createElement("canvas"); puff.width = puff.height = 128;
    const c = puff.getContext("2d"), q = c.createRadialGradient(64, 64, 0, 64, 64, 64), k = blend(pal[2], pal[1], .4);
    q.addColorStop(0, rgb(k, .8)); q.addColorStop(.5, rgb(k, .42)); q.addColorStop(1, rgb(k, 0));
    c.fillStyle = q; c.fillRect(0, 0, 128, 128);
    dress(document.documentElement, pal);
    document.querySelector("meta[name=theme-color]").content = rgb(pal[3]);
  }
  function paintMilky() {
    milky = document.createElement("canvas"); milky.width = 1500; milky.height = 700;
    const old = g; g = milky.getContext("2d");
    for (let i = 0; i < 90; i++) { const x = rnd(i, 21) * 1500, y = 350 + (rnd(i, 22) - .5) * 150, r = 70 + rnd(i, 23) * 120; glow(x, y, r, ["#6a78d8", "#a678c8", "#d8a088", "#5a90d0"][i % 4], .22); }
    for (let i = 0; i < 5200; i++) { const band = i % 4, u = (rnd(i, 25) + rnd(i, 26) + rnd(i, 27)) / 3 - .5, y = band ? 350 + u * 420 : rnd(i, 28) * 700; O(rnd(i, 24) * 1500, y, .35 + rnd(i, 29) ** 9 * 2.2, `rgba(255,${235 + rnd(i, 30) * 20 | 0},${215 + rnd(i, 31) * 40 | 0},${.25 + rnd(i, 32) * .7})`); }
    g = old;
  }

  // ---------- the valley ----------
  const ground = x => base + Math.sin(x / 310) * 15 + Math.sin(x / 127 + 2) * 6;
  const ridge = (x, y, a, k) => y + Math.sin(x / k) * a + Math.sin(x / k * 2.7 + 1.3) * a * .4 + Math.sin(x / k * 6.1 + 4) * a * .1;
  function land(f, colour, edge) {
    g.fillStyle = colour; g.beginPath(); g.moveTo(0, VH);
    for (let x = 0; x <= VW + 16; x += 16) g.lineTo(x, f(x));
    g.lineTo(VW + 16, VH); g.closePath(); g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= VW + 16; x += 16) g.lineTo(x, f(x)); g.stroke(); }
  }
  // Compounding: most trees arrive late, however evenly the pages go by.
  const born = u => Math.log(1 + u * 19.1) / 3;
  const grown = (i, seed, p) => { const b = born(rnd(i, seed)); return p < b ? 0 : clamp((p - b) * 7 + .16) ** .75; };
  const kindOf = (i, seed) => { const r = rnd(i, seed + 40); return r > .95 ? 4 : r > .89 ? 3 : Math.floor(r * 3.37); };

  function grove(layer, par, gap, size, seed, floor, p) {
    const c = cam * par, from = Math.floor((c - 200) / gap), to = Math.ceil((c + VW + 200) / gap);
    for (let i = from; i <= to; i++) {
      const X = (i + rnd(i, seed + 1) * .8) * gap, s = grown(i, seed, p);
      if (!s || (par === 1 && places.some(q => Math.abs(q.x - X) < 175))) continue;
      const x = X - c;
      tree(kindOf(i, seed), layer, x, floor(x) + 5, size * (.72 + rnd(i, seed + 2) * .56) * s, still() ? 0 : Math.sin(clock * .9 + i) * .012);
    }
  }

  function draw() {
    const k = canvas.width / W;
    g.setTransform(k * S, 0, 0, k * S, 0, 0);
    const p = clamp(at / total), far = far => rgb(blend([64, 104, 96].map((v, i) => v * L[i]), pal[2], far));
    let q = g.createLinearGradient(0, 0, 0, base);
    q.addColorStop(0, rgb(pal[0])); q.addColorStop(.55, rgb(pal[1])); q.addColorStop(1, rgb(pal[2]));
    g.fillStyle = q; g.fillRect(0, 0, VW, VH);

    const stars = clamp((dark - .35) / .6);
    if (stars > 0) {
      g.globalAlpha = stars; g.save(); g.translate(VW * .56, base * .42); g.rotate(-.42 + (hour > 12 ? hour - 24 : hour) * .02);
      const m = Math.max(VW, base) * 1.25; g.drawImage(milky, -m / 2, -m * .28, m, m * .56); g.restore(); g.globalAlpha = 1;
      for (let i = 0; i < 26; i++) O(rnd(i, 50) * VW, rnd(i, 51) * base * .7, 1.1 + rnd(i, 52), `rgba(255,255,255,${stars * (.35 + .5 * Math.abs(Math.sin(clock * .8 + i)))})`);
    }
    const day = (hour - 5.8) / 13.1, night = ((hour - 18.6 + 24) % 24) / 11.6, arc = t => [VW * (.3 + t * .64), base - 40 - Math.sin(clamp(t) * Math.PI) * base * .72];
    if (day > -.04 && day < 1.04) { const [x, y] = arc(day), low = 1 - Math.sin(clamp(day) * Math.PI); glow(x, y, 380, low > .5 ? "#ffe0a0" : "#fffbe6", 1.3, "source-over"); O(x, y, 40, low > .5 ? "#ffe2a4" : "#fffbe4"); }
    if (night > 0 && night < 1 && dark > .1) {
      const [x, y] = arc(night), age = ((Date.now() - 947182440000) / 2551442877 % 1 + 1) % 1, r = 30, side = age < .5 ? 1 : -1, w = Math.cos(age * Math.PI * 2);
      glow(x, y, 240, "#b8c8ff", dark * (.25 + .6 * Math.sin(age * Math.PI)));
      O(x, y, r, rgb([70, 84, 130], .35 * dark));
      g.fillStyle = rgb([250, 244, 226], dark); g.beginPath(); g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0); g.ellipse(x, y, Math.abs(w) * r, r, 0, Math.PI / 2, -Math.PI / 2, (w > 0) === (side > 0)); g.fill();
    }
    for (let i = 0; i < 7; i++) { const w = 300 + rnd(i, 60) * 360, x = ((rnd(i, 61) * (VW + 900) + clock * (3 + i) - cam * .03) % (VW + 900) + VW + 900) % (VW + 900) - 450, y = base * (.12 + rnd(i, 62) * .42); g.globalAlpha = .75 - dark * .55; for (let j = 0; j < 4; j++) g.drawImage(puff, x + j * w * .2, y - (j % 3) * 13, w * .5, w * .17); g.globalAlpha = 1; }
    if (dark < .5) for (let i = 0; i < 7; i++) { const t = (clock * 14) % (VW * .5 + 400) + VW * .5; g.globalAlpha = clamp((t - VW * .5) / 120); bird(t + i * 25 - Math.abs(i - 3) * 7, base * .33 + Math.abs(i - 3) * 13 + Math.sin(clock + i) * 3, 9, i, "#34404a"); g.globalAlpha = 1; }

    const m1 = x => ridge(x + cam * .05, base - 175, 62, 260), m2 = x => ridge(x + cam * .12 + 900, base - 112, 34, 210), h2 = x => ridge(x + cam * .3 + 300, base - 62, 22, 240), h1 = x => ridge(x + cam * .58 + 80, base - 24, 13, 200);
    const earth = clamp(p * 1.5), soil = (a, b, d) => rgb(blend(blend(hex(a), hex(b), earth).map((v, i) => v * L[i]), pal[2], d));
    land(m1, far(.74)); land(m2, far(.55));
    land(h2, soil("#a88a72", "#5f9468", .36)); grove(2, .3, 19, .24, 3, h2, p);
    land(h1, soil("#a07a5c", "#4f8a55", .16)); grove(1, .58, 34, .42, 5, h1, p);
    const here = x => ground(x + cam);
    grove(0, 1, 52, .64, 7, x => here(x) - 6, p);
    land(here, soil("#8a6248", "#3f7446", 0), soil("#b58a62", "#7fb35c", 0));

    // the path, then the places on it
    g.strokeStyle = lit("#e2c492"); g.lineWidth = 15; g.lineCap = "round"; g.beginPath(); for (let x = -20; x <= VW + 20; x += 16) g.lineTo(x, here(x) + 21); g.stroke();
    g.strokeStyle = lit("#c9a572"); g.lineWidth = 3; g.beginPath(); for (let x = -20; x <= VW + 20; x += 16) g.lineTo(x, here(x) + 28); g.stroke();
    for (const o of places) { const x = o.x - cam; if (x < -340 || x > VW + 340) continue; g.save(); g.translate(x, here(x) + 6); DRAW[o.art](); g.restore(); if (o.lines.length) { const y = here(x) - 262 + Math.sin(clock * 1.4) * 5; P("#fff6e0", x - 13, y - 9, x, y - 5, x + 13, y - 9, x + 13, y + 9, x, y + 13, x - 13, y + 9); glow(x, y, 50, "#ffd070", .8); } }
    walker(at * STEP - cam, p);

    for (let i = Math.floor(cam * 1.0 / 26) - 1; i < (cam + VW) / 26 + 1; i++) { if (rnd(i, 70) > .22 + earth * .7) continue; const x = i * 26 + rnd(i, 71) * 20 - cam, y = here(x) + 40 + rnd(i, 72) * 80, s = 9 + rnd(i, 73) * 15, w = still() ? 0 : Math.sin(clock * 1.3 + i) * 2.5; for (const d of [-6, 0, 6]) N(lit(i % 3 ? "#5f9f55" : "#87bb5c"), 2.4, x, y, x + d + w, y - s + Math.abs(d)); if (rnd(i, 74) < earth * .4) O(x + w, y - s - 2, 4.2, lit(["#ffd166", "#ff8a70", "#fff3e0", "#d8a6f0"][i & 3])); }

    // what you haven't read is still in the mist
    const start = at * STEP - cam + 150;
    if (p < 1) for (let i = Math.floor((start + cam) / 62); i < (cam + VW + 260) / 62; i++) { const x = i * 62 - cam, a = clamp((x - start) / 520); if (a <= 0) continue; for (let j = 0; j < 4; j++) { g.globalAlpha = a * .85; const w = 300 + rnd(i, 80 + j) * 200; g.drawImage(puff, x - w / 2 + Math.sin(clock * .2 + i + j) * 18, base - 225 + j * 78 - w * .22 + rnd(i, 85 + j) * 40, w, w * .62); } g.globalAlpha = 1; }
    if (dark > .3 && !still()) for (let i = 0; i < 12 + p * 44; i++) { const x = ((rnd(i, 90) * (VW + 200) + Math.sin(clock * .5 + i) * 34 - cam) % (VW + 200) + VW + 200) % (VW + 200) - 100, y = base - 14 - rnd(i, 91) * 150 + Math.cos(clock * .7 + i * 2) * 16, a = dark * Math.max(0, Math.sin(clock * 1.3 + i * 2.4)); glow(x, y, 14, "#e6ff7a", a); O(x, y, 1.7, `rgba(250,255,190,${a})`); }
  }

  function walker(x, p) {
    const going = Math.abs(goal - at) > .01, step = going ? clock * 9 : 0, y = ground(x + cam) + 20 - Math.abs(Math.sin(step)) * 3, back = goal < at - .01 ? -1 : 1;
    glow(x + 17, y - 30, 150, "#ffb04a", dark * .95);
    O(x, ground(x + cam) + 21, 18, "rgba(10,12,30,.28)", 4);
    g.save(); g.translate(x, y); g.scale(back * 1.12, 1.12);
    const s = Math.sin(step) * 9;
    N(lit("#22304a"), 6, 0, -22, -s * .6, -10, -s, 0); N(lit("#2d4060"), 6, 0, -22, s * .6, -10, s, 0);
    O(-11, -40, 9, lit("#2f7f78"), 13); // the bag
    P(lit("#e2553a"), -10, -20, -10, -44, -4, -53, 5, -53, 11, -42, 11, -20); P(lit("#b83c28"), 4, -20, 5, -53, 11, -42, 11, -20);
    N(lit("#ffc145"), 5, -5, -51, 7, -50); N(lit("#ffc145"), 4, -6, -50, -16, -46 + Math.sin(clock * 3) * 3);
    O(1, -61, 8.6, lit("#7a4a32")); O(-1, -66, 9, lit("#1c1720"), 6.5); O(-7, -61, 4, lit("#1c1720"), 6);
    N(lit("#e2553a"), 5, 5, -45, 13, -36 + Math.sin(step) * 2, 18, -38);
    B(14, -36, 9, 13, dark > .2 ? "#ffe09a" : lit("#d9a441")); N(lit("#5a3a2a"), 2, 18, -40, 18, -36);
    g.restore();
  }

  // ---------- moving through it ----------
  const spot = () => VW * (W < 720 ? .42 : .6);
  const home = () => at * STEP - spot();
  function frame(now) {
    raf = 0;
    if (!def) return;
    const busy = document.querySelector("dialog[open]"), want = playing ? HOURS[playing] : nowHour(), quiet = still();
    const dt = Math.min(.1, (now - last) / 1000 || 0);
    if (dt < .03 && !quiet) return wake();
    last = now; clock += quiet ? 0 : dt;
    const ahead = (want - hour + 24) % 24;
    hour = quiet || (!playing && Math.min(ahead, 24 - ahead) < .1) ? want : ahead > .05 && ahead < 23.5 ? (hour + Math.min(ahead, dt * 3.2)) % 24 : want;
    const b = Math.floor(hour * 6); if (b !== bucket) { bucket = b; repaint(); }
    if (!busy) { const d = goal - at; at = quiet || Math.abs(d) < .004 ? goal : at + Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(.55, Math.min(9, Math.abs(d) * .45))); }
    const to = look === null ? home() + peek : look - VW * (W < 720 ? .5 : .68);
    cam += quiet ? to - cam : (to - cam) * Math.min(1, dt * 3.4);
    draw(); caption();
    if (!quiet) wake();
  }
  function wake() { if (def && !raf && seen(box)) raf = requestAnimationFrame(frame); }
  const nearest = page => places.filter(o => o.page <= page + .01).pop();
  let said = "";
  function caption() {
    const o = look === null ? nearest(at) : places.find(q => q.x === look), text = o ? o.title : "The start of the path";
    if (text !== said) $("caption").textContent = said = text;
    $("backToMe").hidden = look === null && Math.abs(peek) < 60;
  }
  function size() {
    if (!def) return;
    W = box.clientWidth; H = innerHeight; S = clamp(W / 1150, .62, 1.25); VW = W / S; VH = box.clientHeight / S; base = (H - (W < 720 ? 150 : 170)) / S;
    const r = Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.5); canvas.width = W * r; canvas.height = box.clientHeight * r;
    if (look === null) cam = home() + peek;
    wake(); if (still()) requestAnimationFrame(frame);
  }
  function visit(o) { look = o.x; peek = 0; showPlace(o); wake(); }
  function back() { look = null; peek = 0; $("place").hidden = true; wake(); }
  function showPlace(o) {
    const met = o.page <= goal + .01;
    $("placeName").textContent = o.title;
    $("placeText").textContent = met ? o.text : `Still in the mist. You arrive on page ${o.real}.`;
    $("placeLines").replaceChildren(...o.lines.map(s => el("blockquote", {}, s.note)));
    $("place").hidden = false;
  }
  return {
    has: b => !!(b && WORLDS[b.id] && b.total),
    show(b, node, page) {
      const fresh = !def || book !== b.id;
      box = node; def = WORLDS[b.id];
      const k = def.pages / b.total; // page to valley distance
      total = def.pages;
      places = def.places.map(([p, title, art, text], i) => ({ page: p, real: Math.max(1, Math.round(p / k)), x: p * STEP, title, art, text, i, lines: [] }));
      for (const s of data.sessions) if (s.book === b.id && s.note && !s.deleted) (places.filter(o => o.page <= s.page * k + .01).pop() || places[0]).lines.push(s);
      goal = clamp(page * k, 0, total);
      document.documentElement.dataset.world = "on";
      if (fresh) {
        book = b.id; look = null; peek = 0; hour = playing ? HOURS[playing] : nowHour(); bucket = -1; at = still() ? goal : Math.max(0, goal - 2.5);
        g = canvas.getContext("2d"); if (!milky) paintMilky();
        box.querySelectorAll("video").forEach(v => v.pause()); delete box.dataset.photo; box.replaceChildren(canvas); size(); cam = home();
      }
      wake(); if (still()) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
    },
    hide() { if (!def) return; def = null; book = null; said = ""; cancelAnimationFrame(raf); raf = 0; canvas.remove(); delete document.documentElement.dataset.world; $("backToMe").hidden = $("place").hidden = true; },
    next() { const o = places.find(q => q.page > goal + .01); return o && { title: o.title, pages: Math.max(1, o.real - Math.round(goal / def.pages * bookTotal())) }; },
    places: () => places, reached: o => o.page <= goal + .01, wake, visit, back, on: () => !!def,
    wire() {
      const hero = document.querySelector(".hero");
      let from = null;
      hero.addEventListener("pointerdown", e => { if (def && e.isPrimary && !e.target.closest("button, a, input, label, summary, details, #place")) from = { x: e.clientX, y: e.clientY, cam, moved: false }; });
      addEventListener("pointermove", e => {
        if (!from || !e.isPrimary) return;
        const d = e.clientX - from.x;
        if (!from.moved && Math.abs(d) < 8) return;
        if (!from.moved) { from.moved = true; look = null; $("place").hidden = true; }
        const low = -spot(), high = home() + 420;
        cam = clamp(from.cam - d / S * 1.6, low, Math.max(low, high)); peek = cam - home(); wake(); if (still()) requestAnimationFrame(frame);
      });
      addEventListener("pointerup", e => {
        const f = from; from = null;
        if (!f || f.moved || !def) return;
        const x = e.clientX / S + cam, o = places.find(q => Math.abs(q.x - x) < 125);
        if (o && (e.clientY / S) > base - 330) visit(o);
      });
      addEventListener("pointercancel", () => from = null);
      addEventListener("resize", size);
      $("backToMe").onclick = back;
    },
  };
  function bookTotal() { return data.books.find(b => b.id === book)?.total || total; }
})();
