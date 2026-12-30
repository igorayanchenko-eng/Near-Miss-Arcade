// Draws the games of games.js, flat (2D) or with Three.js (3D), in one of five looks.
// Everything in a game is a thing with a place in the same world: x to the right, y up, z away from you. "side" games use x and y, "top" games use x and z.
//   { g:"🐧", x, y, z, s:size, flip, r:turn }      an emoji, made into a drawing or a 3D model
//   { box:true, x, y, z, w, h, d, c:"#colour" }    a block
"use strict";
const Draw = (() => {
  const mix = (a, b, t) => { const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), [m, n] = [p(a), p(b)]; return "#" + m.map((v, i) => Math.round(v + (n[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  const canvas = (w, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // an emoji on a square of n by n dots, cut to its edges and centred, so every device's emoji are the same size
  const cut = new Map();
  function dots(glyph, n) {
    const key = glyph + n; if (cut.has(key)) return cut.get(key);
    const big = canvas(160), b = big.getContext("2d", { willReadFrequently: true }); b.font = '110px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; b.textAlign = "center"; b.textBaseline = "middle"; b.fillText(glyph, 80, 84);
    const d = b.getImageData(0, 0, 160, 160).data; let l = 160, t = 160, r = -1, m = -1;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) if (d[(y * 160 + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); m = Math.max(m, y); }
    const c = canvas(n), g = c.getContext("2d", { willReadFrequently: true }); if (r < 0) { g.fillRect(n * .2, n * .2, n * .6, n * .6); cut.set(key, c); return c; }
    const w = r - l + 1, h = m - t + 1, k = n / Math.max(w, h); g.imageSmoothingQuality = "high"; g.drawImage(big, l, t, w, h, (n - w * k) / 2, n - h * k, w * k, h * k); cut.set(key, c); return c;
  }
  function average(glyph) { const d = dots(glyph, 16).getContext("2d").getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return n ? "#" + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, "0")).join("") : "#ffaa33"; }
  const vivid = c => { const p = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), m = Math.max(...p, 1), l = Math.min(...p); return "#" + p.map(v => Math.round(Math.max(30, (v - l * .8) / (m - l * .8 + 1) * 255)).toString(16).padStart(2, "0")).join(""); };

  // things that stand around, always the same ones at the same spot
  function chance(a, b, seed) { let h = (a * 374761393 + b * 668265263 + seed * 69069) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  const around = new Map();
  function scenery(spec, cam, view) {
    const cutUp = t => [...new Intl.Segmenter().segment(t)].map(s => s.segment), deco = cutUp(spec.place.deco), air = cutUp(spec.place.air || "☁️"), out = [], half = spec.half;
    const put = (i, j, make) => { const k = spec.seed + spec.kind + spec.look + spec.place.deco + ":" + view + i + "," + j; if (!around.has(k)) around.set(k, make(chance(i, j, spec.seed), chance(i, j, spec.seed + 7), chance(i, j, spec.seed + 13))); const o = around.get(k); if (o) out.push(o); };
    if (around.size > 900) around.clear();
    if (view === "top") { for (let j = Math.floor((cam.z - 14) / 4); j <= (cam.z + 34) / 4; j++) for (let i = -5; i <= 5; i++) { const x0 = i * 4; if (Math.abs(x0) < half + 2) continue; put(i, j, (a, b, c) => a > .62 ? null : { g: deco[c * deco.length | 0], x: x0 + (b - .5) * 2, y: 0, z: j * 4 + (c - .5) * 3, s: 1.8 + b * 1.6, still: true }); } }
    else for (let j = Math.floor((cam.y - 10) / 5); j <= (cam.y + 10) / 5; j++) for (let i = Math.floor((cam.x * .5 - 16) / 5); i <= (cam.x * .5 + 16) / 5; i++) put(i, j, (a, b, c) => j < -1 ? null : j === -1 ? (a > .85 ? null : { g: deco[c * deco.length | 0], x: i * 5 + (b - .5) * 3, y: -5.6 + (1.8 + b * 2) / 2, z: 7, s: 1.8 + b * 2, still: true, far: true }) : a > .38 ? null : { g: air[c * air.length | 0], x: i * 5 + (b - .5) * 3, y: j * 5 + (c - .5) * 3, z: 7, s: 1.4 + b * 1.6, still: true, far: true });
    return out;
  }

  // ===== flat =====
  class Flat {
    constructor(c, spec, view) {
      this.c = c; this.g = c.getContext("2d"); this.spec = spec; this.view = view; this.made = new Map(); this.cam = { x: 0, y: 0, z: 0 }; c.style.imageRendering = spec.look === "retro" ? "pixelated" : "";
      this.resize();
    }
    resize() {
      const w = this.c.clientWidth || 1, h = this.c.clientHeight || 1; this.scale = this.spec.look === "retro" ? 1 / Math.max(2, Math.round(Math.min(w, h) / 190)) : Math.min(devicePixelRatio || 1, 2);
      this.W = this.c.width = Math.max(1, Math.round(w * this.scale)); this.H = this.c.height = Math.max(1, Math.round(h * this.scale)); this.k = Math.min(this.H / this.spec.tall, this.W / this.spec.wide); this.vw = this.W / this.k; this.vh = this.H / this.k; this.made.clear(); this.sky = null;
    }
    // a drawing of an emoji in the chosen look
    art(glyph, s) {
      const px = Math.max(4, Math.round(s * this.k)), key = glyph + px; if (this.made.has(key)) return this.made.get(key); if (this.made.size > 260) this.made.clear();
      const pad = Math.ceil(px * .16) + 2, c = canvas(px + pad * 2), g = c.getContext("2d"), look = this.spec.look, src = dots(glyph, 128), shape = col => { const m = canvas(px), n = m.getContext("2d"); n.drawImage(src, 0, 0, px, px); n.globalCompositeOperation = "source-in"; n.fillStyle = col; n.fillRect(0, 0, px, px); return m; };
      const ring = (col, r) => { const m = shape(col); for (let i = 0; i < 16; i++) g.drawImage(m, pad + Math.cos(i / 8 * Math.PI) * r, pad + Math.sin(i / 8 * Math.PI) * r); };
      if (look === "retro") { const n = Math.min(px, 22), t = canvas(n), q = t.getContext("2d", { willReadFrequently: true }); q.drawImage(src, 0, 0, n, n); const d = q.getImageData(0, 0, n, n); for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i + 3] > 110 ? 255 : 0; for (let j = 0; j < 3; j++) d.data[i + j] = Math.round(d.data[i + j] / 51) * 51; } q.putImageData(d, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(t, pad, pad, px, px); }
      else if (look === "cartoon") { ring("#1d1430", Math.max(1.5, px * .055)); g.drawImage(src, pad, pad, px, px); }
      else if (look === "neon") { const col = vivid(average(glyph)); g.shadowColor = col; g.shadowBlur = px * .12; ring(col, Math.max(1.2, px * .035)); g.shadowBlur = 0; g.drawImage(shape("#0c0820"), pad, pad); g.globalAlpha = .62; g.drawImage(src, pad, pad, px, px); }
      else if (look === "blocks") { const n = 13, t = dots(glyph, n).getContext("2d").getImageData(0, 0, n, n).data, u = px / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; if (t[i + 3] < 110) continue; const f = j => `rgb(${[0, 1, 2].map(q => Math.max(0, Math.min(255, t[i + q] + j))).join()})`, X = pad + x * u, Y = pad + y * u; g.fillStyle = f(-28); g.fillRect(X, Y, u + .6, u + .6); g.fillStyle = f(0); g.fillRect(X + u * .06, Y + u * .06, u * .88, u * .88); if (u > 2.4) { g.fillStyle = f(-38); g.beginPath(); g.arc(X + u * .5, Y + u * .56, u * .29, 0, 7); g.fill(); g.fillStyle = f(30); g.beginPath(); g.arc(X + u * .5, Y + u * .48, u * .28, 0, 7); g.fill(); } } }
      else { g.drawImage(src, pad, pad, px, px); g.globalCompositeOperation = "source-atop"; const l = g.createLinearGradient(pad, pad, pad + px * .7, pad + px); l.addColorStop(0, "#fff6"); l.addColorStop(.4, "#fff0"); l.addColorStop(1, "#0a0a3088"); g.fillStyle = l; g.fillRect(0, 0, c.width, c.height); }
      const a = { c, pad }; this.made.set(key, a); return a;
    }
    at(o) { const up = this.view === "top" ? (o.z || 0) - this.cam.z + (o.y || 0) * .75 : (o.y || 0) - this.cam.y; return [this.W / 2 + ((o.x || 0) - this.cam.x) * this.k, this.H / 2 - up * this.k]; }
    where(o) { const [x, y] = this.at(o); return [x / this.scale, y / this.scale]; }
    frame(things, cam) {
      this.cam = cam; const { g, W, H, k, spec } = this, { place, look } = spec, neon = look === "neon";
      if (this.view === "side") {
        if (!this.sky) { this.sky = g.createLinearGradient(0, 0, 0, H); this.sky.addColorStop(0, neon ? "#07041a" : place.sky[0]); this.sky.addColorStop(1, neon ? mix("#07041a", place.sky[0], .35) : place.sky[1]); }
        if (look === "retro") for (let i = 0; i < 8; i++) { g.fillStyle = mix(place.sky[0], place.sky[1], i / 7); g.fillRect(0, Math.floor(H * i / 8), W, Math.ceil(H / 8) + 1); } else { g.fillStyle = this.sky; g.fillRect(0, 0, W, H); }
      } else {
        const land = neon ? "#080519" : place.land, path = neon ? "#110b2c" : place.path; g.fillStyle = land; g.fillRect(0, 0, W, H); const [l] = this.at({ x: -spec.half }), [r] = this.at({ x: spec.half });
        g.fillStyle = path; g.fillRect(l, 0, r - l, H);
        // stripes and flecks, so you can see that you move
        g.fillStyle = neon ? "#ff4fd833" : mix(place.path, "#ffffff", .1); for (let z = Math.floor((cam.z - this.vh / 2) / 4) * 4; z < cam.z + this.vh / 2 + 4; z += 4) { const [, y] = this.at({ z }); if (neon) g.fillRect(0, y, W, Math.max(1, k * .05)); else g.fillRect(l, y, r - l, k * 2); }
        g.fillStyle = neon ? "#2ff3e0" : mix(place.path, "#000000", .3); g.fillRect(l - k * .12, 0, k * .16, H); g.fillRect(r - k * .04, 0, k * .16, H);
      }
      const deep = this.view === "top" ? (a, b) => (b.box ? 1 : 0) - (a.box ? 1 : 0) || (b.z || 0) - (a.z || 0) : (a, b) => (b.z || 0) - (a.z || 0);
      const all = [...scenery(spec, cam, this.view), ...things].filter(o => { if (o.hide) return false; const [x, y] = this.at(o), m = ((o.s || Math.max(o.w, o.h, o.d || 0)) + 1) * k; return x > -m && y > -m && x < W + m && y < H + m; });
      all.sort((a, b) => (b.flat ? 1 : 0) - (a.flat ? 1 : 0) || deep(a, b));
      for (const o of all) o.box ? this.box(o) : this.sprite(o);
    }
    sprite(o) {
      const { g, k } = this; let [x, y] = this.at(o); if (o.far) x = this.W / 2 + (o.x - this.cam.x * .5) * k;
      const s = o.s || 1, a = this.art(o.g, s);
      if (this.view === "top" && !o.far && this.spec.look !== "neon") { const [, gy] = this.at({ x: o.x, z: o.z }); g.fillStyle = "#0004"; g.beginPath(); g.ellipse(x, gy + s * k * .42, s * k * .4, s * k * .14, 0, 0, 7); g.fill(); }
      g.save(); g.translate(x, y); if (o.r) g.rotate(-o.r); if (o.flip) g.scale(-1, 1); if (o.sq) g.scale(1 + o.sq, 1 - o.sq); if (o.far) g.globalAlpha = .45; if (o.fade) g.globalAlpha = o.fade;
      const px = Math.round(s * k); g.drawImage(a.c, -px / 2 - a.pad, -px / 2 - a.pad); g.restore();
    }
    box(o) {
      const { g, k } = this, look = this.spec.look, top = this.view === "top"; const [x, y] = this.at(o), w = o.w * k, h = (top ? o.d : o.h) * k, l = x - w / 2, t = y - h / 2;
      const c = o.c, rad = look === "retro" ? 0 : Math.min(w, h) * (look === "cartoon" ? .28 : .14), path = (a, b, p, q, r) => { g.beginPath(); g.roundRect(a, b, p, q, r); };
      if (o.flat) { g.fillStyle = look === "neon" ? mix(c, "#080519", .72) : c; g.fillRect(l, t, w, h); return; }
      if (look === "neon") { g.fillStyle = mix(c, "#080519", .75); path(l, t, w, h, rad); g.fill(); g.strokeStyle = vivid(c); g.lineWidth = Math.max(1.5, k * .08); g.shadowColor = g.strokeStyle; g.shadowBlur = k * .25; g.stroke(); g.shadowBlur = 0; return; }
      const low = Math.min(h * .3, k * .3); g.fillStyle = mix(c, "#000000", .35); path(l, t, w, h, rad); g.fill();
      if (look === "real") { const q = g.createLinearGradient(0, t, 0, t + h); q.addColorStop(0, mix(c, "#ffffff", .3)); q.addColorStop(.25, c); q.addColorStop(1, mix(c, "#000000", .3)); g.fillStyle = q; } else g.fillStyle = c;
      path(l, t, w, h - low, rad); g.fill();
      if (look === "retro") { g.fillStyle = mix(c, "#ffffff", .35); g.fillRect(l, t, w, Math.max(1, k * .1)); }
      if (look === "blocks") { const n = Math.max(1, Math.round(o.w / .55)), u = w / n; for (let i = 0; i < n; i++) { g.fillStyle = mix(c, "#ffffff", .22); if (top) { for (let j = 0; j < Math.max(1, Math.round(o.d / .55)); j++) { g.beginPath(); g.arc(l + u * (i + .5), t + u * (j + .45), u * .28, 0, 7); g.fill(); } } else { g.fillStyle = c; g.beginPath(); g.roundRect(l + u * (i + .25), t - u * .2, u * .5, u * .3, u * .08); g.fill(); } } }
      if (look === "cartoon") { path(l, t, w, h, rad); g.strokeStyle = "#1d1430"; g.lineWidth = Math.max(1.5, k * .07); g.stroke(); }
    }
    end() { this.made.clear(); }
  }

  // ===== 3D =====
  // an emoji becomes a puffy model made of little cubes: thick in the middle, thin at the edges
  function model(glyph, n, studs) {
    const T = THREE, d = dots(glyph, n).getContext("2d").getImageData(0, 0, n, n).data, on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && d[(y * n + x) * 4 + 3] > 120;
    const deep = new Float32Array(n * n), most = Math.max(2, n / 6);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) { let e = 1; while (e < most && on(x - e, y) && on(x + e, y) && on(x, y - e) && on(x, y + e)) e++; deep[y * n + x] = Math.sqrt(e / most) * n / 7; }
    const h = (x, y) => on(x, y) ? deep[y * n + x] : 0, P = [], N = [], C = [], col = new T.Color();
    const quad = (a, b, c, e, m) => { for (const p of [a, b, c, a, c, e]) { P.push((p[0] - n / 2) / n, (n - p[1]) / n - .5, p[2] / n); N.push(...m); C.push(col.r, col.g, col.b); } };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!on(x, y)) continue; const i = (y * n + x) * 4, z = h(x, y); col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, T.SRGBColorSpace);
      quad([x, y + 1, z], [x + 1, y + 1, z], [x + 1, y, z], [x, y, z], [0, 0, 1]); quad([x + 1, y + 1, -z], [x, y + 1, -z], [x, y, -z], [x + 1, y, -z], [0, 0, -1]);
      if (studs) { const a = x + .24, b = x + .76, t = y + .24, u = y + .76, q = z + .3; for (const s of [1, -1]) { const v = q * s; const f = (p1, p2, p3, p4, m) => s > 0 ? quad(p1, p2, p3, p4, m) : quad(p2, p1, p4, p3, m); f([a, u, v], [b, u, v], [b, t, v], [a, t, v], [0, 0, s]); f([a, t, v], [b, t, v], [b, t, z * s], [a, t, z * s], [0, 1, 0]); f([b, u, v], [b, u, z * s], [b, t, z * s], [b, t, v], [1, 0, 0]); f([a, u, z * s], [a, u, v], [a, t, v], [a, t, z * s], [-1, 0, 0]); } }
      for (const [q, w, m] of [[-1, 0, [-1, 0, 0]], [1, 0, [1, 0, 0]], [0, -1, [0, 1, 0]], [0, 1, [0, -1, 0]]]) {
        const o = h(x + q, y + w); if (o >= z) continue;
        for (const [f, b] of o ? [[z, o], [-o, -z]] : [[z, -z]]) {
          if (q < 0) quad([x, y + 1, b], [x, y + 1, f], [x, y, f], [x, y, b], m); else if (q > 0) quad([x + 1, y + 1, f], [x + 1, y + 1, b], [x + 1, y, b], [x + 1, y, f], m);
          else if (w < 0) quad([x, y, f], [x + 1, y, f], [x + 1, y, b], [x, y, b], m); else quad([x, y + 1, b], [x + 1, y + 1, b], [x + 1, y + 1, f], [x, y + 1, f], m);
        }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); g.setAttribute("color", new T.Float32BufferAttribute(C, 3)); return g;
  }
  class Deep {
    constructor(c, spec, view) {
      const T = THREE, { place, look } = spec, neon = look === "neon"; this.c = c; this.spec = spec; this.view = view; this.models = new Map(); this.mats = new Map(); this.shown = new Map(); this.cam = { x: 0, y: 0, z: 0 };
      this.r = new T.WebGLRenderer({ canvas: c, antialias: look !== "retro" }); c.style.imageRendering = look === "retro" ? "pixelated" : ""; this.shadows = look === "real" || look === "blocks"; this.r.shadowMap.enabled = this.shadows; this.r.shadowMap.type = T.PCFSoftShadowMap;
      const s = this.s = new T.Scene(), sky = neon ? "#07041a" : place.sky[1]; const bg = canvas(4, 256), b = bg.getContext("2d"), l = b.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, neon ? "#07041a" : place.sky[0]); l.addColorStop(.62, neon ? mix("#07041a", place.sky[0], .4) : place.sky[1]); b.fillStyle = l; b.fillRect(0, 0, 4, 256);
      this.bg = s.background = new T.CanvasTexture(bg); this.bg.colorSpace = T.SRGBColorSpace; s.fog = view === "top" ? new T.Fog(sky, 24, 52) : null;
      s.add(new T.HemisphereLight("#ffffff", mix(place.land, "#ffffff", .35), look === "real" ? 1.7 : 2.3)); const sun = this.sun = new T.DirectionalLight("#fff3dd", look === "real" ? 2.8 : 1.7); sun.castShadow = this.shadows; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 18, bottom: -15, near: 1, far: 60 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .03; s.add(sun, sun.target);
      this.camera = new T.PerspectiveCamera(45, 1, .1, 140); this.cube = new T.BoxGeometry(1, 1, 1); this.edges = new T.EdgesGeometry(this.cube); this.stud = new T.CylinderGeometry(.17, .17, .16, 12); this.disc = new T.CircleGeometry(.5, 20).rotateX(-Math.PI / 2); this.dark = new T.MeshBasicMaterial({ color: "#000", transparent: true, opacity: .25, depthWrite: false }); this.ink = new T.MeshBasicMaterial({ color: "#1d1430", side: T.BackSide });
      if (view === "top") {
        this.land = new T.Group(); const flat = (w, col, y) => { const m = new T.Mesh(new T.PlaneGeometry(w, 120).rotateX(-Math.PI / 2), this.mat(col)); m.position.y = y; m.receiveShadow = true; this.land.add(m); };
        flat(160, neon ? "#080519" : place.land, -.06); flat(spec.half * 2, neon ? "#110b2c" : place.path, -.03); s.add(this.land); this.stripes = new T.Group();
        for (let i = 0; i < 16; i++) { const m = new T.Mesh(new T.PlaneGeometry(neon ? 60 : spec.half * 2, neon ? .06 : 2).rotateX(-Math.PI / 2), neon ? new T.MeshBasicMaterial({ color: "#8a2a86" }) : this.mat(mix(place.path, "#ffffff", .1))); m.position.set(0, -.015, -i * 4); m.receiveShadow = true; this.stripes.add(m); } s.add(this.stripes);
        for (const q of [-1, 1]) { const m = new T.Mesh(this.cube, neon ? new T.MeshBasicMaterial({ color: "#2ff3e0" }) : this.mat(mix(place.path, "#000000", .3))); m.scale.set(.16, .12, 120); m.position.set(q * spec.half, 0, 0); this.land.add(m); }
      }
      this.resize();
    }
    mat(c) { if (!this.mats.has(c)) this.mats.set(c, this.spec.look === "neon" ? new THREE.MeshBasicMaterial({ color: mix(c, "#080519", .72) }) : new THREE.MeshLambertMaterial({ color: c })); return this.mats.get(c); }
    resize() {
      const w = this.c.clientWidth || 1, h = this.c.clientHeight || 1, retro = this.spec.look === "retro"; this.r.setPixelRatio(retro ? 1 / Math.max(2, Math.round(Math.min(w, h) / 210)) : Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false);
      const a = w / h, need = this.spec.wide / this.spec.tall; this.camera.aspect = a; this.far = a < need ? need / a : 1; this.camera.updateProjectionMatrix(); this.w = w; this.h = h; this.vh = this.spec.tall * this.far; this.vw = this.vh * a;
    }
    make(o) {
      const T = THREE, look = this.spec.look, neon = look === "neon", root = new T.Group();
      if (o.box) {
        const m = new T.Mesh(this.cube, this.mat(o.c)); m.scale.set(o.w, o.h, o.d || 1); m.castShadow = !o.flat; m.receiveShadow = true; root.add(m); root.userData.body = m;
        if (neon && !o.flat) { const e = new T.LineSegments(this.edges, new T.LineBasicMaterial({ color: vivid(o.c) })); m.add(e); }
        if (look === "cartoon" && !o.flat) { const e = new T.Mesh(this.cube, this.ink); e.scale.set(1 + .14 / o.w, 1 + .14 / o.h, 1 + .14 / (o.d || 1)); m.add(e); }
        if (look === "blocks" && !o.flat) { const a = Math.min(8, Math.max(1, Math.round(o.w / .6))), b = Math.min(8, Math.max(1, Math.round((o.d || 1) / .6))), st = new T.InstancedMesh(this.stud, this.mat(o.c), a * b), M = new T.Matrix4(); for (let i = 0; i < a * b; i++) st.setMatrixAt(i, M.makeTranslation(((i % a + .5) / a - .5) * o.w, o.h / 2 + .08, ((i / a | 0) + .5) / b * (o.d || 1) - (o.d || 1) / 2)); root.add(st); }
        root.userData.size = [o.w, o.h, o.d, o.c].join();
      } else {
        const n = { retro: 14, cartoon: 30, real: 34, neon: 20, blocks: 13 }[look]; if (!this.models.has(o.g)) this.models.set(o.g, model(o.g, n, look === "blocks"));
        const geo = this.models.get(o.g), m = new T.Mesh(geo, neon ? (this.glow ||= new T.MeshBasicMaterial({ vertexColors: true })) : (this.skin ||= look === "real" ? new T.MeshStandardMaterial({ vertexColors: true, roughness: .55 }) : new T.MeshLambertMaterial({ vertexColors: true, flatShading: look === "retro" }))); m.castShadow = true; root.add(m); root.userData.body = m;
        if (look === "cartoon") { const e = new T.Mesh(geo, this.ink); e.scale.set(1.1, 1.1, 1.25); m.add(e); }
        if (neon && !o.still) { const c = vivid(average(o.g)), k = "glow" + c; if (!this.mats.has(k)) this.mats.set(k, new T.MeshBasicMaterial({ color: c, side: T.BackSide })); const e = new T.Mesh(geo, this.mats.get(k)); e.scale.set(1.13, 1.13, 1.3); m.add(e); }
        if (this.view === "top" && !this.shadows) { const d = new T.Mesh(this.disc, this.dark); root.add(d); root.userData.shade = d; }
        root.userData.size = o.g;
      }
      this.s.add(root); return root;
    }
    frame(things, cam, dt) {
      this.cam = cam; const T = THREE, top = this.view === "top", f = this.far, C = this.camera, seen = new Set();
      if (top) { const st = this.spec.steep || 0, back = (this.spec.tall * 1.02) * f; if (st) { C.position.set(cam.x, back * 1.12, -cam.z + back * .62); C.lookAt(cam.x, 0, -cam.z + .3); } else { C.position.set(cam.x * .7, 6.6 * f, -cam.z + 6.2 + 9.4 * f); C.lookAt(cam.x * .7, .4, -cam.z - 1); } this.s.fog.near = 24 * f; this.s.fog.far = 52 * f; this.land.position.z = -cam.z; this.stripes.position.z = -Math.floor(cam.z / 4) * 4 + 20; }
      else { const d = this.spec.tall * f / 2 / Math.tan(Math.PI / 8); C.position.set(cam.x + Math.sin(performance.now() / 2600) * .7, cam.y + 1.6, d); C.lookAt(cam.x, cam.y, 0); }
      this.sun.position.set(cam.x - 7, (top ? 0 : cam.y) + 16, -(cam.z || 0) + 9); this.sun.target.position.set(cam.x, top ? 0 : cam.y, -(cam.z || 0) - 3);
      for (const o of [...scenery(this.spec, cam, this.view), ...things]) {
        if (o.hide) continue; if (top && (o.z > cam.z + 50 * f || o.z < cam.z - 16 * f)) continue; if (!top && Math.abs((o.y || 0) - cam.y) > this.vh) continue; seen.add(o);
        let m = this.shown.get(o); const size = o.box ? [o.w, o.h, o.d, o.c].join() : o.g; if (m && m.userData.size !== size) { this.drop(o, m); m = null; } if (!m) { m = this.make(o); this.shown.set(o, m); m.userData.turn = o.flip ? Math.PI : 0; }
        const b = m.userData.body; m.position.set(o.far ? o.x + cam.x * .5 : o.x || 0, o.y || 0, -(o.z || 0));
        if (!o.box) {
          const s = o.s || 1, u = m.userData; if (top) m.position.y += s * .5; b.scale.set(s * (1 + (o.sq || 0)), s * (1 - (o.sq || 0)), s); const want = (o.flip ? Math.PI : 0) + (o.spin || 0); u.turn += (want - u.turn) * Math.min(1, (dt || 1) * 14); b.rotation.set(top ? (this.spec.steep && !o.still ? -.8 : -.18) : 0, u.turn + (o.still || top ? 0 : .25), o.r || 0); if (o.flip) b.rotation.z = -(o.r || 0);
          if (u.shade) { u.shade.position.y = -m.position.y + .02; u.shade.scale.setScalar(s * .9); }
        }
      }
      for (const [o, m] of this.shown) if (!seen.has(o)) this.drop(o, m);
      this.r.render(this.s, C);
    }
    drop(o, m) { this.s.remove(m); m.traverse(x => { if (x.isInstancedMesh) x.dispose(); if (x.isLineSegments) x.material.dispose(); }); this.shown.delete(o); }
    where(o) { const v = new THREE.Vector3(o.x || 0, (o.y || 0) + (this.view === "top" ? .5 : 0), -(o.z || 0)).project(this.camera); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }
    end() { for (const [o, m] of this.shown) this.drop(o, m); for (const g of this.models.values()) g.dispose(); for (const m of this.mats.values()) m.dispose(); this.bg.dispose(); this.r.dispose(); this.r.forceContextLoss(); }
  }
  return { Flat, Deep, mix, average, vivid };
})();
