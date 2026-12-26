"use strict";
// A real-time sky over mirror-still water. It follows the clock, and every page read is a light in it.

// hour, sky top, sky middle, horizon, deep water, amount of mist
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
const nightness = h => h < 12 ? 1 - ramp(h, 4.8, 6) : ramp(h, 18.9, 20.3);
const phaseOf = h => h < 5 || h >= 19 ? "night" : h < 8.5 ? "dawn" : h < 16 ? "day" : "golden";
const moonAge = () => ((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 % 29.530588) / 29.530588;
function dice(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const WORLD = `precision highp float;
uniform vec2 R; uniform float T, hz, night, mist, day, full, age, wide; uniform vec3 top, mid, low, deep, sun, sunCol, moon; uniform vec2 aim; uniform sampler2D N;
const float F = 1.2;
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return texture2D(N,(i+f+.5)/256.).g; }
float v3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 a=texture2D(N,(i.xy+vec2(37.,17.)*i.z+f.xy+.5)/256.).yx; return mix(a.x,a.y,f.z); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
float h1(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5); }

float stars(vec2 p, float s, float keep){
  p*=s; vec2 c=floor(p), f=fract(p)-.5; float r=h1(c); if(r<keep) return 0.;
  vec2 o=vec2(h1(c+3.1),h1(c+7.7))-.5; float d=length(f-o*.7), m=(r-keep)/(1.-keep);
  return (smoothstep(.055*(.5+m),0.,d)+.22*m*exp(-d*22.))*(.35+m*m)*(.72+.28*sin(T*(1.+m*2.)+r*90.));
}
vec3 sky(vec3 d){
  float e=max(d.y,0.), k=e*1.75;
  vec3 c=mix(mix(low,mid,smoothstep(0.,.42,k)),top,smoothstep(.36,1.05,k));
  float s=max(dot(d,sun),0.), up=smoothstep(-.12,.04,sun.y);
  c+=sunCol*(pow(s,9.)*.2+pow(s,70.)*.32+pow(s,700.)*.7)*up*(1.-night);
  c+=sunCol*exp(-e*9.)*pow(s,3.)*.34*(1.-night*.6)*smoothstep(-.35,-.02,sun.y);
  c=mix(c,vec3(4.,3.9,3.4),smoothstep(.99935,.99962,s)*up);
  if(night<.98){
    vec2 q=d.xz/(e+.16);
    float a=fbm(q*vec2(.55,1.15)+vec2(T*.008,day)), b=fbm(q*vec2(1.5,2.6)-vec2(T*.013,a*2.));
    float w=smoothstep(.46,.86,a*.72+b*.42)*smoothstep(.015,.2,e);
    vec3 lit=mix(mix(vec3(1.),low,.3),sunCol*1.05,pow(s,2.5)*.65*smoothstep(.55,.05,sun.y));
    c=mix(c,mix(lit,mid*.8,b*.45),w*.62*(1.-night));
  }
  if(night>.02){
    float g=T*.0022; vec2 p=d.xy/(1.+max(d.z,0.)); p=mat2(cos(g),-sin(g),sin(g),cos(g))*p;
    vec2 u=mat2(.60,.80,-.80,.60)*(p-vec2(.2*wide,.24));
    float wob=(fbm(u*3.+4.)-.5)*.16, y=u.y+wob, core=exp(-pow((u.x-.05)*3.,2.));
    float band=exp(-pow(y/(.085+core*.055),2.)), dust=smoothstep(.42,.68,fbm(u*vec2(7.,15.)+2.))*exp(-pow((y+.008)/.06,2.));
    float gas=fbm(u*vec2(9.,12.)+11.);
    vec3 mw=mix(vec3(.36,.46,.95),vec3(1.,.74,.60),clamp(core*1.05+gas*.35-.15,0.,1.))*band*(.12+gas*.95+core*.3)*(1.-dust*.88);
    mw+=vec3(.95,.25,.5)*band*smoothstep(.62,.82,fbm(u*16.+30.))*.4;
    c+=mw*night*night*.62;
    float dim=smoothstep(.0,.22,e);
    c+=(stars(p,42.,.80)*vec3(.95,.97,1.)+stars(p+5.,85.,.72-band*.3)*vec3(.8,.88,1.)*.8+stars(p+9.,17.,.93)*vec3(1.,.9,.78)*1.5)*night*dim;
    float md=dot(d,moon); vec2 m=(d.xy/max(d.z,.01)-moon.xy/moon.z)/.036; float r=length(m);
    c+=vec3(.55,.66,1.)*(pow(max(md,0.),260.)*.32+pow(max(md,0.),26.)*.1)*full*night;
    if(md>0.&&r<1.05){
      vec3 n=vec3(m,-sqrt(max(0.,1.-r*r))); float an=age*6.28318; n.xy=mat2(.45,-.89,.89,.45)*n.xy;
      float l=smoothstep(-.06,.22,dot(n,vec3(sin(an),0.,cos(an)))), sea=smoothstep(.42,.64,fbm(m*2.1+3.));
      vec3 mc=vec3(1.,.97,.89)*(1.02-sea*.32-fbm(m*7.)*.14)*(.72+.28*sqrt(max(0.,1.-r*r)));
      c=mix(c,mix(top*1.5+.02,mc,l),smoothstep(1.03,.97,r)*night);
    }
  }
  return c;
}
float dens(vec3 p){
  float n=v3(p*vec3(.75,1.5,.75))*.55+v3(p*vec3(1.6,2.9,1.6)+4.)*.29+v3(p*3.6+9.)*.16;
  return clamp((n-(.80-mist*.52))*4.2,0.,1.)*smoothstep(.0,.07,p.y)*smoothstep(.66,.12,p.y);
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y+aim*vec2(.018,.01);
  vec3 d=normalize(vec3(uv.x,uv.y-hz,F)), o=vec3(T*.02,1.,T*.11), c;
  if(d.y>-.0004) c=sky(d);
  else{
    float t=o.y/-d.y; vec2 p=(o+d*t).xz; float calm=.030/(1.+t*.20);
    vec2 w=vec2(vn(p*2.1+T*.22)-vn(p*2.1+vec2(9.4,2.)-T*.18),vn(p*1.7+vec2(5.,T*.3))-.5)+.45*vec2(vn(p*6.3-T*.4)-.5,vn(p*6.3+vec2(3.,T*.5))-.5);
    vec3 n=normalize(vec3(w.x*calm,1.,w.y*calm*2.2)), r=reflect(d,n); r.y=abs(r.y);
    float fr=mix(.62,1.,pow(1.-clamp(-d.y,0.,1.),3.));
    c=mix(deep,sky(r),fr*.94);
  }
  if(d.y<.2){
    float a=d.y<0.?.36/-d.y:0., b=d.y<0.?1./-d.y:14.; if(d.y>=0.) b=0.;
    // Above the horizon the camera looks over the mist, so only its soft top shows.
    if(b>0.){
      b=min(b,17.); a=min(a,15.); float st=(b-a)/16., x=a+st*h1(gl_FragCoord.xy+fract(T)); vec4 q=vec4(0.);
      vec3 l=normalize(mix(sun,moon,step(.5,night))+vec3(0.,.12,0.));
      vec3 hi=mix(mix(vec3(1.),sunCol,smoothstep(.6,.05,sun.y)*.55),vec3(.40,.50,.86)*(.35+full*.5),night), lo=mix(mid*.72+low*.12,deep*1.6+.03,night);
      for(int i=0;i<16;i++){
        vec3 p=o+d*x; float e=dens(p);
        if(e>.01){ float s=clamp(.55+(e-dens(p+l*.22))*1.15+p.y*.45,0.,1.); vec3 m=mix(mix(lo,hi,s),low,smoothstep(4.,17.,x)*.8); float k=e*(1.-exp(-st*2.3)); q+=vec4(m*k,k)*(1.-q.a); }
        x+=st; if(q.a>.97) break;
      }
      c=c*(1.-q.a)+q.rgb;
    }
  }
  c=mix(c,mix(low,sky(normalize(vec3(d.x,.012,d.z))),.6),exp(-abs(d.y)*70.)*.75);
  c=mix(c,.8+.2*(1.-exp(-(c-.8)/.2)),step(.8,c));
  c+=(h1(gl_FragCoord.xy+T)-.5)/160.;
  gl_FragColor=vec4(c,1.);
}`;

// Lights change formation with the hour: rising gold, a flock, then a galaxy.
const LIGHTS_V = `attribute vec4 s; attribute float lit;
uniform vec2 R, at; uniform float T, hz, dawn, flock, night, size, flip, px; varying vec4 col; varying float big; uniform vec3 low;
vec2 turn(vec2 p,float a){ return mat2(cos(a),sin(a),-sin(a),cos(a))*p; }
void main(){
  float asp=R.x/R.y, z=T+s.w*3.;
  float r=pow(s.x,.62), arm=floor(s.y*3.)*2.0944, a=arm+r*5.2+(s.z-.5)*(1.5-r)*1.15+(s.w-.5)*.5-T*.05/(r+.25);
  vec2 g=vec2(cos(a),sin(a)*.40)*r*size; g=turn(g,-.42); g.y+=(s.w-.5)*.05*size*(1.-r);
  float u=s.x*6.283, v=acos(2.*s.y-1.); vec3 b=vec3(sin(v)*cos(u),sin(v)*sin(u),cos(v))*(.35+.65*s.z);
  float k=T*.33; b.x+=.55*sin(b.y*2.6+k*1.3)+.25*sin(b.z*4.+k*2.1); b.y+=.42*sin(b.x*2.1-k*1.7)+.2*cos(b.z*3.+k); b.xy=turn(b.xy,sin(k*.5)*.7);
  vec2 f=vec2(b.x*.72,b.y*.40)*size+vec2(sin(k*.6)*.18,cos(k*.45)*.10)*size;
  float up=fract(s.y+T*(.010+s.z*.016)); vec2 m=vec2((s.x-.5)*asp*1.05+sin(z*.5)*.025, hz+.0+up*(.36+s.w*.42))-at;
  float da=dawn, fl=flock, ni=night, sum=da+fl+ni+.001; float st=(s.w-.5)*.5;
  vec2 p=at+(m*da+f*fl+g*ni)/sum;
  if(flip>.5) p.y=2.*hz-p.y+sin(p.x*60.+T*2.)*.0025;
  gl_Position=vec4(p.x*2./asp,p.y*2.,0.,1.);
  float tw=.7+.3*sin(T*(1.2+s.z*2.)+s.w*40.), fade=mix(1.,sin(up*3.1416),da/sum);
  vec3 dayc=mix(vec3(1.),vec3(.10,.10,.26),.92), gold=vec3(1.,.80,.42), cool=mix(vec3(1.,.86,.66),vec3(.62,.76,1.),smoothstep(.1,.75,r));
  col.rgb=(gold*da+dayc*fl+mix(cool,vec3(1.,.93,.72),lit)*ni)/sum;
  col.a=mix(.42,1.,lit)*tw*fade*(flip>.5?.32:1.); big=lit;
  if(flip>.5&&p.y>hz) col.a=0.; if(flip<.5&&p.y<hz) col.a=0.;
  gl_PointSize=px*mix(1.6+s.z*1.6,mix(5.,9.+s.z*7.,(ni+da)/sum),lit)*mix(1.,1.25,da/sum);
}`;
const LIGHTS_F = `precision highp float; varying vec4 col; varying float big; uniform float flock, night, dawn;
void main(){ float d=length(gl_PointCoord-.5)*2.; float solid=flock/(flock+night+dawn+.001);
  float glow=mix(smoothstep(1.,.15,d),exp(-d*d*16.)+.28*exp(-d*3.6)*(1.-d),big), dot_=smoothstep(.75,.45,d);
  float a=mix(glow,dot_*.85,solid)*col.a; if(d>1.) discard; gl_FragColor=vec4(col.rgb*a,a*solid); }`;

class Scene {
  constructor(canvas, opts) {
    this.c = canvas; this.o = opts; this.shown = null; this.ax = this.ay = 0; this.last = 0;
    // The date shapes the clouds, so no two days look the same.
    this.day = (Math.floor(Date.now() / 864e5) % 97) * 1.37;
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener("webglcontextrestored", () => { this.setup(); this.size(); });
    this.setup();
    new ResizeObserver(() => this.size()).observe(canvas);
    document.addEventListener("visibilitychange", () => this.run());
    addEventListener("pointermove", e => { this.tx = e.clientX / innerWidth - 0.5; this.ty = 0.5 - e.clientY / innerHeight; }, { passive: true });
  }
  setup() {
    const gl = this.gl = this.c.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) { this.c.hidden = true; return; } // the plain gradient behind it still follows the clock
    const make = (v, f) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.world = make("attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }", WORLD);
    this.lights = make(LIGHTS_V, LIGHTS_F);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const r = dice(9), px = new Uint8Array(262144), g = Uint8Array.from({ length: 65536 }, () => r() * 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; px[i + 1] = g[y * 256 + x]; px[i] = g[((y + 17) & 255) * 256 + ((x + 37) & 255)]; px[i + 3] = 255; }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.dots = gl.createBuffer(); this.count = -1;
  }
  fill(pages) {
    const gl = this.gl, dust = 1900, n = Math.min(pages, 6000), r = dice(31), a = new Float32Array((dust + n) * 5);
    for (let i = 0; i < dust + n; i++) a.set([r(), r(), r(), r(), i < dust ? 0 : 1], i * 5);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dots); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    this.count = pages; this.total = dust + n;
  }
  size() {
    this.W = this.c.clientWidth; this.H = this.c.clientHeight;
    if (!this.W || !this.H) return;
    const most = Math.sqrt(900000 / (this.W * this.H)); // never shade more than about 0.9 million pixels
    this.d = Math.min(devicePixelRatio || 1, 1.5, most) * (this.detail ?? 1);
    this.c.width = Math.round(this.W * this.d); this.c.height = Math.round(this.H * this.d);
    this.draw(performance.now());
    this.run();
  }
  run() {
    const want = !document.hidden && !this.o.asleep?.() && !!this.W;
    if (want === !!this.on) return;
    this.on = want;
    if (want) requestAnimationFrame(t => { this.last = t; this.frame(t); });
  }
  frame(t) {
    if (!this.on) return;
    if (document.hidden || this.o.asleep?.()) { this.on = false; return; }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches && !this.o.busy?.(), gap = t - this.last;
    if (gap > (still ? 5000 : 30)) {
      if (!still && gap < 400) this.pace = (this.pace ?? 34) * 0.94 + gap * 0.06;
      this.last = t;
      if (this.pace > 50 && (this.detail ?? 1) > 0.4) { this.detail = (this.detail ?? 1) * 0.78; this.pace = 34; this.size(); }
      else this.draw(still ? 20000 : t);
    }
    requestAnimationFrame(n => this.frame(n));
  }
  draw(now) {
    const { gl, W, H } = this, h = wrap(this.o.hour()), { colours, mist } = skyAt(h);
    this.o.paint?.(h, colours);
    if (!gl || !W || !H) return;
    this.ax += ((this.tx || 0) - this.ax) * 0.05; this.ay += ((this.ty || 0) - this.ay) * 0.05;
    const wide = W > 720, asp = W / H, hz = this.o.horizon(wide) - 0.5, night = nightness(h), T = now / 1000 + 40;
    const dir = (u, v) => { const l = Math.hypot(u, v - hz, 1.2); return [u / l, (v - hz) / l, 1.2 / l]; };
    const d = (h - 6.1) / 12.6, high = Math.sin(clamp(d, -0.12, 1.12) * Math.PI), sun = dir((0.1 + d * 0.32) * asp, hz + high * 0.95);
    const warm = clamp(1 - high * 1.5), sunCol = blend([1, 0.95, 0.84], [1, 0.52, 0.24], warm);
    const t = ((h < 12 ? h + 24 : h) - 18.4) / 11.6, moon = dir((0.42 - t * 0.12) * asp, wide ? 0.27 + Math.sin(clamp(t) * Math.PI) * 0.09 : -0.02);
    const age = moonAge(), full = (1 - Math.cos(age * 2 * Math.PI)) / 2;
    gl.viewport(0, 0, this.c.width, this.c.height); gl.disable(gl.BLEND);
    const w = this.world, set = (u, v) => { for (const k in v) if (u[k]) { const x = v[k]; Array.isArray(x) ? gl[`uniform${x.length}fv`](u[k], x) : gl.uniform1f(u[k], x); } };
    const unit = colours.map(c => c.map(v => v / 255));
    gl.useProgram(w.p);
    set(w.u, { R: [this.c.width, this.c.height], T, hz, night, mist: clamp(mist + Math.sin(this.day * 9) * 0.09), day: this.day, full, age, wide: wide ? 1 : 0, top: unit[0], mid: unit[1], low: unit[2], deep: unit[3], sun, sunCol, moon, aim: [this.ax, this.ay] });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.bindAttribLocation(w.p, 0, "a");
    const a = gl.getAttribLocation(w.p, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);

    const pages = this.o.pages(); if (pages !== this.count) this.fill(pages);
    const l = this.lights, dawn = h < 12 ? ramp(h, 4.9, 5.8) * (1 - ramp(h, 8, 9.2)) : 0, flock = h < 12 ? ramp(h, 8, 9.2) : 1 - ramp(h, 18.7, 19.6), glow = h < 12 ? 1 - ramp(h, 4.9, 5.8) : ramp(h, 18.7, 19.6);
    gl.useProgram(l.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const spot = this.o.spot(wide);
    set(l.u, { R: [W, H], T, hz: hz - this.ay * 0.01, at: [spot[0] * asp - this.ax * 0.03, spot[1] - this.ay * 0.02], size: wide ? 0.31 : 0.19, dawn, flock, night: glow, px: this.d * (wide ? 1.15 : 1), low: unit[2] });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dots);
    const s = gl.getAttribLocation(l.p, "s"), lit = gl.getAttribLocation(l.p, "lit");
    gl.enableVertexAttribArray(s); gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(lit); gl.vertexAttribPointer(lit, 1, gl.FLOAT, false, 20, 16);
    for (const flip of [1, 0]) { gl.uniform1f(l.u.flip, flip); gl.drawArrays(gl.POINTS, 0, this.total); }
    gl.disableVertexAttribArray(s); gl.disableVertexAttribArray(lit);
  }
}

