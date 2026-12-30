// The ten kinds of game behind "Make your own game". Each one works in 2D and in 3D, with any hero, thing to collect, danger, place, look and twist.
// Games.start(spec, box) puts a game in the box and gives back { stop }.
// A kind of game: view "side" (x, y) or "top" (x, z), tall and wide (how much of the world has to fit), setup(w) and step(w, dt). w is the world, see World.
"use strict";
const Games = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2, touch = matchMedia("(pointer:coarse)").matches;
  let BEST = "nma-made-best";

  // ----- sound: short effects and a quiet tune that is different for every game -----
  class Sound {
    constructor(seed) { this.off = false; try { this.off = localStorage.getItem("nma-made-quiet") === "1"; } catch {} this.seed = seed; this.beat = 0; this.scale = [[0, 3, 5, 7, 10], [0, 2, 4, 7, 9], [0, 2, 3, 7, 8]][seed % 3]; this.root = 45 + seed % 7; }
    on() { if (!this.a) { try { this.a = new AudioContext(); this.out = this.a.createGain(); this.out.gain.value = this.off ? 0 : .5; this.out.connect(this.a.destination); this.next = this.a.currentTime + .1; } catch {} } this.a?.resume?.(); }
    quiet(v) { this.off = v; if (this.out) this.out.gain.value = v ? 0 : .5; try { localStorage.setItem("nma-made-quiet", v ? "1" : "0"); } catch {} }
    note(f, to, t, type = "square", v = .12, at = 0) { if (!this.a || this.off) return; const s = this.a.currentTime + at, o = this.a.createOscillator(), g = this.a.createGain(); o.type = type; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), s + t); g.gain.setValueAtTime(v, s); g.gain.exponentialRampToValueAtTime(.001, s + t); o.connect(g).connect(this.out); o.start(s); o.stop(s + t); }
    get(n = 0) { const f = 660 * 2 ** (Math.min(n, 12) / 12); this.note(f, f, .07); this.note(f * 1.5, f * 1.5, .12, "square", .1, .06); }
    jump() { this.note(260, 620, .14, "triangle", .25); } hit() { this.note(220, 50, .35, "sawtooth", .22); } shot() { this.note(900, 300, .07, "square", .05); } thud() { this.note(150, 60, .12, "triangle", .35); } win() { [0, 4, 7, 12].forEach((n, i) => this.note(440 * 2 ** (n / 12), 440 * 2 ** (n / 12), .16, "square", .1, i * .09)); }
    tune(fast) { if (!this.a || this.off || this.a.state !== "running") return; const len = fast ? .13 : .19; if (this.next < this.a.currentTime) this.next = this.a.currentTime; while (this.next < this.a.currentTime + .25) { const b = this.beat++, h = (this.seed * 31 + (b % 32) * 17 + (b % 32 >> 2) * 7) % 11, at = this.next - this.a.currentTime, f = 440 * 2 ** ((this.root + 12 + this.scale[h % 5] - 57 - 12) / 12); if (b % 4 === 0) this.note(f / 2, f / 2, len * 2.5, "triangle", .16, at); if (h > 3) this.note(f * 2, f * 2, len * .9, "square", .025, at); this.next += len; } }
  }

  // ----- the world: what every kind of game can use -----
  class World {
    constructor(spec, kind, ui) { this.spec = spec; this.kind = kind; this.ui = ui; this.keys = {}; this.pull = { x: 0, z: 0 }; this.sound = new Sound(spec.seed); this.reset(); }
    reset() {
      Object.assign(this, { things: [], bits: [], time: 0, score: 0, lives: 3, level: 1, safe: 0, shake: 0, combo: 0, over: false, pressed: false, gust: 0, cam: { x: 0, y: 0, z: 0 }, burst: 0 });
      this.hero = this.add({ g: this.spec.hero, x: 0, y: 0, z: 0, s: 1.5, hero: true }); this.kind.setup(this);
    }
    add(o) { this.things.push(o); return o; }
    rnd(a = 1, b) { return b === undefined ? Math.random() * a : a + Math.random() * (b - a); }
    pick(l) { return l[Math.random() * l.length | 0]; }
    // how hard it is now: 0 at the start, about 1 after a minute and a half, and slowly more after that
    get hard() { const t = this.time / 90; return t < 1 ? t : 1 + (t - 1) * .35; }
    get dx() { return clamp((this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0) + this.pull.x, -1, 1); }
    get dz() { return clamp((this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0) + this.pull.z, -1, 1); }
    bad(o) { const big = this.spec.twist === "giants" && this.time > 8 && Math.random() < .16; return this.add({ g: this.spec.bad, s: 1.4, bad: true, ...o, ...(big ? { s: (o.s || 1.4) * 1.75, giant: true } : {}) }); }
    good(o) { return this.add({ g: this.spec.good, s: 1.1, good: true, ...o }); }
    near(a, b, k = .36) { const top = this.kind.view === "top"; return Math.hypot(a.x - b.x, top ? (a.z || 0) - (b.z || 0) : a.y - b.y) < ((a.s || 1) + (b.s || 1)) * k; }
    puff(o, c, n = 10) { if (this.bits.length > 90) return; for (let i = 0; i < n; i++) { const a = this.rnd(TAU), v = this.rnd(2, 7), s = this.rnd(.12, .3), top = this.kind.view === "top"; this.bits.push(this.add({ box: true, bit: true, x: o.x, y: (o.y || 0) + (top ? .6 : 0), z: o.z || 0, w: s, h: s, d: s, c, vx: Math.cos(a) * v, vy: top ? this.rnd(2, 6) : Math.sin(a) * v + 2, vz: top ? Math.sin(a) * v : 0, t: this.rnd(.35, .7) })); } }
    get double() { return this.spec.twist === "rush" && this.burst > 0; }
    take(o, points = 10) { o.gone = true; this.gain(points, o); this.sound.get(this.combo++); this.puff(o, this.spec.goodColor, 8); if (this.spec.twist === "grow") this.hero.s = Math.min(3, this.hero.s + .06); }
    gain(points, o) { points *= this.double ? 2 : 1; this.score += points; if (o) this.ui.pop("+" + points, o); }
    // true if it hurt. After a hit you are safe for a moment
    hurt(o) { if (this.safe > 0 || this.over) return false; this.lives--; this.safe = 1.8; this.shake = .5; this.combo = 0; this.sound.hit(); this.puff(this.hero, "#ff4b3a", 16); if (o && o.bad && !o.stay) o.gone = true; if (this.lives <= 0) { this.over = true; this.ui.end(); } return true; }
    next(text) { this.level++; this.sound.win(); this.ui.say(text || "Level " + this.level); }
    step(dt) {
      this.time += dt; this.safe = Math.max(0, this.safe - dt); this.shake = Math.max(0, this.shake - dt * 1.6);
      const t = this.spec.twist; if (t === "wind") { const s = Math.sin(this.time * .7); const g = Math.abs(s) > .55 ? Math.sign(s) * (Math.abs(s) - .55) * 7 : 0; if (g && !this.gust) this.ui.say(g > 0 ? "Wind →" : "← Wind"); this.gust = g; }
      if (t === "rush") { const c = this.time % 17, was = this.burst; this.burst = c > 11 ? 17 - c : 0; if (this.burst && !was) { this.ui.say("Double speed, double points!"); this.sound.win(); } if (this.burst) dt *= 1.45; }
      this.kind.step(this, dt);
      for (const b of this.bits) { b.t -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 14 * dt; if (b.t < 0) b.gone = true; }
      if (this.bits.some(b => b.gone)) this.bits = this.bits.filter(b => !b.gone); if (this.things.some(o => o.gone)) this.things = this.things.filter(o => !o.gone);
      this.hero.hide = this.safe > 0 && !this.over && Math.floor(this.safe * 9) % 2 === 1; this.pressed = false;
    }
  }
  const lean = (h, dx, dt) => { if (dx) h.flip = dx > 0; h.r = (h.r || 0) + (-dx * .16 - (h.r || 0)) * Math.min(1, dt * 10); };

  // ----- the kinds of game -----
  const KINDS = {
    // run ahead, dodge, jump, collect
    run: { view: "top", tall: 18, wide: 10.5, half: 4.7, goal: s => `Get as far as you can. Collect ${s.goods} and dodge ${s.bads}.`, keys: "Arrow keys or A and D to steer, Space to jump", touch: "Drag to steer, tap to jump",
      setup(w) { w.v = 8; w.row = 16; w.vy = 0; w.far = 0; },
      step(w, dt) {
        const h = w.hero, W = 4; w.v = 8 + Math.min(9, w.hard * 5); h.z += w.v * dt; h.x = clamp(h.x + (w.dx * 9.5 + w.gust) * dt, -W, W); lean(h, w.dx, dt);
        if (w.pressed && h.y <= 0) { w.vy = 9.5; w.sound.jump(); } h.y += w.vy * dt; w.vy -= 25 * dt; if (h.y <= 0) { if (w.vy < -4) h.sq = .25; h.y = 0; w.vy = 0; } h.sq = (h.sq || 0) * (1 - Math.min(1, dt * 9)); if (h.y <= 0) h.sq += Math.sin(w.time * 16) * .012;
        while (w.row < h.z + 46) {                                  // the next row. There is always a way through
          const slots = [-3.6, -1.8, 0, 1.8, 3.6], n = w.hard < .25 ? 1 : w.hard < .8 ? w.pick([1, 2]) : w.pick([1, 2, 2, 3]), free = w.pick(slots); let left = slots.filter(x => Math.abs(x - free) > .1);
          for (let i = 0; i < n; i++) { const x = w.pick(left); left = left.filter(y => y !== x); const b = w.bad({ x, z: w.row, y: 0 }); if (w.hard > .6 && Math.random() < .3) { b.move = w.rnd(1, 2.2) * w.pick([-1, 1]); } }
          if (Math.random() < .75) for (let i = 0; i < 3; i++) w.good({ x: free, z: w.row - 1.6 + i * 1.6, y: i === 1 && Math.random() < .3 ? 1.4 : 0 });
          w.row += w.rnd(6, 7.5) + w.v * .22;
        }
        for (const o of w.things) { if (o.z < h.z - 8 && !o.hero) o.gone = true; if (o.move) { o.x += o.move * dt; if (Math.abs(o.x) > 3.9) o.move = -Math.sign(o.x) * Math.abs(o.move); o.flip = o.move > 0; } if (o.good) { o.spin = w.time * 3; if (w.near(o, h, .42) && Math.abs(o.y - h.y) < 1.4) w.take(o); } if (o.bad && w.near(o, h, .31) && h.y < o.s * .55) w.hurt(o); }
        const m = Math.floor(h.z / 10); if (m > w.far) { w.gain(m - w.far); w.far = m; if (m % 40 === 0) w.next(m * 10 + " metres!"); } w.cam.z = h.z + 6.2; w.cam.x = h.x * .15;
      } },

    // jump from platform to platform
    jump: { view: "side", tall: 17, wide: 10.5, goal: s => `Jump as high as you can. Collect ${s.goods} and watch out for ${s.bads}.`, keys: "Arrow keys or A and D to steer. Jumping goes by itself", touch: "Drag left and right to steer. Jumping goes by itself",
      setup(w) { w.vy = 12; w.top = -4; w.max = 0; w.hero.y = -3; w.add({ box: true, plat: true, x: 0, y: -4.4, z: 0, w: 5, h: .5, d: 1.6, c: w.spec.pathColor }); this.fill(w); },
      fill(w) { while (w.top < w.cam.y + 13) { w.top += w.rnd(1.7, 2.1 + Math.min(.8, w.hard * .6)); const x = w.rnd(-4, 4), p = w.add({ box: true, plat: true, x, y: w.top, z: 0, w: Math.max(1.5, 2.5 - w.hard * .5), h: .45, d: 1.6, c: w.pick(w.spec.colors) }); if (w.top > 14 && Math.random() < Math.min(.4, w.hard * .3)) p.move = w.rnd(1, 2.4); const r = Math.random(); if (r < .3) w.good({ x: x, y: w.top + 1, on: p }); else if (r < .3 + Math.min(.17, .05 + w.hard * .08) && w.top > 10 && p.w > 1.6) { const q = x > 0 ? x - 4 : x + 4; w.bad({ x: q, y: w.top + w.rnd(.4, 1), s: 1.2, stay: true, base: q }); } } },
      step(w, dt) {
        const h = w.hero; h.x += (w.dx * 9 + w.gust) * dt; if (h.x > 5.6) h.x = -5.6; if (h.x < -5.6) h.x = 5.6; lean(h, w.dx, dt); const was = h.y; h.y += w.vy * dt; w.vy -= 25 * dt; h.sq = (h.sq || 0) * (1 - Math.min(1, dt * 7));
        for (const o of w.things) { if (o.plat) { if (o.move) { o.x += o.move * dt; if (Math.abs(o.x) > 4.2) o.move = -Math.sign(o.x) * Math.abs(o.move); } const f = o.y + .22 + h.s * .5; if (w.vy < 0 && was >= f - .12 && h.y <= f && Math.abs(o.x - h.x) < o.w / 2 + h.s * .28) { h.y = f; w.vy = 12.6; h.sq = .3; w.sound.jump(); } } if (o.good) { if (o.on) o.x = o.on.x; o.spin = w.time * 3; if (w.near(o, h, .42)) w.take(o); } if (o.bad) { o.x = o.base + Math.sin(w.time * 1.5 + o.y) * .7; if (w.near(o, h, .32) && w.hurt(o)) w.vy = Math.max(w.vy, 6); } if (!o.hero && o.y < w.cam.y - 11) o.gone = true; }
        const m = Math.floor((h.y + 3) / 2); if (m > w.max) { w.gain((m - w.max) * 2); w.max = m; if (m % 50 === 0) w.next(m * 2 + " metres!"); } w.cam.y = Math.max(w.cam.y, h.y - 1);
        if (h.y < w.cam.y - 9.5) { w.safe = 0; w.hurt(); if (!w.over) { const p = w.things.filter(o => o.plat && o.y > w.cam.y - 6).sort((a, b) => a.y - b.y)[0]; p.w = 3; p.move = 0; h.x = p.x; h.y = p.y + 2; w.vy = 9; } } this.fill(w);
      } },

    // hop across rows of traffic
    cross: { view: "top", tall: 17, wide: 11, half: 60, steep: 1, goal: s => `Hop across as many rows as you can. Collect ${s.goods} and don't get hit by ${s.bads}.`, keys: "Arrow keys or W A S D to hop", touch: "Tap to hop ahead, swipe to hop to a side",
      setup(w) { w.rows = 0; w.best = 0; w.t = 1; w.from = w.to = { x: 0, z: 0 }; w.last = 0; for (let i = -5; i < 14; i++) this.row(w, i); w.hero.s = 1.3; },
      row(w, i) { const C = 1.7; w.rows = i; const road = i > 1 && w.run !== 0 && (w.run > 0 || Math.random() < .75); if (road && !(w.run > 0)) w.run = w.pick(i < 12 ? [1, 2] : [2, 3, 4]); w.add({ box: true, flat: true, x: 0, y: road ? -.1 : -.02, z: i * C, w: 70, h: .1, d: C, c: road ? w.spec.pathColor : i % 2 ? w.spec.landColor : w.spec.landColor2 });
        if (road) { w.run--; const v = w.rnd(1.6, 3 + Math.min(3, i * .05)) * w.pick([-1, 1]), gap = w.rnd(4.6, 7) - Math.min(1, i * .012); for (let x = -14; x < 14; x += gap) { w.bad({ x: x + w.rnd(-.5, .5), z: i * C, y: 0, s: 1.4, v, stay: true, row: i, wrap: Math.ceil(28 / gap) * gap / 2 }); } } else { w.run = -1; if (i > 1 && Math.random() < .6) w.good({ x: w.pick([-2, -1, 0, 1, 2]) * C, z: i * C, y: 0, row: i }); } },
      step(w, dt) {
        const h = w.hero, C = 1.7, go = w.hop; w.hop = null;
        if (w.t >= 1 && go) { const x = clamp(w.to.x + go.x, -2, 2), z = Math.max(w.best - 4, 0, w.to.z + go.z); if (go.x) h.flip = go.x > 0; if (x !== w.to.x || z !== w.to.z) { w.from = w.to; w.to = { x, z }; w.t = 0; w.sound.jump(); } }
        if (w.t < 1) { w.t = Math.min(1, w.t + dt * 7.5); const q = w.t; h.x = (w.from.x + (w.to.x - w.from.x) * q) * C; h.z = (w.from.z + (w.to.z - w.from.z) * q) * C; h.y = Math.sin(q * Math.PI) * .8; h.sq = q > .95 ? .2 : 0; if (q === 1 && w.to.z > w.best) { w.gain(w.to.z - w.best); w.best = w.to.z; if (w.best % 25 === 0) w.next(w.best + " rows!"); } } else h.sq = (h.sq || 0) * .85;
        for (const o of w.things) { if (o.v) { o.x += o.v * dt * (w.double ? 1.2 : 1); if (o.x > o.wrap) o.x -= o.wrap * 2; if (o.x < -o.wrap) o.x += o.wrap * 2; o.flip = o.v > 0; } if (o.bad && Math.abs(o.z - h.z) < .8 && Math.abs(o.x - h.x) < (o.s + h.s) * .33 && w.hurt(o) && !w.over) { let r = w.to.z; while (r > 0 && w.things.some(b => b.bad && b.row === r)) r--; w.from = w.to = { x: 0, z: r }; w.t = 1; h.x = 0; h.z = r * C; h.y = 0; } if (o.good) { o.spin = w.time * 3; if (w.near(o, h, .4)) w.take(o); } if (!o.hero && o.z < w.cam.z - 14) o.gone = true; }
        while (w.rows < w.best + 14) this.row(w, w.rows + 1); w.cam.z += ((h.z + 3.4) - w.cam.z) * Math.min(1, dt * 5); w.cam.x += (h.x * .3 - w.cam.x) * Math.min(1, dt * 4);
      } },

    // they come from all sides, you shoot by yourself at the nearest one
    shoot: { view: "top", tall: 17.5, wide: 13, half: 8.4, steep: 1, goal: s => `Keep moving. You shoot the nearest ${s.badOne} by yourself. ${s.Goods} make you shoot faster.`, keys: "Arrow keys or W A S D to move", touch: "Drag to move",
      setup(w) { w.wait = .5; w.load = 0; w.power = 0; w.down = 0; w.need = 8; this.floor(w); }, floor(w) { for (const [x, z, a, b] of [[0, 8.2, 17, .4], [0, -8.2, 17, .4], [8.3, 0, .4, 16.8], [-8.3, 0, .4, 16.8]]) w.add({ box: true, x, y: .2, z, w: a, h: .7, d: b, c: w.spec.pathColor }); },
      step(w, dt) {
        const h = w.hero, n = Math.hypot(w.dx, w.dz) || 1, k = n > 1 ? 1 / n : 1; h.x = clamp(h.x + (w.dx * k * 6.6 + w.gust) * dt, -7.4, 7.4); h.z = clamp(h.z + w.dz * k * 6.6 * dt, -7.3, 7.3); lean(h, w.dx, dt); if (w.dx || w.dz) h.sq = Math.sin(w.time * 18) * .05;
        const foes = w.things.filter(o => o.bad); if ((w.wait -= dt) < 0 && foes.length < 34) { w.wait = Math.max(.24, 1.25 - w.hard * .8); let x, z, i = 0; do { const a = w.rnd(TAU); x = clamp(Math.cos(a) * 11, -7.4, 7.4); z = clamp(Math.sin(a) * 11, -7.3, 7.3); } while (Math.hypot(x - h.x, z - h.z) < 5 && i++ < 20); const b = w.bad({ x, z, y: 0, s: 1.6 }); b.hp = b.giant ? 5 : w.hard > .7 && Math.random() < Math.min(.7, w.hard * .35) ? 2 : 1; b.v = w.rnd(1.8, 2.8) + Math.min(2.4, w.hard) * (b.giant ? .3 : 1.3); }
        let aim = null, close = 9.5; for (const b of foes) { const d = Math.hypot(b.x - h.x, b.z - h.z); if (d < close) { close = d; aim = b; } } w.load -= dt; if (aim && w.load < 0) { w.load = Math.max(.17, .42 - w.power * .025); w.sound.shot(); const a = Math.atan2(aim.z - h.z, aim.x - h.x); h.flip = aim.x > h.x; for (const q of w.power > 7 ? [-.16, 0, .16] : [0]) w.add({ box: true, shot: true, x: h.x, y: .5, z: h.z, w: .3, h: .3, d: .3, s: .4, c: w.spec.goodColor, vx: Math.cos(a + q) * 16, vz: Math.sin(a + q) * 16 }); }
        for (const o of w.things) { if (o.shot) { o.x += o.vx * dt; o.z += o.vz * dt; if (Math.abs(o.x) > 8 || Math.abs(o.z) > 8) o.gone = true; for (const b of foes) if (!o.gone && !b.gone && w.near(o, b, .42)) { o.gone = true; b.sq = .3; if (--b.hp <= 0) { b.gone = true; w.puff(b, w.spec.badColor, 12); w.gain(b.giant ? 50 : 10, b); w.sound.thud(); if (Math.random() < .2) w.good({ x: b.x, z: b.z, y: 0, t: 9 }); if (++w.down >= w.need) { w.down = 0; w.need += 5; w.next("Wave " + (w.level + 1)); } } } }
          if (o.bad) { const a = Math.atan2(h.z - o.z, h.x - o.x); o.x += Math.cos(a) * o.v * dt; o.z += Math.sin(a) * o.v * dt; o.flip = h.x > o.x; o.sq = (o.sq || 0) * .9; for (const p of foes) if (p !== o) { const x = o.x - p.x, z = o.z - p.z, d = Math.hypot(x, z); if (d < 1 && d > .01) { o.x += x / d * dt * 2; o.z += z / d * dt * 2; } } if (w.near(o, h, .32)) w.hurt(o); } if (o.good) { o.spin = w.time * 3; if ((o.t -= dt) < 0) o.gone = true; o.hide = o.t < 2 && o.t * 6 % 1 > .5; if (w.near(o, h, .5)) { w.power = Math.min(12, w.power + 1); w.take(o, 5); } } }
        w.cam.x = h.x * .25; w.cam.z = h.z * .25;
      } },

    // collect everything in a maze while they look for you
    maze: { view: "top", tall: 18.5, wide: 17.5, half: 8.7, steep: 1, goal: s => `Find all the ${s.goods} in the maze, and stay away from ${s.bads}.`, keys: "Arrow keys or W A S D to walk", touch: "Swipe the way you want to go",
      setup(w) { this.build(w); },
      build(w) {
        const N = w.N = 13, open = w.open = [...Array(N)].map(() => Array(N).fill(false)), dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], go = [[1, 1]]; open[1][1] = true;
        while (go.length) { const [x, z] = go.at(-1), l = dirs.filter(([a, b]) => { const p = x + a * 2, q = z + b * 2; return p > 0 && q > 0 && p < N && q < N && !open[p][q]; }); if (!l.length) { go.pop(); continue; } const [a, b] = w.pick(l); open[x + a][z + b] = open[x + a * 2][z + b * 2] = true; go.push([x + a * 2, z + b * 2]); }
        for (let i = 0; i < 90; i++) { const x = 1 + w.rnd(N - 2) | 0, z = 1 + w.rnd(N - 2) | 0; if (!open[x][z] && (x + z) % 2 && w.things) { const side = x % 2 === 0 ? open[x - 1][z] && open[x + 1][z] : open[x][z - 1] && open[x][z + 1]; if (side && Math.random() < .3) open[x][z] = true; } }
        w.things = [w.hero, ...w.bits]; const C = 1.32, at = i => (i - (N - 1) / 2) * C; w.at = at; for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) if (!open[x][z]) w.add({ box: true, x: at(x), z: at(z), y: .45, w: C, h: 1, d: C, c: w.spec.colors[w.level % w.spec.colors.length] });
        const c = Math.floor(N / 2) | 1; Object.assign(w.hero, { cx: c, cz: 1, tx: c, tz: 1, q: 1, s: 1.05, x: at(c), z: at(1) }); w.want = null; w.dir = null; const cells = []; for (let x = 1; x < N; x++) for (let z = 1; z < N; z++) if (open[x][z] && Math.hypot(x - c, z - 1) > 2) cells.push([x, z]);
        for (let i = 0; i < 7 + Math.min(5, w.level); i++) { const [[x, z]] = cells.splice(w.rnd(cells.length) | 0, 1); w.good({ x: at(x), z: at(z), y: 0, s: .85 }); }
        const deep = cells.filter(([x, z]) => z > N * .55); for (let i = 0; i < Math.min(4, 1 + Math.ceil(w.level / 2)); i++) { const [x, z] = w.pick(deep); w.add({ g: w.spec.bad, bad: true, stay: true, s: 1.05, x: at(x), z: at(z), y: 0, cx: x, cz: z, tx: x, tz: z, q: 1, v: 2.1 + Math.min(1.6, w.level * .22) }); }
      },
      walk(w, o, v, dt, choose) { if (o.q >= 1) { o.cx = o.tx; o.cz = o.tz; const d = choose(); if (d) { o.tx = o.cx + d[0]; o.tz = o.cz + d[1]; o.q = 0; o.dir = d; if (d[0]) o.flip = d[0] > 0; } } if (o.q < 1) { o.q = Math.min(1, o.q + v * dt / 1.32); o.x = w.at(o.cx + (o.tx - o.cx) * o.q); o.z = w.at(o.cz + (o.tz - o.cz) * o.q); o.sq = Math.sin(w.time * 14) * .05; } },
      step(w, dt) {
        const h = w.hero, can = (o, d) => d && w.open[o.tx + d[0]]?.[o.tz + d[1]]; const x = w.dx, z = w.dz; if (w.hop) { w.want = [w.hop.x, w.hop.z]; w.hop = null; } if (Math.abs(x) > .4 || Math.abs(z) > .4) { const a = [Math.sign(x), 0], b = [0, Math.sign(z)]; w.want = Math.abs(x) > .4 && Math.abs(z) > .4 ? (h.dir && h.dir[0] ? b : a) : Math.abs(x) > .4 ? a : b; if (h.q >= 1 && !can(h, w.want)) w.want = Math.abs(x) > .4 && can(h, a) ? a : Math.abs(z) > .4 && can(h, b) ? b : w.want; } else if (!touch) w.want = null;
        if (h.q < 1 && w.want && h.dir && w.want[0] === -h.dir[0] && w.want[1] === -h.dir[1]) { [h.cx, h.tx, h.cz, h.tz, h.q, h.dir] = [h.tx, h.cx, h.tz, h.cz, 1 - h.q, w.want]; if (h.dir[0]) h.flip = h.dir[0] > 0; }
        this.walk(w, h, 5.2, dt, () => can(h, w.want) ? w.want : touch && can(h, h.dir) && w.want ? h.dir : null);
        for (const o of w.things) { if (o.bad) { this.walk(w, o, o.v, dt, () => { const l = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(d => can(o, d)), ahead = l.filter(d => !(o.dir && d[0] === -o.dir[0] && d[1] === -o.dir[1])), s = ahead.length ? ahead : l; return Math.random() < Math.min(.8, .45 + w.level * .05) && w.time > 3 ? s.reduce((a, b) => Math.hypot(o.tx + a[0] - h.tx, o.tz + a[1] - h.tz) <= Math.hypot(o.tx + b[0] - h.tx, o.tz + b[1] - h.tz) ? a : b) : w.pick(s); }); if (w.near(o, h, .36) && w.hurt(o)) { const f = Math.floor(w.N / 2) | 1; Object.assign(h, { cx: f, cz: 1, tx: f, tz: 1, q: 1, x: w.at(f), z: w.at(1) }); w.want = null; w.safe = 2.5; } } if (o.good) { o.spin = w.time * 2; if (w.near(o, h, .4)) w.take(o); } }
        if (!w.things.some(o => o.good && !o.gone)) { w.gain(50); w.next("Maze " + (w.level + 1)); w.safe = 2.5; this.build(w); }
      } },

    // drop blocks on a tower
    stack: { view: "side", tall: 16, wide: 11, goal: s => `Stack the ${s.goods} as high as you can. What sticks out falls off, and a miss costs a life.`, keys: "Space, Enter or a click to drop", touch: "Tap to drop",
      setup(w) { w.h = 0; w.last = { x: 0, w: 4.4 }; w.add({ box: true, x: 0, y: -5.4, z: 0, w: 5.4, h: 2, d: 3.4, c: w.spec.pathColor }); w.hero.y = -3.6; w.row = 0; this.next(w); },
      next(w) { const side = w.row % 2 ? 1 : -1; w.now = w.add({ box: true, x: side * 5, y: -3.95 + w.row * .9, z: 0, w: w.last.w, h: .86, d: 2.6, c: Draw.mix(w.spec.goodColor, w.spec.colors[w.row % w.spec.colors.length], .45) }); w.sign = w.add({ g: w.spec.good, x: 0, y: 0, z: -1.45, s: .8, r: 0 }); w.dir = -side; w.v = 3.4 + Math.min(5, w.row * .11); },
      step(w, dt) {
        const n = w.now, h = w.hero; if (n) { n.x += w.dir * w.v * dt; if (Math.abs(n.x) > 5) { n.x = Math.sign(n.x) * 5; w.dir *= -1; } w.sign.x = n.x; w.sign.y = n.y; w.sign.z = -1.35; }
        if (w.pressed && n) {
          const off = n.x - w.last.x, left = n.w - Math.abs(off), sign = w.sign; if (left < .25) { n.fall = sign.fall = 1; w.safe = 0; w.hurt(); w.now = null; if (!w.over) { w.last = { x: w.last.x, w: Math.max(w.last.w, 2) }; w.row++; w.row--; this.next(w); } }
          else { const nice = Math.abs(off) < .16; if (nice) { n.x = w.last.x; w.combo++; w.gain(20 + Math.min(5, w.combo) * 5, n); w.sound.get(w.combo); w.ui.say("Perfect!"); w.puff(n, w.spec.goodColor, 14); if (w.combo >= 3) n.w = Math.min(4.4, n.w + .4); } else { w.combo = 0; const cut = w.add({ box: true, x: n.x + Math.sign(off) * (left / 2 + Math.abs(off) / 2 - Math.abs(off) / 2) + Math.sign(off) * Math.abs(off) / 2, y: n.y, z: 0, w: Math.abs(off), h: .86, d: 2.6, c: n.c, fall: 1 }); n.x = w.last.x + off / 2; cut.x = n.x + Math.sign(off) * (left / 2 + Math.abs(off) / 2); n.w = left; w.gain(10, n); w.sound.thud(); }
            sign.x = n.x; if (n.w < .8) sign.s = n.w * .8; w.last = { x: n.x, w: n.w }; w.row++; h.to = [n.x, n.y + .43 + h.s / 2]; h.sq = .3; if (w.row % 10 === 0) w.next(w.row + " high!"); this.next(w); }
        }
        for (const o of w.things) if (o.fall) { o.fall += dt * 25; o.y -= o.fall * dt; if (o.y < w.cam.y - 14) o.gone = true; }
        if (h.to) { h.flip = h.to[0] > h.x; h.x += (h.to[0] - h.x) * Math.min(1, dt * 12); h.y += (h.to[1] - h.y) * Math.min(1, dt * 12); } h.sq = (h.sq || 0) * .92; w.cam.y += (Math.max(0, w.row * .9 - 3.4) - w.cam.y) * Math.min(1, dt * 4); if (w.row % 6 === 5 && w.row !== w.passed) { w.passed = w.row; const b = w.bad({ x: -8, y: w.cam.y + 5, z: 3, s: 1.5 }); b.v = 3; } for (const o of w.things) if (o.v && o.bad) { o.x += o.v * dt; o.flip = true; if (o.x > 9) o.gone = true; }
      } },

    // things fall, catch the right ones
    catch: { view: "side", tall: 16, wide: 11, goal: s => `Catch the ${s.goods} and let ${s.bads} fall. Every 5 in a row is worth more.`, keys: "Arrow keys or A and D to move", touch: "Drag left and right to move",
      setup(w) { w.wait = .6; w.hero.y = -5.5; w.hero.s = 1.9; w.got = 0; w.add({ box: true, x: 0, y: -7.5, z: 0, w: 60, h: 2.1, d: 5, c: w.spec.pathColor }); },
      step(w, dt) {
        const h = w.hero; h.x = clamp(h.x + (w.dx * 10.5 + w.gust) * dt, -4.9, 4.9); lean(h, w.dx, dt); h.sq = (h.sq || 0) * .88; if (Math.abs(w.dx) > .2) h.y = -5.5 + Math.abs(Math.sin(w.time * 13)) * .22; else h.y = -5.5;
        if ((w.wait -= dt) < 0) { w.wait = Math.max(.36, 1.05 - w.hard * .42) * w.rnd(.8, 1.2); const x = clamp(h.x + w.rnd(-5, 5), -4.7, 4.7), v = 3.6 + Math.min(5, w.hard * 2.6) + w.rnd(0, 1), sway = w.hard > .5 && Math.random() < .35 ? w.rnd(1, 2) : 0; (Math.random() < Math.min(.45, .2 + w.hard * .18) ? w.bad({ x, y: 9, s: 1.3, v, sway, x0: x }) : w.good({ x, y: 9, s: 1.25, v, sway, x0: x })); }
        for (const o of w.things) if (o.v) { o.y -= o.v * dt; o.r = (o.r || 0) + dt * (o.good ? 1.2 : -2); if (o.sway) o.x = clamp(o.x0 + Math.sin(w.time * 2 + o.x0) * o.sway, -4.9, 4.9); if (w.near(o, h, .43)) { if (o.good) { h.sq = .22; w.take(o, 10 + Math.min(4, Math.floor(w.combo / 5)) * 5); if (++w.got % 20 === 0) w.next(); } else w.hurt(o); } else if (o.y < -6) { if (o.good) { w.combo = 0; w.puff(o, w.spec.goodColor, 4); } o.gone = true; } }
      } },

    // rise and sink through the gaps
    fly: { view: "side", tall: 15, wide: 12, goal: s => `Fly through the gaps. Collect ${s.goods} and stay clear of ${s.bads}.`, keys: "Hold Space, the up arrow or the mouse button to rise, let go to sink", touch: "Hold to rise, let go to sink",
      setup(w) { w.vy = 3; w.next_ = 9; w.gap = 0; w.gone_ = 0; w.hero.flip = true; w.edge = [1, -1].map(q => w.add({ box: true, x: 0, y: q * 8.1, z: 0, w: 46, h: 1.8, d: 3, c: w.spec.pathColor })); },
      step(w, dt) {
        const h = w.hero, v = 5 + Math.min(4.5, w.hard * 2.4); h.x += v * dt; const up = w.keys.act || w.keys.up || w.held; w.vy += (up ? 24 : -20) * dt + w.gust * dt * 1.6; w.vy = clamp(w.vy, -8, 7.5); h.y += w.vy * dt; h.r = clamp(w.vy * .06, -.5, .5); if (h.y > 6.5 || h.y < -6.5) { h.y = clamp(h.y, -6.5, 6.5); w.vy = 0; } if (up && Math.random() < .3) w.puff({ x: h.x - .6, y: h.y - .3, z: 0 }, "#ffffff", 1);
        while (w.next_ < h.x + 24) { const size = Math.max(3.7, 5.8 - w.hard * 1.1), y = clamp(w.gap + w.rnd(-3.6, 3.6), -6.8 + size / 2, 6.8 - size / 2); w.gap = y; const c = w.pick(w.spec.colors); for (const q of [1, -1]) { const a = y + q * size / 2, b = q * 7.6, len = Math.abs(b - a); w.add({ box: true, wall: true, x: w.next_, y: (a + b) / 2, z: 0, w: 1.7, h: len, d: 2, c }); } w.add({ box: true, hide: true, door: true, x: w.next_, y, z: 0, w: 1, h: 1, d: 1, c }); if (Math.random() < .8) w.good({ x: w.next_ + w.rnd(-.4, 2.5), y: y + w.rnd(-size / 5, size / 5) }); if (w.hard > .15 && Math.random() < .35 + w.hard * .15) { const y0 = w.rnd(-4.5, 4.5); w.bad({ x: w.next_ + 4.3, y: y0, y0, s: 1.25 }); } w.next_ += Math.max(7.6, 9.4 - w.hard); }
        for (const o of w.things) { if (o.wall && Math.abs(o.x - h.x) < o.w / 2 + h.s * .28 && Math.abs(o.y - h.y) < o.h / 2 + h.s * .26) w.hurt(o); if (o.good) { o.spin = w.time * 3; if (w.near(o, h, .45)) w.take(o); } if (o.bad) { o.y = o.y0 + Math.sin(w.time * 2 + o.x) * 1.1; if (w.near(o, h, .32)) w.hurt(o); } if (o.door && o.x < h.x) { o.gone = true; w.gain(5); if (++w.gone_ % 15 === 0) w.next(w.gone_ + " gaps!"); } if (!o.hero && o.x < h.x - 16 && !w.edge.includes(o)) o.gone = true; }
        w.cam.x = h.x + Math.min(4, w.vw * .22); for (const e of w.edge) e.x = w.cam.x;
      } },

    // eat what is smaller, avoid what is bigger
    eat: { view: "top", tall: 17.5, wide: 13, half: 8.4, steep: 1, goal: s => `Eat ${s.goods} to grow. Eat ${s.bads} that are smaller than you, and flee from the bigger ones.`, keys: "Arrow keys or W A S D to move", touch: "Drag to move",
      setup(w) { w.hero.s = 1.2; w.full = 0; for (let i = 0; i < 9; i++) this.spawn(w, true); KINDS.shoot.floor(w); w.wait = 2; }, spawn(w, good) { let x, z; do { x = w.rnd(-7.2, 7.2); z = w.rnd(-7.2, 7.2); } while (Math.hypot(x - w.hero.x, z - w.hero.z) < 4.5); if (good) return w.good({ x, z, y: 0, s: .8 }); const s = w.hero.s * w.pick([.6, .7, 1.4, 1.6 + Math.min(.4, w.hard * .3)]); return w.add({ g: w.spec.bad, bad: true, stay: true, x, z, y: 0, s: 0, full: clamp(s, .7, 3.6), a: w.rnd(TAU), v: w.rnd(1.3, 2) + Math.min(1.2, w.hard * .7), born: .9 }); },
      step(w, dt) {
        const h = w.hero, n = Math.hypot(w.dx, w.dz), k = n > 1 ? 1 / n : 1, v = 6.4 - h.s * .5; h.x = clamp(h.x + (w.dx * k * v + w.gust) * dt, -7.2, 7.2); h.z = clamp(h.z + w.dz * k * v * dt, -7.2, 7.2); lean(h, w.dx, dt); h.sq = (h.sq || 0) * .9;
        const bads = w.things.filter(o => o.bad); if ((w.wait -= dt) < 0 && bads.length < 5 + Math.min(5, w.hard * 3)) { w.wait = Math.max(.9, 2.2 - w.hard * .6); this.spawn(w, false); } if (w.things.filter(o => o.good).length < 7) this.spawn(w, true);
        const grow = (q, o, p) => { w.take(o, p); h.sq = .25; h.s += q; if (h.s > 3.1) { h.s = 1.2; w.gain(100); w.safe = 2; w.next("Full! Level " + (w.level + 1)); w.puff(h, w.spec.goodColor, 24); for (const b of bads) b.gone = true; } };
        for (const o of w.things) { if (o.good && w.near(o, h, .42)) grow(.05, o, 5); if (o.bad) { if (o.born > 0) { o.born -= dt; o.s = o.full * (1 - Math.max(0, o.born) / .9); continue; } const more = o.s > h.s, d = Math.hypot(h.x - o.x, h.z - o.z), to = Math.atan2(h.z - o.z, h.x - o.x); if (d < 5) o.a += Math.sin((more ? to : to + Math.PI) - o.a) * dt * 2.4; else o.a += w.rnd(-2, 2) * dt; o.x += Math.cos(o.a) * o.v * dt; o.z += Math.sin(o.a) * o.v * dt; if (Math.abs(o.x) > 7.3) { o.x = Math.sign(o.x) * 7.3; o.a = Math.PI - o.a; } if (Math.abs(o.z) > 7.3) { o.z = Math.sign(o.z) * 7.3; o.a = -o.a; } o.flip = Math.cos(o.a) > 0; o.sq = more ? Math.sin(w.time * 12) * .06 : 0; if (d < (o.s + h.s) * .35) { if (more) { if (w.hurt(o)) h.s = Math.max(1, h.s - .25); } else grow(.12, o, 20); } } }
        w.cam.x = h.x * .25; w.cam.z = h.z * .25;
      } },

    // bounce a ball against the blocks
    smash: { view: "side", tall: 17, wide: 11.5, goal: s => `Bounce the ball and smash every block. ${s.Bads} drop out of some of them, so stay clear.`, keys: "Arrow keys or A and D to move, Space to launch", touch: "Drag to move, tap to launch",
      setup(w) { w.hero.s = 1.5; w.pad = w.add({ box: true, x: 0, y: -6, z: 0, w: 2.9, h: .5, d: 1.4, c: w.spec.goodColor }); w.ball = w.add({ g: w.spec.good, x: 0, y: -5, z: 0, s: .95 }); for (const q of [-1, 1]) w.add({ box: true, x: q * 5.85, y: 0, z: 0, w: .4, h: 17, d: 1.5, c: w.spec.pathColor }); this.wall(w); },
      wall(w) { const kind = (w.level + w.spec.seed) % 4; for (let r = 0; r < Math.min(7, 4 + w.level); r++) for (let i = 0; i < 6; i++) { if (kind === 1 && (r + i) % 2) continue; if (kind === 2 && (i === 2 || i === 3) && r % 3 === 1) continue; if (kind === 3 && (i < r - 3 || i > 8 - r)) continue; w.add({ box: true, brick: true, x: -4.5 + i * 1.8, y: 6.8 - r * .92, z: 0, w: 1.66, h: .76, d: 1.2, c: w.spec.colors[r % w.spec.colors.length], full: Math.random() < .16, gift: Math.random() < .14 }); } w.stuck = 1.6; },
      step(w, dt) {
        const h = w.hero, p = w.pad, b = w.ball; p.x = clamp(p.x + (w.dx * 11 + w.gust) * dt, -5.6 + p.w / 2, 5.6 - p.w / 2); lean(h, w.dx, dt); h.x = p.x; h.y = p.y - 1.05; b.r = (b.r || 0) - dt * 4; const v = 7.6 + Math.min(4.5, w.hard * 2.2 + (w.level - 1) * .5);
        if (w.stuck > 0) { b.x = p.x; b.y = p.y + .75; w.stuck -= dt; if (w.pressed || w.stuck <= 0) { w.stuck = 0; w.bx = w.rnd(.25, .5) * w.pick([-1, 1]); w.by = 1; w.sound.jump(); } }
        else for (let i = 0; i < 3; i++) {
          const n = Math.hypot(w.bx, w.by), q = dt / 3 * v / n; b.x += w.bx * q; b.y += w.by * q; if (Math.abs(b.x) > 5.2) { b.x = Math.sign(b.x) * 5.2; w.bx = -Math.sign(b.x) * Math.abs(w.bx); w.sound.thud(); } if (b.y > 7.9) { b.y = 7.9; w.by = -Math.abs(w.by); }
          if (w.by < 0 && Math.abs(b.y - p.y - .5) < .3 && Math.abs(b.x - p.x) < p.w / 2 + .35) { w.by = 1; w.bx = clamp((b.x - p.x) / (p.w / 2), -1, 1) * 1.25; w.combo = 0; w.sound.jump(); h.sq = .25; }
          const o = w.things.find(o => o.brick && !o.gone && Math.abs(o.x - b.x) < o.w / 2 + .38 && Math.abs(o.y - b.y) < o.h / 2 + .38); if (o) { const ox = o.w / 2 + .38 - Math.abs(o.x - b.x), oy = o.h / 2 + .38 - Math.abs(o.y - b.y); if (ox < oy) { w.bx = Math.sign(b.x - o.x) * Math.abs(w.bx); b.x += Math.sign(b.x - o.x) * ox; } else { w.by = Math.sign(b.y - o.y) * Math.abs(w.by); b.y += Math.sign(b.y - o.y) * oy; } o.gone = true; w.combo++; w.gain(10 + Math.min(5, w.combo) * 2, o); w.sound.get(w.combo); w.puff(o, o.c, 9); if (o.full) w.bad({ x: o.x, y: o.y, s: 1.05, v: 3.6 }); else if (o.gift) w.good({ x: o.x, y: o.y, s: .8, v: 3 }); if (!w.things.some(o => o.brick && !o.gone)) { w.gain(50); w.next(); this.wall(w); break; } }
        }
        if (Math.abs(w.by) < .25) w.by = .25 * (Math.sign(w.by) || 1); h.sq = (h.sq || 0) * .9;
        for (const o of w.things) if (o.v) { o.y -= o.v * dt; const on = Math.abs(o.y - p.y) < .7 && Math.abs(o.x - p.x) < p.w / 2 + .3; if (on && o.bad) w.hurt(o); else if (on && o.good) { w.take(o, 20); p.w = Math.min(4.2, p.w + .4); } if (o.y < -9) o.gone = true; } if (b.y < -8.6) { w.safe = 0; w.hurt(); p.w = 2.9; w.stuck = 1.6; }
      } },
  };

  // ----- a game on the screen: canvas, words on top, keys and fingers -----
  function complete(s) {
    const place = Words.PLACES[s.place], kind = KINDS[s.kind], c = s.look === "neon" ? ["#ff3fa4", "#28e0ff", "#b6ff3c", "#ffd23c", "#9a6bff"] : s.look === "retro" ? ["#d94f4f", "#3f7fd9", "#e0b030", "#4fae5a", "#9a55c0"] : s.look === "real" ? ["#a65a42", "#6d8791", "#b59a5e", "#5f8a5b", "#7c6a94"] : ["#ff5b4a", "#2fa9d8", "#ffc233", "#45bb6c", "#9b62ee"], many = Words.many, cap = t => t[0].toUpperCase() + t.slice(1);
    return { ...s, place, tall: kind.tall, wide: kind.wide, half: kind.half || 0, steep: kind.steep, colors: c.map((_, i) => c[(i + s.seed) % 5]), goodColor: Draw.average(s.good), badColor: Draw.average(s.bad), pathColor: place.path, landColor: place.land, landColor2: Draw.mix(place.land, "#ffffff", .09), goods: many(s.good), bads: many(s.bad), Goods: cap(many(s.good)), Bads: cap(many(s.bad)), badOne: Words.nameOf(s.bad) };
  }
  function start(raw, box, onKey) {
    const spec = complete(raw), kind = KINDS[raw.kind], el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const root = el("div", "kit look-" + spec.look), c = el("canvas"), dark = el("div", "dark"), hud = el("div", "hud"), score = el("b", "", "0"), lives = el("span", "lives"), quiet = el("button", "quiet"), say = el("p", "say"), card = el("div", "card"), title = el("h2", "", spec.name), goal = el("p"), how = el("p", "how"), go = el("button", "go", "Play"), pops = el("div", "pops");
    c.setAttribute("aria-label", spec.name); score.setAttribute("aria-label", "Score"); quiet.type = go.type = "button"; hud.append(score, lives, quiet); card.append(title, goal, how, go); root.append(c, dark, pops, hud, say, card); box.replaceChildren(root); dark.hidden = spec.twist !== "dark";
    const key = [raw.kind, raw.hero, raw.good, raw.bad].join(""); let bests = {}; try { bests = JSON.parse(localStorage.getItem(BEST)) || {}; } catch {}
    let state = "ready", w, d, frame = 0, last = 0, sayT = 0, shown = "", stopped = false;
    const ui = {
      say(t) { say.textContent = t; say.classList.remove("on"); void say.offsetWidth; say.classList.add("on"); }, pop(t, o) { if (pops.children.length > 10) return; const [x, y] = d.where(o), p = el("i", "", t); p.style.left = x + "px"; p.style.top = y + "px"; p.onanimationend = () => p.remove(); pops.append(p); },
      end() { state = "over"; const n = Math.floor(w.score), was = bests[key] || 0; if (n > was) { bests[key] = n; const k = Object.keys(bests); if (k.length > 40) delete bests[k[0]]; try { localStorage.setItem(BEST, JSON.stringify(bests)); } catch {} } setTimeout(() => { if (stopped || state !== "over") return; title.textContent = n > was && was ? "New best!" : "Game over"; goal.textContent = n.toLocaleString("en") + " points"; how.textContent = "Your best: " + Math.max(n, was).toLocaleString("en"); go.textContent = "Play again"; card.hidden = false; go.focus({ preventScroll: true }); }, 900); },
    };
    goal.textContent = kind.goal(spec); how.textContent = touch ? kind.touch : kind.keys; const mute = () => { quiet.textContent = w.sound.off ? "Sound off" : "Sound on"; };
    const view = raw.dim === "3D" && window.THREE ? Draw.Deep : Draw.Flat; d = new view(c, spec, kind.view); w = new World(spec, kind, ui); mute();
    const begin = () => { if (state === "play") return; w.sound.on(); if (state === "over") w.reset(); state = "play"; card.hidden = true; last = performance.now(); go.blur(); };
    go.onclick = begin; quiet.onclick = () => { w.sound.on(); w.sound.quiet(!w.sound.off); mute(); quiet.blur(); };
    function draw(dt) {
      w.vw = d.vw; const s = w.shake * .5, cam = { x: w.cam.x + (Math.random() - .5) * s, y: w.cam.y + (Math.random() - .5) * s, z: w.cam.z + (Math.random() - .5) * s }; d.frame(w.things, cam, dt); if (!dark.hidden) { const [x, y] = d.where(w.hero), r = Math.min(box.clientWidth, box.clientHeight), open = state === "play" ? Math.max(.3, .75 - w.time * .025) + Math.sin(w.time * 5) * .008 : .9; dark.style.background = `radial-gradient(circle at ${x}px ${y}px,transparent ${r * open * .55}px,#05030ff2 ${r * open}px)`; }
      const t = Math.floor(w.score) + "|" + w.lives; if (t !== shown) { shown = t; score.textContent = Math.floor(w.score).toLocaleString("en"); lives.textContent = "♥".repeat(Math.max(0, w.lives)) + "♡".repeat(3 - Math.max(0, w.lives)); lives.setAttribute("aria-label", w.lives + " lives"); }
    }
    const loop = t => { frame = requestAnimationFrame(loop); const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (state === "play") { w.step(dt); w.sound.tune(w.burst > 0); } else if (state === "over") { for (const b of w.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 14 * dt; } w.shake = Math.max(0, w.shake - dt); } draw(dt); };
    // keys
    const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "act", Enter: "act" }, HOP = { left: { x: -1, z: 0 }, right: { x: 1, z: 0 }, up: { x: 0, z: 1 }, down: { x: 0, z: -1 } };
    const typing = e => e.target.closest?.("dialog,input,textarea,a") || (e.target.closest?.("button") && e.target !== go); const down = e => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === "KeyM") return quiet.onclick(); const k = KEYS[e.code]; if (!k) return; e.preventDefault(); if (e.repeat) return; if (state !== "play") { if (k === "act" && !card.hidden) begin(); return; } w.keys[k] = true; if (HOP[k] && raw.kind === "cross") w.hop = HOP[k]; if (k === "act" || (k === "up" && raw.kind === "run")) w.pressed = true; };
    const up = e => { const k = KEYS[e.code]; if (k) w.keys[k] = false; }, clear = () => { w.keys = {}; w.pull = { x: 0, z: 0 }; w.held = false; finger = null; };
    // fingers: drag from anywhere is a joystick, a tap is the button. A mouse only presses the button
    let finger = null; c.onpointerdown = e => { if (state !== "play") return; w.held = true; finger = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), mouse: e.pointerType === "mouse" }; c.setPointerCapture(e.pointerId); if (finger.mouse || raw.kind === "stack" || raw.kind === "fly") w.pressed = true; };
    c.onpointermove = e => { if (!finger || e.pointerId !== finger.id || finger.mouse) return; const x = e.clientX - finger.x, y = e.clientY - finger.y, far = Math.hypot(x, y); if (raw.kind === "maze" || raw.kind === "cross") { if (far > 26) { const q = Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), z: 0 } : { x: 0, z: -Math.sign(y) }; w.hop = q; finger.x = e.clientX; finger.y = e.clientY; finger.used = true; } return; } const R = 46; w.pull = { x: clamp(x / R, -1, 1), z: clamp(-y / R, -1, 1) }; if (far > R * 1.3) { finger.x += x * (1 - R * 1.3 / far); finger.y += y * (1 - R * 1.3 / far); } if (Math.hypot(e.clientX - finger.x0, e.clientY - finger.y0) > 14) finger.used = true; };
    c.onpointerup = c.onpointercancel = e => { if (!finger || e.pointerId !== finger.id) return; if (!finger.used && !finger.mouse && performance.now() - finger.t < 350) { if (raw.kind === "cross") w.hop = { x: 0, z: 1 }; w.pressed = true; } finger = null; w.held = false; w.pull = { x: 0, z: 0 }; }; c.oncontextmenu = e => e.preventDefault();
    const seen = new ResizeObserver(() => { d.resize(); draw(0); }); seen.observe(box); addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", clear);
    const hidden = () => { if (document.hidden) w.sound.a?.suspend?.(); else { last = performance.now(); if (state === "play") w.sound.a?.resume?.(); } }; document.addEventListener("visibilitychange", hidden); frame = requestAnimationFrame(loop); go.focus({ preventScroll: true });
    return { stop() { stopped = true; cancelAnimationFrame(frame); seen.disconnect(); removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", clear); document.removeEventListener("visibilitychange", hidden); w.sound.a?.close?.(); d.end(); root.remove(); }, get world() { return w; }, get state() { return state; }, begin, pause(v) { if (v && state === "play") { state = "wait"; clear(); } else if (!v && state === "wait") { state = "play"; last = performance.now(); } }, focus() { document.activeElement?.blur?.(); if (!card.hidden) go.focus({ preventScroll: true }); } };
  }
  return { start, KINDS };
})();
