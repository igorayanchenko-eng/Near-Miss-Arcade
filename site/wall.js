// The homepage's blocks: moving previews, "Surprise me", and the tiny dodging game in the title block.
"use strict";
{
  const games = [...document.querySelectorAll(".game")];

  // ----- a short clip plays while the mouse (or the keyboard) is on a block. Not on phones, where it would only cost data -----
  const still = matchMedia("(prefers-reduced-motion:reduce)"), mouse = matchMedia("(hover:hover)");
  for (const g of games) {
    const v = g.querySelector("video"); let here = false;
    const on = () => {
      if (still.matches || !mouse.matches || navigator.connection?.saveData) return;
      here = true; if (!v.src) v.src = v.dataset.src;
      v.play().then(() => { if (here) v.classList.add("on"); else v.pause(); }).catch(() => {});
    };
    const off = () => { here = false; v.classList.remove("on"); v.pause(); };
    g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
    g.addEventListener("pointerleave", off); g.addEventListener("blur", off);
  }
  document.getElementById("luck").onclick = () => games[Math.random() * games.length | 0].click();

  // ----- the dodging game. Your ball follows the mouse or finger. A brick that slips past close by is a near miss, a hit starts you over -----
  const box = document.getElementById("title"), c = document.getElementById("field"), g = c.getContext("2d"), say = document.getElementById("say"), bestE = document.getElementById("best");
  const COLORS = [["#ffc72e","#b57f00"],["#24104a","#0f0524"],["#2fb469","#17703d"],["#23a9b8","#0d6470"],["#ffffff","#d9b3ae"]], R = 9, CLOSE = 20, KEY = "nma-near-misses";
  let W = 0, H = 0, bricks = [], pops = [], bits = [], score = 0, best = 0, me = null, ball = {x:0, y:0}, trail = [], due = 0, hurt = 0, last = 0, frame = 0, seen = true;
  try { best = +localStorage.getItem(KEY) || 0; } catch {}
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2), was = W; W = c.clientWidth; H = c.clientHeight; c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); if (!was) ball = {x:W * .3, y:H * .72}; if (still.matches) draw(); };
  const roof = () => H * .5;                                    // bricks fly below the title
  const tell = () => { say.textContent = score === 1 ? "1 near miss" : score + " near misses"; bestE.textContent = best ? "Best " + best : ""; };
  function brick(x = W + 30) { const s = 20 + Math.random() * 16, room = H - 34 - roof() - s; bricks.push({x, y:roof() + Math.random() * room, s, v:(190 + Math.random() * 120 + Math.min(score, 40) * 5) * (W < 500 ? .75 : 1), c:COLORS[Math.random() * COLORS.length | 0], gap:1e9}); }
  // distance from the ball to the nearest edge of a brick
  const gap = b => Math.hypot(Math.max(b.x - ball.x, 0, ball.x - b.x - b.s), Math.max(b.y - ball.y, 0, ball.y - b.y - b.s)) - R;
  function step(dt) {
    if ((due -= dt) < 0) { brick(); due = (W < 500 ? .62 : .42) * (.6 + Math.random() * .8) / (1 + Math.min(score, 40) * .015); }
    let tx, ty;
    if (me) { tx = me.x; ty = me.y; }
    else {                                                      // nobody is playing: the ball looks after itself, and cuts it fine
      tx = W * .3; ty = ball.y; const near = bricks.filter(b => b.x + b.s > ball.x - 14 && b.x < ball.x + 150).sort((a, b) => a.x - b.x)[0];
      if (near) { const up = near.y - R - 7, down = near.y + near.s + R + 7; if (ball.y > up && ball.y < down) ty = (ball.y < near.y + near.s / 2 && up > roof() || down > H - 34) ? up : down; }
    }
    const q = 1 - Math.exp(-(me ? 26 : 9) * dt); ball.x += (Math.max(R, Math.min(W - R, tx)) - ball.x) * q; ball.y += (Math.max(roof() - R, Math.min(H - R - 4, ty)) - ball.y) * q;
    trail.push({x:ball.x, y:ball.y}); if (trail.length > 14) trail.shift(); for (const t of trail) t.x -= 190 * dt;
    hurt = Math.max(0, hurt - dt);
    for (const b of bricks) {
      b.x -= b.v * dt; const d = gap(b); b.gap = Math.min(b.gap, d);
      if (d < 0 && !hurt) { b.hit = true; hurt = .9; for (let i = 0; i < 14; i++) { const a = Math.random() * 6.3, v = 60 + Math.random() * 160; bits.push({x:ball.x, y:ball.y, a:Math.cos(a) * v, b:Math.sin(a) * v, t:.6, c:b.c[0]}); } if (me) { score = 0; tell(); say.textContent = "Hit! Try again"; } }
      if (!b.done && b.x + b.s < ball.x - R) { b.done = true; if (!b.hit && !hurt && b.gap < CLOSE) { pops.push({x:ball.x, y:ball.y - 18, t:.8}); if (me) { score++; if (score > best) { best = score; try { localStorage.setItem(KEY, best); } catch {} } tell(); } } }
    }
    bricks = bricks.filter(b => b.x > -60 && !b.hit); for (const p of pops) { p.t -= dt; p.y -= 26 * dt; } pops = pops.filter(p => p.t > 0);
    for (const b of bits) { b.t -= dt; b.x += b.a * dt; b.y += b.b * dt; b.b += 300 * dt; } bits = bits.filter(b => b.t > 0);
  }
  function draw() {
    g.clearRect(0, 0, W, H);
    for (const b of bricks) { g.fillStyle = b.c[1]; g.beginPath(); g.roundRect(b.x, b.y + 5, b.s, b.s, 6); g.fill(); g.fillStyle = b.c[0]; g.beginPath(); g.roundRect(b.x, b.y, b.s, b.s, 6); g.fill(); }
    trail.forEach((t, i) => { g.globalAlpha = i / trail.length * .45; g.fillStyle = "#fff"; g.beginPath(); g.arc(t.x, t.y, R * i / trail.length, 0, 7); g.fill(); }); g.globalAlpha = 1;
    if (!hurt || hurt * 12 % 2 > 1) { g.fillStyle = "#fff"; g.strokeStyle = "#24104a"; g.lineWidth = 3; g.beginPath(); g.arc(ball.x, ball.y, R, 0, 7); g.fill(); g.stroke(); }
    for (const b of bits) { g.globalAlpha = Math.min(1, b.t * 3); g.fillStyle = b.c; g.fillRect(b.x - 3, b.y - 3, 6, 6); }
    g.font = '400 17px "Dela Gothic One","Arial Black",sans-serif'; g.textAlign = "center"; g.lineWidth = 5; g.lineJoin = "round"; g.strokeStyle = "#24104a"; g.fillStyle = "#ffc72e";
    for (const p of pops) { g.globalAlpha = Math.min(1, p.t * 4); const x = Math.max(70, Math.min(W - 70, p.x)), y = Math.max(roof() + 14, p.y); g.strokeText("Near miss!", x, y); g.fillText("Near miss!", x, y); } g.globalAlpha = 1;
  }
  const loop = t => { frame = 0; const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; step(dt); draw(); go(); };
  // it rests when the block is off the screen, and only moves for a player if they asked their computer for less motion
  const go = () => { if (!frame && seen && !document.hidden && (me || !still.matches)) frame = requestAnimationFrame(loop); };
  const move = e => { const r = c.getBoundingClientRect(); if (!me) { score = 0; hurt = .6; tell(); } me = {x:e.clientX - r.left, y:e.clientY - r.top}; go(); };
  const leave = () => { me = null; };
  box.addEventListener("pointermove", move); box.addEventListener("pointerdown", move); box.addEventListener("pointerleave", leave); box.addEventListener("pointercancel", leave); box.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") leave(); });
  new IntersectionObserver(es => { seen = es.at(-1).isIntersecting; last = performance.now(); go(); }).observe(box);
  document.addEventListener("visibilitychange", () => { last = performance.now(); go(); });
  new ResizeObserver(size).observe(c); size(); for (let i = 0; i < 5; i++) brick(W * (.45 + i * .13)); draw();
  setTimeout(() => { if (!me && !score) say.textContent = mouse.matches ? "Dodge the bricks with your mouse" : "Drag here to dodge the bricks"; }, 3500);
}