// ---------- wiring the sky to the page ----------
const pagesRead = () => data.books.reduce((n, b) => n + (b.status === "finished" ? b.total || 0 : b.status === "reading" || b.status === "next" ? pageOf(b) || 0 : 0), 0);
let playing = null, heroSky, readSky;
const heroHour = () => {
  if (!playing) return nowHour();
  const k = (performance.now() - playing.at) / 24000;
  if (k >= 1) { playing = null; $("play").textContent = "Play the day"; return nowHour(); }
  return playing.from + (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2) * 24;
};
// A session runs from golden hour to the galaxy, or from deep night to sunrise.
const lateStart = () => phaseOf(new Date(timer()?.at || Date.now()).getHours()) === "night";
const sessionPart = () => { const t = timer(); return t ? clamp((Date.now() - t.at) / (t.mins * 60000)) : 0; };
const sessionHour = () => lateStart() ? 27.5 + sessionPart() * 3.2 : 17.2 + sessionPart() * 3.8;

function dress(node, colours) {
  const tone = toneOf(colours);
  if (node.dataset.tone !== tone) node.dataset.tone = tone;
  ["--top", "--mid", "--low", "--deep"].forEach((k, i) => node.style.setProperty(k, rgb(colours[i])));
}
let dressed = "";
function paintPage(h, colours) {
  const key = colours.flat().map(Math.round).join();
  if (key === dressed) return;
  dressed = key;
  dress(document.documentElement, colours);
  document.documentElement.dataset.time = phaseOf(h);
  document.querySelector("meta[name=theme-color]").content = rgb(colours[0]);
}
const greeting = () => { const h = new Date().getHours(); return h >= 4 && h < 12 ? "Habari za asubuhi" : h >= 12 && h < 16 ? "Habari za mchana" : h >= 16 && h < 19 ? "Habari za jioni" : "Habari za usiku"; };

