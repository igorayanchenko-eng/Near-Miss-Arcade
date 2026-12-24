// Racing against another person in Downhill. It builds on the game itself (SLOPES, S, skier, play and so on) and on race.js.
// Both players ride the same slope in their own browser. 20 times a second each one tells the other where they are,
// and in between the other rider is moved along by the same laws of motion, so you see them where they are now.
{
  const EVERY = .05, GONE = 900, GAP = 1.7;   // seconds between messages, metres you can still see the other rider, metres from the middle at the start
  const real = {play, openMenu, advance, finish, startGhost, moveGhost, takePhotos};
  let rig = null, extra = null, other = null, sent = -1, over = null, OUTFIT = {...RIDER};

  const R = window.makeRace({
    id:"ski", title:"Race someone", about:"Race another person down the same slope, live. The most points at the bottom wins.", pickText:"Pick a slope",
    places:SLOPES.map(s => ({name:s.name, note:s.about})),
    colours:{round:"18px", panel:"#1d1140f2", text:"#fff", quiet:"#ffffff1f", on:"#ff7a3c", onText:"#2a0d02", edge:"#ffffff55", field:"#0003", hot:"#ff7a3c", hotText:"#2a0d02", ring:"#ffd27a", glass:"#1d1140e0",
      title:'italic 800 40px/1 "Barlow Condensed",Impact,sans-serif', number:'italic 800 64px/1 "Barlow Condensed",Impact,sans-serif'},
    look:() => RIDER, dressed:look => { wear(look); if (rig) dressRival(); },
    hideMenu() { if (mode !== "menu") real.openMenu(); dressing(false); weathering(false); goalScreen(false); $("menu").hidden = true; document.body.classList.add("racing"); },
    showMenu() { document.body.classList.remove("racing"); if (mode !== "menu") real.openMenu(); else $("menu").hidden = false; $("race0").focus({preventScroll:true}); },
    load(i, seat, ready) {
      if (film.on) watch(false); if (photo.on) real.takePhotos(false); gating = false; if (paused) openSettings(false); other = null; over = null; sent = -1; result.hidden = true; document.body.classList.remove("racing"); keys.clear(); document.activeElement?.blur();
      const go = () => {
        if (R.phase !== "loading") return; if (building) return setTimeout(go,50); if (mode !== "run" || slope !== SLOPES[i] || S.time) { real.play(i,null); return setTimeout(go,building ? 100 : 0); }
        S.pos.x += seat ? GAP : -GAP; S.pos.y = groundHeight(S.pos.x,-S.pos.z); prev.pos.copy(S.pos); keys.clear();
        const now = tell(); now[0] = 0; now[1] = seat ? -GAP : GAP; now[2] = groundHeight(now[1],0); makeRival(); hear(now); moveCamera(S,S.pos,0,true); warmUp(); ready();
      };
      setTimeout(go,30);
    },
    begin() { keys.delete("Space"); }, stop() { hideRival(); }, leftOver() { if (!$("settings").hidden) openSettings(false); keys.clear(); touches.clear(); $("versus").hidden = true; mark.hidden = true; }, sound:n => { sound.start(); sound.hit(n ? 880 : 440,n ? 890 : 445,n ? .5 : .18,.14,"triangle"); },
    heard:s => hear(s), changed:() => { if (mode === "done") results(); }
  });

  // ----- the other rider -----
  function wear(look) { for (const o of Object.values(OPTIONS).flat()) if (allowed(o,look[o.key])) OUTFIT[o.key] = look[o.key]; }
  // do something with the other rider's body and clothes in place of your own
  function asRival(fn) { const me = skier, mine = {...RIDER}; skier = rig; Object.assign(RIDER,OUTFIT); try { fn(); } finally { skier = me; Object.assign(RIDER,mine); } }
  function dressRival() { asRival(() => { dress(); skier.pose = null; }); if (scarf[0]) { scarf[0].visible = RIDER.scarf === "scarf"; scarf[0].material.color.setHex(RIDER.scarfA); } }
  function makeRival() {
    rig ||= buildSkier(); dressRival(); rig.up.set(0,1,0); rig.airPose = rig.lean = rig.tuck = 0; rig.look = 1; rig.touch = 0; extra = null;
    if (rig.pack) rig.pack.visible = rig.bowl.visible = !!slope.jet;
    if (slope.tow) { const w = PLANS.water, boat = w.boat.clone(), rope = new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,1,5).rotateX(Math.PI/2),w.rope.material), bar = w.bar.clone(); world.add(boat,rope,bar); rope.frustumCulled = false; extra = {boat, rope, bar, at:0, was:null}; }     // a boat of their own
    if (slope.jet && !rig.pack) { rig.pack = PLANS.moon.pack.clone(); rig.hood.parent.add(rig.pack); rig.bowl = PLANS.moon.bowl.clone(); rig.parts.head.add(rig.bowl); }
  }
  function hideRival() { if (rig) rig.group.visible = false; R.tag.hidden = true; if (extra) extra.boat.visible = extra.rope.visible = extra.bar.visible = false; }
  const whole = v => Math.round(clamp(v,0,1e9)).toLocaleString("en-US");
  const near = (v,n) => Math.round(v*n)/n;
  // what one rider tells the other
  function tell() {
    const s = S, v = s.vel; return [near(Math.max(0,R.clock()),1e3), near(s.pos.x,100), near(s.pos.y,100), near(s.pos.z,100), near(v.x,50), near(v.y,50), near(v.z,50), near(s.heading,1e3), near(s.pitch,1e3), near(s.flip,1e3), near(s.spin,1e3), near(s.flipRate,100), near(s.spinRate,100),
      near(s.steer,100), near(Math.max(0,s.fall),100), near(s.charge,100), near(s.reach,100), (s.onSnow?1:0)+(s.switched?2:0)+(s.holdL?4:0)+(s.holdR?8:0)+(s.grind?16:0)+(s.jet?32:0)+(s.finished?64:0)+(s.caught?128:0), s.points];
  }
  const spot = s => new THREE.Vector3(clamp(s[1],-5000,5000),clamp(s[2],-6000,6000),clamp(s[3],-9000,500));
  function hear(s) {
    if (s.length !== 19 || other && s[0] < other.s[0]) return;
    const was = other && guess(); other ||= {body:newSkier(), off:V(0,0,0), flip:0, spin:0, head:0}; if (!was) other.body.snap = true; other.s = s; other.board = OUTFIT.ride === "board";
    if (was) { const now = guess(); other.off.add(was.pos).sub(now.pos); if (other.off.length() > 14) other.off.set(0,0,0); for (const [k,i] of [["flip",0],["spin",1],["head",2]]) { const d = was.turn[i]-now.turn[i]; other[k] += d-TURN*Math.round(d/TURN); } }
    const live = R.phase === "done" && $("raceLive"); if (live) live.textContent = whole(s[18]);
    if (s[17]&1 && s[14] <= 0 && other.air) { other.body.crouch = .8; other.air = false; } if (!(s[17]&1)) other.air = true;
  }
  // where the other rider is right now, worked out from their last message
  function guess() {
    const s = other.s, age = clamp(R.clock()-s[0],0,.7), pos = spot(s), snow = s[17]&1, down = s[14] > 0; if (!down && !(s[17]&128)) { pos.x += s[4]*age; pos.z += s[6]*age; pos.y += s[5]*age-(snow || s[17]&16 ? 0 : feel.gravity*age*age/2); }
    const g = groundHeight(pos.x,-pos.z); if (snow && !(s[17]&16)) pos.y = g; else pos.y = Math.max(pos.y,g);
    return {pos, turn:[s[9]+(snow ? 0 : s[11]*age), s[10]+(snow ? 0 : s[12]*age), s[7]]};
  }
  function moveRival(dt) {
    if (!other || !rig) return; const s = other.s, q = other.body, w = guess(), k = 1-ease(9,dt), bits = s[17];
    other.off.multiplyScalar(k); other.flip *= k; other.spin *= k; other.head *= k; q.pos.copy(w.pos).add(other.off); const g = groundHeight(q.pos.x,-q.pos.z); if (q.pos.y < g) q.pos.y = g;
    q.vel.set(s[4],s[5],s[6]); q.flip = w.turn[0]+other.flip; q.spin = w.turn[1]+other.spin; q.heading = w.turn[2]+other.head; q.pitch = s[8]; q.flipRate = s[11]; q.spinRate = s[12]; q.steer = clamp(s[13],-1,1); q.fall = s[14]; q.charge = clamp(s[15],0,1); q.reach = clamp(s[16],0,1);
    q.onSnow = !!(bits&1); q.switched = !!(bits&2); q.holdL = !!(bits&4); q.holdR = !!(bits&8); q.grind = bits&16 ? S : null; q.jet = !!(bits&32); q.finished = !!(bits&64); q.air = q.onSnow ? 0 : 1; q.board = other.board; q.time = S.time; q.crouch *= 1-ease(4,dt);
    const far = q.pos.distanceTo(S.pos), seen = far < GONE && !(bits&128); rig.group.visible = seen; if (seen) asRival(() => poseSkier(q,q.pos,dt));
    if (extra) towRival(q); if (rig.pack) { rig.pack.position.copy(rig.hood.position); rig.pack.quaternion.copy(rig.hood.quaternion); }
    // a little powder behind them
    if (seen && far < 90 && !paused) { const v = q.vel.length(); if (q.onSnow && !(q.fall > 0) && v > 6) for (let i = 0; i < (12+70*Math.abs(q.steer))*dt*2 && Math.random() < .5+dt*30; i++) { const a = Math.random()-.5; throwSnow(q.pos.x+a*.5,q.pos.y+.1,q.pos.z+.6,q.vel.x*.4-q.steer*4*Math.random()+a*2,1+Math.random()*(1.5+2*Math.abs(q.steer)),q.vel.z*.4,slope.tow && Math.random() < .8 ? .03+Math.random()*.06 : .1+Math.random()*.2,.3+Math.random()*.5); }
      if (q.jet) for (let i = 0; i < 90*dt; i++) throwSnow(q.pos.x,q.pos.y+.7,q.pos.z+.35,q.vel.x+Math.random()-.5,q.vel.y-8,q.vel.z+Math.random()-.5,.12+Math.random()*.14,.15+Math.random()*.2,flames); }
    if (R.phase === "run") {
      const m = Math.round(Math.abs(S.pos.z-q.pos.z)), v = $("versus"), end = R.rival.end, lead = Math.round(S.points-(end ? end.points : s[18])), pts = whole(Math.abs(lead)); v.hidden = false; v.className = lead >= 0 ? "up" : "down";
      v.textContent = end ? (end.caught ? "The avalanche got your rival. " : "Your rival is done. ")+(lead > 0 ? `You're ${pts} ahead` : `Beat ${whole(end.points)}!`) : R.rival.gone ? "Your rival left" : R.rival.quit ? "Your rival stopped" : R.rivalAway() ? "Waiting for your rival's connection"
        : lead ? `${pts} points ${lead > 0 ? "ahead" : "behind"}` : "Level on points";
      if (R.rival.gone || R.rival.quit || !seen && bits&128) { hideRival(); } else R.point(q.pos.clone().add(V(0,2.35,0)),camera,m < 1 ? "" : m.toLocaleString("en-US")+" m");
      mark.hidden = false; mark.style.top = clamp(-q.pos.z/slope.length,0,1)*100+"%";
    }
  }
  function towRival(q) {
    const b = extra.boat, d = -q.pos.z, across = clamp(q.pos.x-midAt(d+ROPE),-15,15), at = extra.at = q.finished ? Math.max(extra.at,d+ROPE) : d+Math.sqrt(ROPE*ROPE-Math.min(across*across,150)), t = liftTime;
    b.visible = at < slope.length+60; const swell = d => sea.swell(midAt(d),d,sea.now.t), low = swell(at-3), high = swell(at+3);
    b.position.set(midAt(at)+.01,.18+(low+high)/2+Math.sin(t*3+2)*.03,-at); b.rotation.set((high-low)/6+.09+Math.sin(t*2.3+1)*.015,-Math.atan(leanAt(at)),Math.sin(t*1.7+1)*.02,"YXZ"); b.updateMatrixWorld();
    // the boat and the skis leave their lines in your water too
    const now = {x:q.pos.x, z:q.pos.z, bx:b.position.x, bz:3.2-at, wet:q.onSnow && !q.grind && !(q.fall > 0)}, was = extra.was; extra.was = now;
    if (was && !paused && rig.group.visible && Math.abs(was.bz-now.bz) < 4 && b.position.distanceTo(S.pos) < 45) { pool.hit(was.bx,was.bz,now.bx,now.bz,.75,.5,.1); if (now.wet && was.wet) pool.hit(was.x,was.z,now.x,now.z,.3,.4,.72); }
    const hold = b.visible && !q.finished && !(q.fall > 0) && rig.group.visible; extra.rope.visible = extra.bar.visible = hold; if (!hold) return; rig.group.updateMatrixWorld();
    const a = b.localToWorld(V(0,2.36,1.2)), l = rig.hands[0].getWorldPosition(V(0,0,0)), r = rig.hands[1].getWorldPosition(V(0,0,0)), h = q.holdL ? r : q.holdR ? l : l.clone().lerp(r,.5); h.lerp(a,.012);
    extra.rope.position.copy(a).lerp(h,.5); extra.rope.scale.z = a.distanceTo(h); extra.rope.lookAt(a); extra.bar.position.copy(h); extra.bar.quaternion.setFromUnitVectors(V(1,0,0),r.clone().sub(l).normalize());
  }

  // ----- the game, with a race on top -----
  advance = dt => {
    document.body.classList.toggle("inrace",R.active()); if (!R.active()) return real.advance(dt);
    if (R.still()) { R.tick(); paused = true; real.advance(dt); paused = false; if (R.phase === "won") return; if (R.phase === "loading" && !other) return; }
    else { const box = !$("settings").hidden; if (box) keys.clear(); paused = false; real.advance(dt); paused = box; }                                   // a race goes on while settings are open
    if (!R.active()) return;                                                   // left the race just now
    if (R.phase === "run" && S.finished && !over) arrive(false); if (R.phase === "run" && S.caught && !over) arrive(true);
    const t = R.clock(); if (!R.still() && t-sent >= EVERY && (!over || t < over.time+6)) { sent = t; R.toRival({s:tell()}); }
    moveRival(R.still() ? 0 : dt);
  };
  // over the line: the exact moment, not the frame after
  function arrive(caught) { const past = caught ? 0 : clamp((-S.pos.z-slope.length)/Math.max(1,-S.vel.z),0,.1); over = {time:near(R.clock()-past,1e3), points:S.points, far:Math.round(-S.pos.z), caught:caught ? 1 : 0, sure:0}; R.end(over); }   // sure: the points can't change any more
  finish = () => { real.finish(); if (!R.active()) return; if (!over) arrive(S.caught); over.points = S.points; over.sure = 1; R.end(over); R.done(); results(); };
  play = (i,day) => { if (R.phase === "loading") return real.play(i,day); if (R.phase === "done") return R.again(); if (R.active()) return R.say("You can't restart in a race",2); real.play(i,day); };
  openMenu = () => { if (!R.active()) return real.openMenu(); if (R.phase === "won") return R.toLobby(); const was = R.phase; if (R.still()) { hideRival(); return R.say("The race is about to start",2); } hideRival(); R.leave(); if (was === "done") $("done").hidden = true; };
  $("toMenu").onclick = $("doneMenu").onclick = () => openMenu();
  startGhost = () => { const g = settings.ghost; if (R.active()) settings.ghost = false; real.startGhost(); settings.ghost = g; mark.hidden = true; if (!R.active() && rig) hideRival(); };
  takePhotos = on => { if (!on || !R.active()) real.takePhotos(on); };      // a race can't be stopped for a picture
  moveGhost = dt => { if (!R.active()) real.moveGhost(dt); };

  // ----- who won -----
  const result = document.createElement("table"); result.id = "raceResult"; result.hidden = true; R.paint(result); $("goal").after(result);
  const mark = document.createElement("b"); mark.id = "wayRival"; mark.hidden = true; $("way").append(mark);
  function verdict(a, b) {   // the most points wins. Level on points: whoever got down, then whoever was faster. 1 = you, -1 = your rival, 0 = level
    if (!b) return 1; const p = Math.round(a.points)-Math.round(b.points); return Math.sign(p || b.caught-a.caught || (a.caught ? a.far-b.far : b.time-a.time));
  }
  function results() {
    const a = over, b = R.rival.end, busy = R.rivalBusy(), won = busy ? 0 : verdict(a,b), at = e => e.caught ? whole(e.far)+" m" : clamp(e.time,0,3600).toFixed(2)+" s";
    $("doneTitle").textContent = busy ? "Waiting for your rival" : won > 0 ? "You won!" : won < 0 ? "Your rival won" : "A dead heat!";
    for (const id of ["final","best","stats"]) $(id).hidden = true;
    const row = (who,e,me) => `<tr class="${me ? "me" : ""}"><td>${who}</td><td${!me && busy ? ' id="raceLive"' : ""}>${e ? whole(e.points) : busy && other ? whole(other.s[18]) : ""}</td><td>${e ? at(e) : R.rival.gone ? "Left" : R.rival.quit ? "Stopped" : "Still riding…"}</td></tr>`, mine = row("You",a,1), theirs = row("Rival",b);
    result.innerHTML = `<tr><th></th><th>Points</th><th>Time</th></tr>`+(won < 0 ? theirs+mine : mine+theirs); result.hidden = false;
    $("again").textContent = R.both ? busy ? "Rival still riding" : "Race again" : "Find a new rival"; $("again").disabled = busy; $("doneMenu").textContent = R.both ? "Change slope" : "Leave";
  }
  const plain = real.finish; real.finish = () => { result.hidden = true; $("again").textContent = "Ski again"; $("again").disabled = false; $("doneMenu").textContent = "Menu"; for (const id of ["final","best","stats"]) $(id).hidden = false; plain(); };

  // ----- the button on the menu -----
  const css = document.createElement("style"); css.textContent = `#race0{display:flex;align-items:center;gap:13px;padding:9px 14px;text-align:left;color:#062a2e;background:linear-gradient(100deg,#6ff0d0,#4cc3ff);box-shadow:inset 0 0 0 2px #ffffff40}#race0:hover{box-shadow:inset 0 0 0 3px #fff}#race0 svg{flex:none}#race0 b{display:block;font:italic 800 25px/1 "Barlow Condensed",Impact,sans-serif}#race0 i{display:block;margin-top:2px;font-style:normal;font-size:14px;font-weight:500}
    #way #wayRival{background:#4cc3ff;width:14px;height:14px;margin:-7px;opacity:.95}#again:disabled{opacity:.55;cursor:default}.racing #hint,.inrace #openPhoto,.inrace #watch{display:none!important}#raceResult{margin-bottom:20px!important}
    @media(max-height:760px){#race0{min-height:44px;padding:5px 14px}#race0 i{display:none}}@media(max-height:560px){#race0{min-height:42px;padding:3px 14px}#race0 b{font-size:22px}}@media(max-width:640px),(max-aspect-ratio:1/1){#race0 b{font-size:23px}}`; document.head.append(css);
  R.tag.style.setProperty("--hot","#4cc3ff"); R.tag.style.setProperty("--hotText","#04202e");
  const button = document.createElement("button"); button.id = "race0"; button.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="7" r="3.2"/><path d="M2.500 20c0-4 2.200-6.500 5.500-6.500s5.500 2.500 5.500 6.500"/><circle cx="17" cy="8.500" r="2.600"/><path d="M16 14c3.300-.3 5.500 2 5.500 5.500"/></svg><span><b>Race someone</b><i>Live, with a friend or anyone online</i></span>';
  $("daily").after(button); button.onclick = () => R.open(); if (renderer) R.invited();
  window.RACE = R; window.RACE_TEST = {rival:() => other && rig && {pos:rig.group.position.toArray(), seen:rig.group.visible, body:other.body}};
}
