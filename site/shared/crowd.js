// Everyone else on the same slope or wave, live: faint bodies in their own colours. Both games use this file.
// What a body looks like and how it moves is in crowd-downhill.js and crowd-down-the-line.js.
// If the program on the server is off, nobody else shows up and the game goes on as always.
//
// Each player's body is turned into one light shape (plus one for hair), with its colours in the points. The game's own code still makes the poses:
// it poses one spare body for each player in turn, and only the places of the bones are kept. Near players get a new pose every frame, far ones less often.
window.makeCrowd = function (game) {
  "use strict";
  const EVERY = 120, FEW = 60, ALONE = 1000, SPOT = 40;          // thousandths of a second between messages: with many others, up to 7 others, and alone. Bytes in one message
  const NEAR = 24, FAR = 420, TIME = 3, SHARP = 10;                // metres: full shape (for the SHARP nearest), and out of sight. TIME = thousandths of a second for poses in one frame
  const SEEN = .68;                                    // how solid the others look, 0 to 1
  const people = new Map(), now = () => performance.now();
  let ws = null, me = 0, place = null, asked = "", sent = 0, retry = 0, wait = 5000, answer = 0, idle = 0, beat = .25, beatAt = 0, hiddenAt = 0;

  // ----- numbers to bytes and back. fields = [name, kind, how many steps in 1] -----
  const SIZE = {f:4, h:2, b:1, B:1}, turn = Math.PI*2;
  function pack(o) {
    const d = new DataView(new ArrayBuffer(SPOT)); d.setUint32(0,now()>>>0,true); let at = 4;
    for (const [k,kind,n,round] of game.fields) { let v = Number.isFinite(+o[k]) ? +o[k] : 0; if (round) v -= turn*Math.round(v/turn);
      if (kind === "f") d.setFloat32(at,v,true); else if (kind === "h") d.setInt16(at,Math.max(-32767,Math.min(32767,Math.round(v*n))),true); else if (kind === "b") d.setInt8(at,Math.max(-127,Math.min(127,Math.round(v*n)))); else d.setUint8(at,v&255); at += SIZE[kind]; }
    return d.buffer;
  }
  function unpack(d, at) {
    const o = {t:d.getUint32(at,true)/1000}; at += 4;
    for (const [k,kind,n] of game.fields) { o[k] = kind === "f" ? d.getFloat32(at,true) : kind === "h" ? d.getInt16(at,true)/n : kind === "b" ? d.getInt8(at)/n : d.getUint8(at); if (!Number.isFinite(o[k])) return null; at += SIZE[kind]; }
    return o;
  }

  // ----- the connection. It is made at the start of a run, and nobody notices if it doesn't work -----
  const tell = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  function hangUp(again) { const w = ws; ws = null; me = 0; asked = ""; clear(); if (w) { w.onclose = w.onmessage = w.onopen = null; w.close(); } if (again) { retry = now()+wait*(.7+Math.random()*.6); wait = Math.min(300000,wait*2); } }
  function call() {
    let w; try { w = ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://")+location.host+"/race"); } catch { return hangUp(true); }
    w.binaryType = "arraybuffer"; answer = now()+12000; w.onclose = () => hangUp(true); w.onopen = () => { answer = now()+12000; };
    w.onmessage = e => { try { typeof e.data === "string" ? heard(JSON.parse(e.data)) : moved(new DataView(e.data)); } catch (err) { console.error(err); } };
  }
  function heard(m) {
    if (m.t === "crowd") { clear(); me = m.me; answer = 0; wait = 5000; for (const [id,look] of m.who) add(id,look); game.here?.(me); }
    if (m.t === "in") { add(m.id,m.look); sent = 0; } if (m.t === "out") remove(m.id); if (m.t === "away") { me = 0; asked = ""; clear(); }
  }
  function moved(d) {
    const n = now(); if (beatAt) beat += (Math.min(1,(n-beatAt)/1000)-beat)*.1; beatAt = n;
    for (let at = 0; at+2+SPOT <= d.byteLength; at += 2+SPOT) { const id = d.getUint16(at,true), p = people.get(id); if (!p || id === me) continue; const s = unpack(d,at+2), last = p.tape[p.tape.length-1]; if (!s || last && s.t <= last.t && s.t > last.t-5) continue;
      if (last && (s.t < last.t || s.t > last.t+3)) { p.tape.length = 0; p.late = null; }
      p.tape.push(s); if (p.tape.length > 12) p.tape.shift(); const late = n/1000-s.t; p.late = p.late === null ? late : Math.min(late,p.late+.004); p.heard = n; }
  }
  // where are you, and what do you look like? Once a frame
  function keepUp() {
    const n = now(), at = document.hidden ? null : game.place(); if (at !== place) { place = at; idle = n; }
    if (!at) { if (me) { tell({t:"away"}); me = 0; asked = ""; clear(); } if (ws && n-idle > 60000) hangUp(false); return; }
    if (!ws) { if (n > retry && n-idle > 300) call(); return; }
    if (answer && n > answer) { wait = Math.max(wait,150000); return hangUp(true); }                         // an older server program, which doesn't know about crowds
    if (ws.readyState !== 1) return; const look = game.look(), ask = JSON.stringify({t:"here", place:at, look});
    if (ask !== asked) { asked = ask; me = 0; clear(); answer = n+12000; ws.send(ask); return; }
    if (me && n-sent >= (people.size > 7 ? EVERY : people.size ? FEW : ALONE)-4 && ws.bufferedAmount < 4000) { sent = n; ws.send(pack(game.state())); }
  }
  document.addEventListener("visibilitychange",() => { if (document.hidden) keepUp(); });

  // ----- bodies -----
  const queue = [];
  function add(id, look) { if (id === me || people.has(id)) return; const p = {id, look:look && typeof look === "object" ? look : {}, tape:[], late:null, heard:0, posed:-1e9, body:null, mind:{}, anchor:new THREE.Vector3(), base:new THREE.Vector3()}; people.set(id,p); queue.push(p); }
  function remove(id) { const p = people.get(id); if (!p) return; people.delete(id); if (p.body) { const b = p.body; scene.remove(b.top); b.skeleton.dispose(); for (const g of b.shapes) g.dispose(); for (const m of b.mats) m.dispose(); } }
  function clear() { for (const id of [...people.keys()]) remove(id); queue.length = 0; beatAt = 0; }
  // One piece of a body, worked out once and used for everyone who wears it: position, normal, bone + weight of each point (4 bones, or one for a stiff piece), index.
  // seen = where the points are in a normal pose, for the version with fewer points: there, one point stands for all points in a small box
  function piece(position, normal, bone, weight, index, seen = position, CELL = .045) {
    const n = position.length/3, bones = new Uint8Array(n*4), weights = new Uint8Array(n*4), map = new Map(), to = new Uint32Array(n), low = []; index = Uint32Array.from(index);
    if (bone.length === n) for (let i = 0; i < n; i++) { bones[i*4] = bone[i]; weights[i*4] = 255; } else { bones.set(bone); weights.set(weight); }
    const own = bone.length !== n || seen === position;           // points of different bones are not joined
    for (let i = 0; i < n; i++) { const box = [0,1,2].map(c => Math.round(seen[i*3+c]/CELL)).join()+(own ? ","+bones[i*4] : ""), v = map.get(box); if (v === undefined) { map.set(box,i); to[i] = i; } else to[i] = v; }
    for (let i = 0; i < index.length; i += 3) { const a = to[index[i]], b = to[index[i+1]], c = to[index[i+2]]; if (a !== b && b !== c && a !== c) low.push(a,b,c); }
    return {n, position:Float32Array.from(position), normal:Float32Array.from(normal), bone:bones, weight:weights, index, low:Uint32Array.from(low)};
  }
  const spareBone = new THREE.Bone(), bonesOf = n => new Array(n).fill(spareBone);
  // the game gives shapes, each a list of [piece, paint]. paint(colours, at) fills in the colours of that piece: 4 numbers from 0 to 65535 for each point (linear, the fourth is always 65535)
  // a shape can have its own way of colouring itself. vAt = the place on the resting shape
  function recolour(m, s) { const before = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (sh,r) => { before.call(m,sh,r); Object.assign(sh.uniforms,s.uniforms); sh.vertexShader = "varying vec3 vAt;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvAt=position;"); sh.fragmentShader = "varying vec3 vAt;\n"+(s.head||"")+sh.fragmentShader.replace("#include <color_fragment>",s.code).replace("#include <aomap_fragment>","#include <aomap_fragment>\n"+(s.light||"")); }; m.customProgramCacheKey = () => key+s.code; }
  function build(p) {
    const made = game.make(p,piece); if (!made) { queue.push(p); return; } const top = new THREE.Group(), skeleton = new THREE.Skeleton(bonesOf(made.bones)); skeleton.computeBoneTexture(); skeleton.update = () => {}; skeleton.boneMatrices.fill(0);
    const b = p.body = {top, skeleton, shapes:[], mats:[], levels:[]}; top.matrixAutoUpdate = false; top.visible = false;
    for (const s of made.shapes) {
      let n = 0, a = 0, c = 0; for (const [q] of s.pieces) { n += q.n; a += q.index.length; c += q.low.length; } const P = new Float32Array(n*3), N = new Float32Array(n*3), B = new Uint8Array(n*4), W = new Uint8Array(n*4), C = new Uint16Array(n*4), I = new Uint32Array(a), L = new Uint32Array(c); n = a = c = 0;
      for (const [q,paint] of s.pieces) { P.set(q.position,n*3); N.set(q.normal,n*3); B.set(q.bone,n*4); W.set(q.weight,n*4); paint(C,n*4); for (let i = 0; i < q.index.length; i++) I[a++] = q.index[i]+n; for (let i = 0; i < q.low.length; i++) L[c++] = q.low[i]+n; n += q.n; }
      const full = new THREE.BufferGeometry(), low = new THREE.BufferGeometry(); for (const [k,v,size,norm] of [["position",P,3],["normal",N,3],["color",C,4,true],["skinIndex",B,4],["skinWeight",W,4,true],...(s.uv ? [["uv",s.uv,2]] : [])]) { const t = new THREE.BufferAttribute(v,size,norm); full.setAttribute(k,t); low.setAttribute(k,t); }
      full.setIndex(new THREE.BufferAttribute(I,1)); low.setIndex(new THREE.BufferAttribute(s.map && !s.solid ? I : L,1)); b.shapes.push(full,low);
      const more = s.map ? {map:s.map, alphaTest:s.solid ? 0 : .45} : {}, first = new THREE.MeshBasicMaterial({...more, side:THREE.DoubleSide, colorWrite:false, transparent:true}), skin = game.material?.() || new THREE.MeshLambertMaterial(); skin.setValues({...more, vertexColors:true, side:THREE.DoubleSide, transparent:true, depthWrite:false, opacity:SEEN}); game.finish?.(skin); if (s.code) recolour(skin,s); b.mats.push(first,skin);
      // drawn twice: first only the depth, so you never see the inside of a body, then the colours
      for (const [m,order] of [[first,4],[skin,4.5]]) { const o = new THREE.SkinnedMesh(full,m); o.bindMode = "detached"; o.skeleton = skeleton; o.renderOrder = order; o.matrixAutoUpdate = false; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,.9,0),1.9); top.add(o); b.levels.push([o,full,low]); }
    }
    b.skin = b.mats.filter((m,i) => i%2); scene.add(top); return b;
  }

  // ----- once a frame, after the game has moved -----
  const mix = (a,b,f) => a+(b-a)*f, v = new THREE.Vector3(), shift = new THREE.Vector3();
  function sample(p) {
    const T = p.tape; if (!T.length) return null; const t = now()/1000-p.late-Math.min(.6,Math.max(.12,beat*1.3+.05)); let i = T.length-1; while (i > 0 && T[i].t > t) i--;
    const a = T[i], b = T[Math.min(i+1,T.length-1)], o = {...a}; if (a === b) { const c = T[i-1]; if (c && t > a.t && a.t-c.t < .6) { const f = Math.min(.25,t-a.t)/(a.t-c.t); for (const k of game.slide) o[k] = a[k]+(a[k]-c[k])*f; } return o; }
    const f = Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t))), jump = game.jumped(a,b); for (const [k,kind,,round] of game.fields) if (kind !== "B") { let d = b[k]-a[k]; if (round) d -= turn*Math.round(d/turn); if (!jump) o[k] = a[k]+d*f; } return o;
  }
  function move() {
    keepUp(); if (!people.size) return; const n = now(), list = []; if (queue.length) { const p = queue.shift(); if (people.get(p.id) === p) build(p); }                // one new body a frame
    for (const p of people.values()) {
      if (!p.body) continue; const b = p.body, s = p.id === game.rival?.() || n-p.heard > 2500 ? null : sample(p), ok = s && game.set(p,s); if (!ok) { b.top.visible = false; p.posed = -1e9; continue; }
      const far = p.anchor.distanceTo(camera.position), own = p.anchor.distanceTo(game.me()); if (far > FAR) { b.top.visible = false; p.posed = -1e9; continue; }
      const want = SEEN*Math.min(1,Math.max(.25,(own-.4)/3))*Math.min(1,Math.max(0,(far-1.2)/2.5))*Math.min(1,(FAR-far)/60); for (const m of b.skin) m.opacity = want; b.show = want > .02;
      p.far = far;
      p.due = (n-p.posed)/Math.min(160,Math.max(8,far*1.6)); list.push(p);
    }
    list.sort((x,y) => x.far-y.far).forEach((p,i) => { const b = p.body, near = i < SHARP && p.far < NEAR; if (b.near !== near) { b.near = near; for (const [o,full,low] of b.levels) o.geometry = near ? full : low; } });
    list.sort((x,y) => y.due-x.due); const start = now(); for (const p of list) {
      if (p.due >= 1 && (now()-start < TIME || p.posed < 0)) { const dt = p.posed < 0 ? 0 : Math.min(.25,(n-p.posed)/1000); game.pose(p,dt,p.body.skeleton.boneMatrices,p.body.top.matrix); p.body.skeleton.boneTexture.needsUpdate = true; p.base.copy(p.anchor); p.root = v.setFromMatrixPosition(p.body.top.matrix).clone(); p.posed = n; }
      if (p.root) p.body.top.matrix.setPosition(shift.copy(p.anchor).sub(p.base).add(p.root)); p.body.top.matrixWorldNeedsUpdate = true; p.body.top.visible = p.body.show && p.posed > 0;                 // between two poses the body still moves along
    }
  }
  return {move, people, heard, test:game, number:() => me, clear, state:() => ({ws:ws?.readyState, me, place, wait, beat})};
};