function wireScene() {
  const busy = () => !$("reader").hidden || $("reading").open;
  heroSky = new Scene($("sky"), { hour: heroHour, paint: paintPage, asleep: busy, busy: () => playing, horizon: wide => wide ? 0.27 : 0.2, spot: wide => wide ? [0.35, 0.09] : [0.1, -0.25], pages: pagesRead });
  readSky = new Scene($("readSky"), { hour: sessionHour, paint: (h, c) => dress($("reading"), c), asleep: () => !$("reading").open, horizon: () => 0.3, spot: wide => wide ? [0.3, 0.12] : [0.05, -0.03], pages: pagesRead });
  paintPage(nowHour(), coloursAt(nowHour()));
  $("play").onclick = () => {
    playing = playing ? null : { at: performance.now(), from: nowHour() };
    $("play").textContent = playing ? "Back to now" : "Play the day";
    if (playing) scrollTo({ top: 0, behavior: "smooth" });
    heroSky.run();
  };
  addEventListener("pointermove", e => {
    const c = document.querySelector(".current .cover");
    if (c && e.pointerType === "mouse") { c.style.setProperty("--rx", `${(0.5 - e.clientY / innerHeight) * 9}deg`); c.style.setProperty("--ry", `${(e.clientX / innerWidth - 0.5) * 16}deg`); }
  }, { passive: true });
}
