// Surfing against another person in Down the Line. It builds on the game itself (S, G, SPOTS, play and so on) and on race.js.
// Both surf for two minutes, and the higher score wins. Each browser runs its own wave, and both waves start out the same.
// 20 times a second each player tells the other where they are on the wave. The other surfer is drawn at that place on your wave.
{
  const EVERY = .05, BEHIND = .12;   // seconds between messages, and how far in the past the other surfer is drawn, so they always move smoothly
  const real = {play, menu, advance, finish, openSettings, addSection}, CONTEST = MODES.find(m => m.id === "contest");
  let twin = null, q = null, tape = [], sent = -1, dice = null, outfit = {...LOOK}, before = null, over = null;

  const R = window.makeRace({
    id:"surf", title:"Surf against someone", about:"Two minutes on the wave, live. The higher score wins, and falling only costs you time.", pickText:"Pick a place",
    places:SPOTS.map(s => ({name:s.name, note:s.note.split(". ")[0].replace(/\.$/,"")})),
    colours:{round:"26px", panel:"#fff", text:"#04303c", quiet:"#d8f1f0", on:"#04303c", onText:"#fff", edge:"#04303c55", field:"#fff", hot:"#ff5b45", hotText:"#2b0500", ring:"#ff5b45", glass:"#04303ce6", title:'400 34px/1.05 Shrikhand,"Arial Black",sans-serif', number:'400 58px/1.1 Shrikhand,"Arial Black",sans-serif'},
    look:() => LOOK, dressed:look => { for (const o of OPTIONS) if (Number.isInteger(look[o.id]) && (o.items||o.colors)[look[o.id]] !== undefined) outfit[o.id] = look[o.id]; if (twin) asRival(dress); },
    hideMenu() { if (mode !== "menu") { restore(); real.menu(); } $("menu").hidden = true; $("hint").hidden = true; },
    showMenu() { restore(); real.menu(); $("race0").focus({preventScroll:true}); },
    load(i, seat, ready) {
      before ||= {spot:SPOT, mode:MODE, dev:$("dev").checked}; $("dev").checked = false; tape = []; sent = -1; over = null; SPOT = SPOTS[i]; MODE = CONTEST;
      let n = R.k*7919+i*131+[...R.code].reduce((a,c) => a*31+c.charCodeAt(0)|0,7)&0x7fffffff; n ||= 1; dice = () => (n = n*48271%2147483647)/2147483647;      // the same waves for both, to begin with
      setTimeout(() => {
        if (R.phase !== "loading") return; if (paused) real.openSettings(false); real.play(); S = newSurfer(seat ? 32 : 26); G.rivals = [{name:"Rival", score:0, waves:[]}]; $("pop").hidden = true; sayT = 0;
        makeRival(); q = newSurfer(seat ? 26 : 32); q.safe = -1; twin.body.who = null; real.advance(1e-4); moveRival(0); twin.body.g.visible = true; renderer.compile(scene,camera); ready();
      },30);
    },
    begin() { keys.clear(); noise.horn(); }, stop() { hideRival(); }, leftOver() { if (!$("settings").hidden) real.openSettings(false); keys.clear(); touches.clear(); }, sound:n => { noise.start(); noise.tone?.("points","triangle",n ? 880 : 440,n ? 890 : 445,.1,n ? .5 : .18); },
    heard:s => hear(s), changed:() => { if (mode === "done") results(); }
  });
  function restore() { if (!before) return; SPOT = before.spot; MODE = before.mode; $("dev").checked = before.dev; before = null; dice = null; hideRival(); $("again").textContent = "Surf again"; $("again").disabled = false; $("doneMenu").textContent = "Menu"; }
  addSection = x => { if (!dice) return real.addSection(x); const was = Math.random; Math.random = dice; try { real.addSection(x); } finally { Math.random = was; } };

  // ----- the other surfer: a second body with its own colours -----
  function asRival(fn) {
    const mine = {S, body, shadow, readInput, look:{...LOOK}, dye:{...DYE}, lean:{...airLean}}; Object.assign(airLean,twin.lean ||= {x:0,z:0}); if (q) S = q; body = twin.body; shadow = twin.shadow; Object.assign(LOOK,outfit); Object.assign(DYE,twin.dye); readInput = () => twin.keys;
    try { fn(); } finally { Object.assign(twin.lean,airLean); Object.assign(airLean,mine.lean); S = mine.S; body = mine.body; shadow = mine.shadow; readInput = mine.readInput; Object.assign(LOOK,mine.look); Object.assign(DYE,mine.dye); setJoints(LOOK.build); }
  }
  function makeRival() {
    if (twin) return asRival(dress); const mine = {body, shadow, look:{...LOOK}, dye:{...DYE}}; for (const k in DYE) DYE[k] = {value:DYE[k].value?.clone?.() ?? DYE[k].value};
    buildSurfer(); twin = {body, shadow, dye:{...DYE}, keys:{}}; body = mine.body; shadow = mine.shadow; Object.assign(DYE,mine.dye); Object.assign(LOOK,mine.look); setJoints(LOOK.build);
    for (const top of [twin.body.g,twin.shadow]) top.traverse(o => { if (o.material && !o.material.isShaderMaterial) finishColour(o.material); }); asRival(dress);
  }
  // golden while they are in Flow
  let lit = 0; function glow(v) { if (Math.abs(v-lit) < .01) return; lit = v; twin.glow ||= (() => { const l = new Set(); twin.body.g.traverse(o => { if (o.material?.emissive) l.add(o.material); }); return [...l].map(m => [m,m.emissive.clone()]); })(); for (const [m,c] of twin.glow) m.emissive.copy(c).add(FLOW.clone().multiplyScalar(v)); }
  function hideRival() { if (twin) twin.body.g.visible = twin.shadow.visible = false; R.tag.hidden = true; }
  const FLOW = new THREE.Color(.42,.26,.04), near = (v,n) => Math.round((Number.isFinite(v) ? v : 0)*n)/n, score = () => G.score+(S.tube > .5 ? Math.round(barrelWorth(S.tube)*SPOT.barrel)*G.chain*(G.flow > 0 ? EXTRA.flowPoints : 1) : 0);
  function tell() {
    const s = S, A = s.air, i = readInput(), n = A ? A.n : V3(), v = A ? s.vel : V3(); let up = 0, out = 0; const j = A ? A.j ?? s.j : s.j; if (A) { const r = crossSection(s.p); up = s.pos.y-along(r.y,j); out = -s.pos.z-along(r.a,j); }
    return [near(Math.max(0,R.clock()),1e3), near(s.p,100), near(j,100), near(s.v,10), near(s.h,100), near(s.turn,100), (A?1:0)+(s.inside?2:0)+(s.claim > 0?4:0)+(i.u?8:0)+(i.d?16:0)+(i.q?32:0)+(i.e?64:0)+(G.card > 0?128:0), near(s.wipe,100), near(s.sunk||0,100), near(s.charge,100), score(),
      near(A?.t,100), near(A?.flip,100), near(A?.spin,100), near(A?.fv,10), near(A?.sv,10), near(n.x,100), near(n.y,100), near(n.z,100), near(up,100), near(out,100), near(v.x,10), near(v.y,10), near(v.z,10), near(G.slow,100)];
  }
  function hear(s) { if (s.length !== 25 || tape.length && s[0] <= tape[tape.length-1][0]) return; tape.push(s); if (tape.length > 20) tape.shift(); if (!G) return; const r = G.rivals[0]; if (r && !R.rival.end) r.score = Math.round(clamp(s[10],0,1e9)); }
  function moveRival(dt) {
    if (!twin || !q) return; if (tape.length) {
      const t = R.clock()-BEHIND; let i = tape.length-1; while (i > 0 && tape[i][0] > t) i--; const a = tape[i], b = tape[Math.min(i+1,tape.length-1)], f = a === b ? 0 : clamp((t-a[0])/(b[0]-a[0]),0,1), same = (a[6]&1) === (b[6]&1) && !a[7] === !b[7], m = k => same ? mix(a[k],b[k],f) : a[k], bits = a[6];
      if (bits&128 || a[7] > WIPE.end-.1 || R.rival.gone || R.rival.quit) return hideRival();
      q.p = clamp(same ? m(1) : mix(a[1],b[1],f),-60,160); q.x = curl+q.p; q.j = clamp(m(2),3.4,11.3); q.v = clamp(m(3),0,40); q.h = a[4]+(same ? wrap(b[4]-a[4])*f : 0); q.turn = clamp(m(5),-1,1); q.inside = !!(bits&2); q.charge = clamp(m(9),0,1); if (bits&4 && !(q.claim > 0)) q.claim = 1.3; twin.keys = {u:!!(bits&8), d:!!(bits&16), q:!!(bits&32), e:!!(bits&64)};
      q.inp = twin.keys; glow(clamp(m(24),0,1)); const r = crossSection(q.p); q.sunk = m(8); q.wipe = Math.max(0,m(7));
      if (bits&1) { const A = q.air ||= {}; Object.assign(A,{t:m(11), flip:m(12), spin:m(13), fv:m(14), sv:m(15), q:0, e:0, shift:0, j:q.j, ground:along(r.y,q.j), float:1, n:V3(m(16),m(17),m(18))}); if (A.n.lengthSq() < .1) A.n.set(0,1,0); q.vel.set(m(21),m(22),m(23)); q.pos.set(q.x,A.ground+m(19),-along(r.a,q.j)-m(20)); }
      else { if (q.air && dt) splash(q.pos,14,4); q.air = null; if (q.wipe) { if (!q.fell && dt) splash(q.pos,20,5); q.pos.x = q.x; q.pos.y = Math.max(along(r.y,q.j),q.pos.y-4*dt); q.pos.z = -along(r.a,q.j); } }
      q.fell = q.wipe > 0;
    } else q.x = curl+q.p;
    twin.body.g.visible = true; asRival(() => poseSurfer(dt)); const at = q.pos;
    if (dt && !q.air && !q.wipe) for (let i = 0; i < 90*dt || Math.random() < 90*dt%1; i++) { const mist = Math.random() < .12; drop(at.x-.7+R1()*.3,at.y+.08,at.z+R1()*.2,q.v*.4+R1()*.6,1+Math.random()*(1.5+2.5*Math.abs(q.turn)),R1()*1.2-q.turn*2,mist ? .22+Math.random()*.3 : .012+Math.random()**2*.055,.35+Math.random()*.4); if (i > 14) break; }
    if (R.phase === "run" && !S.wipe && !(G.card > 0)) { const d = q.p-S.p; R.point(at.clone().add(V3(0,2.5,0)),camera,Math.abs(d) < 3 ? "" : Math.round(Math.abs(d))+" m"); } else R.tag.hidden = true;
  }

  // ----- the game, with the other surfer on top -----
  advance = dt => {
    document.body.classList.toggle("inrace",R.active()); if (!R.active()) return real.advance(dt);
    if (R.still()) { R.tick(); if (R.phase === "loading" && MODE !== CONTEST) return; if (R.phase === "won") return real.advance(1e-4); if (R.still()) { real.advance(1e-4); return moveRival(0); } }
    if (R.phase === "run") G.clock = Math.min(MODE.clock,MODE.clock-R.clock()+dt);            // both clocks run on real time
    real.advance(dt); if (!R.active()) return; const t = R.clock();
    if (R.phase === "run" && t-sent >= EVERY) { sent = t; R.toRival({s:tell()}); } if (R.phase === "run") moveRival(dt); else hideRival();
  };
  openSettings = on => { real.openSettings(on); if (R.active()) paused = false; };          // a race goes on while settings are open
  addEventListener("keydown",e => { if (R.active() && !$("settings").hidden && e.code === "Escape") { e.stopImmediatePropagation(); openSettings(false); } },true);
  finish = () => {
    if (!R.active()) return real.finish(); const set = store.set; store.set = (k,v) => { if (!/^(level|medal)-/.test(k)) set.call(store,k,v); };      // a race doesn't count as a contest you won or lost
    try { real.finish(); } finally { store.set = set; } over = {points:G.score}; R.end(over); R.done(); results();
  };
  function results() {
    const b = R.rival.end, busy = R.rivalBusy(), mine = over.points, theirs = b ? Math.round(clamp(b.points||0,0,1e9)) : G.rivals[0].score, won = busy ? 0 : R.rival.end ? Math.sign(mine-theirs) : 1, n = v => v.toLocaleString("en");
    text("doneTitle",busy ? "Time's up!" : won > 0 ? "You won!" : won < 0 ? "Your rival won" : "It's a tie!"); $("medal").toggleAttribute("hidden",won <= 0); if (won > 0) $("medal").style.setProperty("--m",MEDAL[1]);
    const rows = [{who:"You", v:n(mine), s:mine, me:1},{who:"Rival", v:n(theirs)+(busy ? ", still surfing" : b ? "" : R.rival.gone ? ", left" : ", stopped"), s:theirs}].sort((x,y) => y.s-x.s); $("table").hidden = false; $("table").innerHTML = rows.map(r => `<li class="${r.me ? "me" : ""}"><span>${r.who}</span><span>${r.v}</span></li>`).join("");
    $("again").textContent = R.both ? busy ? "Rival still surfing" : "Surf again" : "Find a new rival"; $("again").disabled = busy; $("doneMenu").textContent = R.both ? "Change place" : "Leave"; text("best",$("best").textContent.replace(/ The rivals.*/,""));
  }
  play = () => { if (R.phase === "done") return R.again(); if (R.active()) return R.say("You can't restart in a race",2); real.play(); };
  menu = () => { if (!R.active()) return real.menu(); if (R.phase === "won") return R.toLobby(); if (R.still()) return R.say("The race is about to start",2); if (!$("settings").hidden) real.openSettings(false); hideRival(); R.leave(); };
  $("play").onclick = $("again").onclick = $("restart").onclick = () => play(); $("toMenu").onclick = $("doneMenu").onclick = () => menu(); $("gear").onclick = $("openSettings").onclick = () => openSettings(true); $("closeSettings").onclick = () => openSettings(false);

  // ----- the button on the menu -----
  const css = document.createElement("style"); css.textContent = `#menu .start{display:flex;gap:10px;flex-wrap:wrap;align-items:center}#race0{min-height:68px;padding:0 28px;border-radius:34px;background:var(--sun);color:var(--ink);font-size:18px;display:flex;align-items:center;gap:10px}#race0:hover{background:#ffe28f}#again:disabled{opacity:.55;cursor:default}.inrace #seeBest{display:none!important}
    @media(max-width:640px),(max-height:560px){#race0{min-height:54px;padding:0 20px;font-size:16px}}`; document.head.append(css);
  const button = document.createElement("button"), row = document.createElement("div"); button.id = "race0"; row.className = "start"; button.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="7" r="3.2"/><path d="M2.500 20c0-4 2.200-6.500 5.500-6.500s5.500 2.500 5.500 6.500"/><circle cx="17" cy="8.500" r="2.600"/><path d="M16 14c3.300-.3 5.500 2 5.500 5.500"/></svg>Surf against someone';
  $("play").before(row); row.append($("play"),button); button.onclick = () => R.open(); if (renderer) R.invited();
  window.RACE = R; window.RACE_TEST = {rival:() => twin && q && {pos:twin.body.g.position.toArray(), seen:twin.body.g.visible, body:q}};
}
