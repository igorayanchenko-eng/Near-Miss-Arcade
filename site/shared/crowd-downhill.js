// Everyone else on your slope in Downhill, live. It builds on the game itself (skier, dress, poseSkier and so on), on crowd.js and on race.js.
(function () {
  "use strict";      // so nothing in here can replace something of the game with the same name
  const M = new THREE.Matrix4(), IN = new THREE.Matrix4(), NM = new THREE.Matrix3(), KEEP = ["up","airPose","tuck","lean","grab","pose","look","touch","blink","heat"];
  let rig = null, anchors = [], tubes = [], doneAt = 0; const PIC = 96;
  // do something with the spare body in place of your own
  function wearing(p, fn) { const mine = skier, was = {...RIDER}, tie = scarf[0] && [scarf[0].visible,scarf[0].material.color.getHex()]; skier = rig; Object.assign(RIDER,p.outfit); try { fn(); } finally { skier = mine; Object.assign(RIDER,was); if (tie) { scarf[0].visible = tie[0]; scarf[0].material.color.setHex(tie[1]); } } }
  function makeRig() {
    const mine = skier; rig = buildSkier(); rig.plain = true; skier = mine; scene.remove(rig.group); const f = rig.feet;      // plain: without the finest fitting of the clothes, which rings can't show
    tubes = [rig.torso,...rig.arms,...rig.legs,rig.neck]; for (const t of tubes) { t.done = () => {}; t.cols = t.mesh.geometry.attributes.position.count/t.rows-1; }
    // its clothes are painted small: only the colours at the points are needed, and that is a lot quicker
    for (const m of Object.values(rig.m)) if (m.map) { const c = document.createElement("canvas"); c.width = c.height = PIC; c.getContext("2d",{willReadFrequently:true}); m.map.image = c; }
    anchors = [rig.rig,rig.body,rig.parts.head,rig.hood,rig.pelvis,...rig.hands,...rig.poles,f[0].group,f[1].group,...f[0].shafts,...f[1].shafts,rig.board];
  }
  const ringsBefore = i => tubes.slice(0,i).reduce((n,t) => n+t.rows,anchors.length);
  // a picture's colours, to read off at a point
  const LIN = Float32Array.from({length:256},(_,i) => (i /= 255) <= .04045 ? i/12.92 : ((i+.055)/1.055)**2.4);
  function reader(map) { const data = map.image.getContext("2d").getImageData(0,0,PIC,PIC).data; return Object.assign((u,w) => (Math.floor((1-Math.min(.9999,Math.max(0,w)))*(PIC-.01))*PIC+Math.floor((u-Math.floor(u))*(PIC-.01)))*4,{data}); }
  // where the bones are, seen from the rider's feet: things that keep their shape, then every ring of the sleeves, legs and jacket
  function bones(out) {
    rig.group.updateMatrixWorld(true); IN.copy(rig.group.matrixWorld).invert(); anchors.forEach((a,i) => M.multiplyMatrices(IN,a.matrixWorld).toArray(out,i*16));
    let at = anchors.length; for (const t of tubes) { const P = t.mesh.geometry.attributes.position.array, w = t.cols+1, half = t.cols/2, quarter = t.cols/4; M.multiplyMatrices(IN,t.mesh.matrixWorld); const e = M.elements;
      for (let r = 0; r < t.rows; r++, at++) { const a = r*w*3, b = a+half*3, q = Math.floor(quarter), c = a+q*3, f = quarter-q, c2 = c+3, o = [0,1,2].map(k => (P[a+k]+P[b+k])/2), X = [0,1,2].map(k => P[a+k]-o[k]);
        let Z = [0,1,2].map(k => (P[c+k]+(P[c2+k]-P[c+k])*f)-o[k]); const Y = [Z[1]*X[2]-Z[2]*X[1],Z[2]*X[0]-Z[0]*X[2],Z[0]*X[1]-Z[1]*X[0]], l = Math.hypot(...Y)||1, size = Math.hypot(...X);
        [X,Y.map(v => v/l*size),Z].forEach((v,k) => { for (let i = 0; i < 3; i++) out[at*16+k*4+i] = e[i]*v[0]+e[4+i]*v[1]+e[8+i]*v[2]; out[at*16+k*4+3] = 0; }); for (let i = 0; i < 3; i++) out[at*16+12+i] = e[i]*o[0]+e[4+i]*o[1]+e[8+i]*o[2]+e[12+i]; out[at*16+15] = 1; } }
  }
  function make(p, piece) {
    if (!rig) makeRig(); p.outfit = {...RIDER}; for (const o of Object.values(OPTIONS).flat()) if (allowed(o,p.look[o.key])) p.outfit[o.key] = p.look[o.key]; p.s = newSkier(); p.s.board = p.outfit.ride === "board"; p.mind = {up:V(0,1,0), airPose:0, tuck:0, lean:0, grab:[0,0], pose:null, look:1, touch:0, blink:0, heat:0};
    const pieces = [];
    wearing(p,() => { dress(); Object.assign(rig,p.mind,{pose:null}); const q = newSkier(); q.vel.set(0,0,-9); poseSkier(q,V(0,0,0),0); const read = new Map(); let at = null;
      // a piece of the rider, seen from the bone it hangs on. Everyone shares them. The game moves or stretches a few of them (goggles on a snowman's head), so each fit is a piece of its own
      const fit = (o, bone) => { let k = ""; for (; o && o !== anchors[bone]; o = o.parent) k += [...o.position,...o.scale].join(); return k; };
      const cut = (o, G, bone, ring) => (o.userData.pieces ||= {})[G.materialIndex+(ring ? "" : fit(o,bone))] ||= (() => {
        if (!at) bones(at = new Float32Array(ringsBefore(tubes.length)*16)); const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index, end = Math.min(I ? I.count : P.count,G.start+G.count), map = new Map(), pos = [], nor = [], uv = [], bo = [], idx = [], seen = [], local = IN.copy(anchors[ring ? 1 : bone].matrixWorld).invert().multiply(o.matrixWorld).clone(), q = V(0,0,0); NM.getNormalMatrix(local);
        for (let i = G.start; i < end; i++) { const k = I ? I.getX(i) : i; if (!map.has(k)) { map.set(k,bo.length); const b = bone+(ring ? Math.floor(k/ring) : 0);
          if (ring) { const t = (k%ring)/(ring-1)*TURN, c = Math.cos(t), n = Math.sin(t), f = (Math.abs(c)**2.5+Math.abs(n)**2.5)**(-1/2.5); q.set(c*f,0,n*f); nor.push(c,0,n); } else { q.fromBufferAttribute(N,k).applyMatrix3(NM).normalize(); nor.push(q.x,q.y,q.z); q.fromBufferAttribute(P,k).applyMatrix4(local); }
          pos.push(q.x,q.y,q.z); bo.push(b); uv.push(U ? U.getX(k) : 0,U ? U.getY(k) : 0); q.applyMatrix4(M.fromArray(at,b*16)); seen.push(q.x,q.y,q.z); } idx.push(map.get(k)); }
        return Object.assign(piece(pos,nor,bo,null,idx,seen),{uv}); })();
      const put = (o, bone, ring) => { for (const G of Array.isArray(o.material) ? o.geometry.groups : [{start:0, count:Infinity, materialIndex:0}]) {
        const m = Array.isArray(o.material) ? o.material[G.materialIndex] : o.material, q = cut(o,G,bone,ring), pic = m.map && (read.get(m.map) || read.set(m.map,reader(m.map)).get(m.map)), c = [m.color.r,m.color.g,m.color.b], glow = m.emissive && !m.emissiveMap ? [m.emissive.r*.6,m.emissive.g*.6,m.emissive.b*.6] : [0,0,0];
        pieces.push([q,(C,at) => { for (let i = 0; i < q.n; i++) { const d = pic ? pic(q.uv[i*2],q.uv[i*2+1]) : -1; for (let k = 0; k < 3; k++) C[at+k] = Math.min(1,c[k]*(d < 0 ? 1 : LIN[pic.data[d+k]])+glow[k])*65535; C[at+3] = 65535; at += 4; } }]); } };
      const walk = (o, bone) => { if (!o.visible) return; const a = anchors.indexOf(o), t = tubes.findIndex(t => t.mesh === o); if (a >= 0) bone = a; if (t >= 0) put(o,ringsBefore(t),tubes[t].cols+1); else if (o.isMesh) put(o,bone,0); for (const c of o.children) walk(c,bone); };
      rig.group.updateMatrixWorld(true); walk(rig.rig,0);
    });
    return {bones:ringsBefore(tubes.length), shapes:[{pieces}]};
  }

  const crowd = window.CROWD = window.makeCrowd({
    fields:[["x","f"],["y","f"],["z","f"],["heading","h",5000,1],["pitch","h",5000,1],["flip","h",5000,1],["spin","h",5000,1],["steer","b",100],["charge","b",100],["reach","b",100],["fall","b",90],["flipRate","b",8],["spinRate","b",8],["bits","B"]], slide:["x","y","z"],
    // not in the menu, and not when someone stays at the finish for long. "a" = version of what is sent: change it when the fields change
    place() { if (mode === "done") doneAt ||= performance.now(); else doneAt = 0; return building || film.on || !(mode === "run" || mode === "done" && performance.now()-doneAt < 12000) || window.RACE?.still() || S.caught ? null : "ski-a-"+(SLOPES.indexOf(slope)+1); },
    look:() => RIDER, me:() => S.pos, rival:() => window.RACE?.active() ? RACE.rival?.crowd : 0, here:id => window.RACE?.toRival({crowd:id}),
    state() { const s = S; return {x:s.pos.x, y:s.pos.y, z:s.pos.z, heading:s.heading, pitch:s.pitch, flip:s.flip, spin:s.spin, steer:s.steer, charge:s.charge, reach:s.reach, fall:Math.max(0,s.fall), flipRate:s.flipRate, spinRate:s.spinRate, bits:(s.onSnow?1:0)+(s.switched?2:0)+(s.holdL?4:0)+(s.holdR?8:0)+(s.grind?16:0)+(s.jet?32:0)+(s.finished?64:0)}; },
    jumped:(a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z) > 60,
    make,
    set(p, o) {
      const q = p.s; if (Math.abs(o.x) > 5000 || Math.abs(o.y) > 6000 || Math.abs(o.z) > 9000) return false; const T = p.tape, a = T[T.length-2], b = T[T.length-1], bits = o.bits; q.pos.set(o.x,o.y,o.z); q.onSnow = !!(bits&1); q.grind = bits&16 ? S : null; const g = groundHeight(o.x,-o.z); if (q.onSnow && !q.grind && Math.abs(g-o.y) < 3 || q.pos.y < g) q.pos.y = g;
      if (a && b.t > a.t) q.vel.set(b.x-a.x,b.y-a.y,b.z-a.z).multiplyScalar(1/(b.t-a.t)).clampLength(0,80); for (const k of ["heading","pitch","flip","spin","steer","charge","reach","fall","flipRate","spinRate"]) q[k] = o[k]; if (q.fall < .02) q.fall = 0; q.fall = Math.min(q.fall,FALL_TIME); q.charge = clamp(q.charge,0,1); q.reach = clamp(q.reach,0,1); q.steer = clamp(q.steer,-1,1);
      q.switched = !!(bits&2); q.holdL = !!(bits&4); q.holdR = !!(bits&8); q.jet = !!(bits&32); q.finished = !!(bits&64); if (q.onSnow && q.air) q.crouch = .8; q.air = q.onSnow ? 0 : 1; p.anchor.copy(q.pos); return true;
    },
    pose(p, dt, out, root) {
      const q = p.s; q.time = S.time; q.crouch *= 1-ease(4,dt); if (!dt) { p.mind.pose = null; q.snap = true; }
      wearing(p,() => { for (const k of KEEP) rig[k] = p.mind[k]; poseSkier(q,q.pos,dt); for (const k of KEEP) p.mind[k] = rig[k]; bones(out); root.copy(rig.group.matrixWorld); });
    }
  });
  const before = advance; advance = dt => { before(dt); crowd.move(); };
})();
