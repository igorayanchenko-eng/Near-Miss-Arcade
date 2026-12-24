// Everyone else at your surf spot in Down the Line, live. It builds on the game itself (body, dress, poseSurfer and so on), on crowd.js and on race.js.
// Each browser runs its own wave, so the others are drawn at the same place on yours: as far ahead of the curl, and as high up the face.
(function () {
  "use strict";      // so nothing in here can replace something of the game with the same name
  const A = V3(), B3 = V3(), M3 = V3(), M = new THREE.Matrix4(), NM = new THREE.Matrix3(), HEADBONE = BONES, BOARD = BONES+1, CUFF = BONES+2, STATE = ["dir","hold","p","v","age","land","wasAir","who","swing","sv","turn","fell","fall","claim"];
  let twin = null, doneAt = 0;
  // do something with the spare body in place of your own
  function wearing(p, fn) {
    const mine = {S, body, shadow, readInput, look:{...LOOK}, dye:{...DYE}, lean:{...airLean}}; Object.assign(airLean,p.lean ||= {x:0,z:0}); S = p.s; body = twin.body; shadow = twin.shadow; Object.assign(LOOK,p.outfit); Object.assign(DYE,twin.dye); readInput = () => p.keys; setJoints(LOOK.build); body.sway = null;
    try { fn(); } finally { Object.assign(p.lean,airLean); Object.assign(airLean,mine.lean); S = mine.S; body = mine.body; shadow = mine.shadow; readInput = mine.readInput; Object.assign(LOOK,mine.look); Object.assign(DYE,mine.dye); setJoints(LOOK.build); }
  }
  function makeTwin() {
    const mine = {body, shadow, look:{...LOOK}, dye:{...DYE}}; for (const k in DYE) DYE[k] = {value:DYE[k].value?.clone?.() ?? DYE[k].value};
    buildSurfer(); twin = {body, shadow, dye:{...DYE}}; body = mine.body; shadow = mine.shadow; Object.assign(DYE,mine.dye); Object.assign(LOOK,mine.look); setJoints(LOOK.build); scene.remove(twin.body.g,twin.shadow);
  }
  // a picture's colours, much smaller, to read off at a point. LIN turns 0-255 into light
  const PIC = 128, small = document.createElement("canvas"); small.width = small.height = PIC; const pen = small.getContext("2d",{willReadFrequently:true}), LIN = Float32Array.from({length:256},(_,i) => (i /= 255) <= .04045 ? i/12.92 : ((i+.055)/1.055)**2.4);
  function reader(map) { const i = map?.image; if (!i || i.complete === false) return null; pen.clearRect(0,0,PIC,PIC); pen.drawImage(i,0,0,PIC,PIC); const data = pen.getImageData(0,0,PIC,PIC).data; return Object.assign((u,w) => (Math.floor(clamp(map.flipY ? 1-w : w,0,.9999)*PIC)*PIC+Math.floor(clamp(u,0,.9999)*PIC))*4,{data}); }
  // which parts of the body are covered, and in which of the two colours: CLOTH from the game, for one point instead of one dot on the screen
  function cloth(r, limb, headed, outfit, top) {
    const px = .006, E = v => { const t = clamp((v+px)/(2*px),0,1); return t*t*(3-2*t); }, max = Math.max, abs = Math.abs, ax = abs(r[0]), y = r[1], z = r[2], arm = smooth((limb[0]-.35)/.3), at = limb[1]*.25, lt = limb[2], neck = y+clamp(z,-.02,.11)*.15-smooth((ax-.055)/.045)*.06, yoke = y-1.335+ax*.16, side = ax-.112-.05*smooth((1.1-y)/.14)-max(z,0)*.35; let c = 0, a = 0;
    if (outfit < .5) { c = mix(E(1.475-neck),E(.488-at),arm)*E((1.93-lt)*.44); a = max(E(yoke)*(1-arm),arm*E(.17-at),E(side)*E(y-.95)*(1-arm),arm*E(at-.462),(1-arm)*(y < .6 ? 1 : 0)*E((lt-1.86)*.44)); }
    else if (outfit < 1.5) { c = mix(E(1.475-neck),E(.15-at),arm)*E((.62-lt)*.42); a = max(E(yoke)*(1-arm),arm*E(at-.128),(1-arm)*(y < .9 ? 1 : 0)*E((lt-.56)*.42),E(side)*E(y-.95)*(1-arm)); }
    else if (outfit < 2.5) { if (top > .5) { c = (1-arm)*E(y-1.155)*max(E(1.335-y-ax*.1),E(.02-abs(ax-.095))*(y < 1.52 ? 1 : 0)); a = E(1.175-y); } }
    else if (outfit < 3.5) { c = mix(E(1.462-neck),E(.19-at),arm)*E(y-.93); a = max(arm*E(at-.165),(1-arm)*E(neck-1.45)*E(.085-ax),(1-arm)*E(.028-abs(y-1.225))); }
    else { c = mix(E(1.475-neck),E(.485-at),arm)*E(y-.8-ax*.35+(z <= 0 ? .05 : 0)); a = max(arm,(1-arm)*E((Math.sin((y+ax*.55)*26)-.35)*.03)*(y < 1.2 ? 1 : 0),(1-arm)*E(neck-1.462)*E(.085-ax)); }
    return [c*(1-smooth((headed-.45)/.1)),clamp(a,0,1)];
  }
  // the face is drawn by the game's own toonFace, from the place on the resting head. How open to the sky a point is comes along as its colour
  const HEAD_COLOUR = "{ float wet,paint; diffuseColor.rgb=toonFace(uSkin,vAt,uHair,uIris,uWoman,0.,0.,uZinc,max((fwidth(vAt.x)+fwidth(vAt.y))*.6,.0002),wet,paint)*vColor.rgb; }";
  // the fourth number of a point's colour says how much is cloth, which doesn't shine (as in dyeing() in the game)
  const BODY_COLOUR = "diffuseColor.rgb*=vColor.rgb;", MATTE = "{ float shine=mix(.04,1.,vColor.a); reflectedLight.directSpecular*=shine; reflectedLight.indirectSpecular*=shine; }";
  const known = {}, once = (k,f) => known[k] ||= f(), fill = (C,at,r,g,b,cloth = 0) => { C[at] = clamp(r,0,1)*65535; C[at+1] = clamp(g,0,1)*65535; C[at+2] = clamp(b,0,1)*65535; C[at+3] = (1-cloth)*65535; };
  const plain = (q,c) => [q,(C,at) => { for (let i = 0; i < q.n; i++) fill(C,at+i*4,c[0],c[1],c[2]); }];
  // some or all triangles of a shape, as a piece. ids = which points of the shape they were
  function cut(piece, g, keepTri, bone, matrix, change, size) {
    const P = g.attributes.position, N = g.attributes.normal, I = g.index, map = new Map(), n = I ? I.count : P.count, ids = [], idx = [], pos = [], nor = [], bo = [], we = [], K = g.attributes.skinIndex, W = g.attributes.skinWeight; if (matrix) NM.getNormalMatrix(matrix);
    for (let i = 0; i < n; i += 3) { const t = [0,1,2].map(k => I ? I.getX(i+k) : i+k); if (keepTri && !keepTri(P,t)) continue; for (const k of t) { if (!map.has(k)) { map.set(k,ids.length); ids.push(k); A.fromBufferAttribute(P,k); B3.fromBufferAttribute(N,k); change?.(k,A); if (matrix) { A.applyMatrix4(matrix); B3.applyMatrix3(NM).normalize(); } pos.push(A.x,A.y,A.z); nor.push(B3.x,B3.y,B3.z); if (bone >= 0) bo.push(bone); else for (let c = 0; c < 4; c++) { bo.push(K.array[k*4+c]); we.push(W.array[k*4+c]); } } idx.push(map.get(k)); } }
    return Object.assign(piece(pos,nor,bo,we,idx,undefined,size),{ids});
  }
  // where a part sits, seen from the head or the board
  function placeIn(o, top) { const m = new THREE.Matrix4(); for (; o !== top; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); } return m; }
  function make(p, piece) {
    if (!twin) makeTwin(); p.outfit = {...LOOK}; for (const o of OPTIONS) { const v = p.look[o.id]; if (Number.isInteger(v) && v >= 0 && v < (o.items||o.colors).length) p.outfit[o.id] = v; }
    p.s = newSurfer(); p.s.safe = -1; p.keys = {}; p.mind = {dir:V3(1,0,0), hold:{q:0,e:0}, p:null, v:null, age:9, land:0, wasAir:false, who:p.s, swing:V3(), sv:V3(), turn:0, fell:false, fall:null}; const shapes = [], pieces = [];
    wearing(p,() => {
      dress(); const B = body, D = DYE, skin = D.skin.value.toArray(), main = D.main.value.toArray(), accent = D.accent.value.toArray(), fit = D.outfit.value, top = D.top.value, who = LOOK.gender+"-"+LOOK.build, pale = smooth((skin[0]-.1)/.4);
      // the body itself: skin, and a wetsuit or top where it is covered
      const g = B.skin.geometry, a = g.attributes, loose = fit > 2.5 && fit < 3.5, more = loose ? .0065 : .0036;
      // the body's own head is left out: the head is a model of its own (below)
      const whole = once("body"+who+"-"+fit+top,() => { const cover = [], q = cut(piece,g,(P,t) => t.some(k => collar(P.getY(k),P.getZ(k)) < NECK) && !t.some(k => P.getZ(k) > .142 && P.getY(k) > 1.478) && !(fit > 1.5 && fit < 3.5 && t.every(k => Math.abs(P.getX(k)) < .07 && P.getY(k) > .77 && P.getY(k) < .93)),-1,null,(k,P) => { const [c,acc] = cloth([P.x,P.y,P.z],[a.aLimb.getX(k),a.aLimb.getY(k),a.aLimb.getZ(k)],a.aTone.getW(k),fit,top), s = a.aSoft.array, n = a.aSoftN.array; cover.push(c,acc); B3.lerp(M3.fromArray(n,k*3),c).normalize();
        P.x += (s[k*3]+n[k*3]*more)*c; P.y += (s[k*3+1]+n[k*3+1]*more)*c; P.z += (s[k*3+2]+n[k*3+2]*more)*c; }); return Object.assign(q,{cover}); });
      const lipA = [.97,.9,.87].map((v,i) => mix(v,[1.02,.8,.76][i],pale)), lipB = [1.1,.86,.86].map((v,i) => mix(v,[.93,.6,.58][i],pale)), tone = a.aTone.array;
      pieces.push([whole,(C,at) => { const o = [0,0,0]; for (let i = 0; i < whole.n; i++, at += 4) { const k = whole.ids[i], c = whole.cover[i*2], acc = whole.cover[i*2+1], lip = smooth((tone[k*4]-.25)/.55)*.8, red = tone[k*4+1], light = .55+.45*a.aAO.getX(k), under = 1-.3*smooth((collar(a.position.getY(k),a.position.getZ(k))-1.5)/.075);
        for (let x = 0; x < 3; x++) o[x] = mix(skin[x]*under*mix(1,lipA[x],red)*mix(1,lipB[x],lip),mix(main[x],accent[x],acc),c)*light; fill(C,at,o[0],o[1],o[2],c); } }]);
      if (B.shorts.visible) { const q = once("shorts"+who,() => cut(piece,B.shorts.geometry,(P,t) => t.some(k => P.getY(k) > HEM) && t.some(k => P.getY(k) < WAIST),-1,null,(k,P) => { P.y = clamp(P.y,HEM,WAIST); })); pieces.push([q,(C,at) => { for (let i = 0; i < q.n; i++) { const x = q.position[i*3], y = q.position[i*3+1], w = q.position[i*3+2]-.012-.012*Math.sin(y*20), c = y < HEM+.026 || y > 1.003 || Math.abs(w) < .026 && Math.abs(x) > .14 ? accent : main; fill(C,at+i*4,c[0],c[1],c[2],1); } }]); }
      // things that keep their shape: shades, board, fins, leash
      const stiff = (o, top, bone, key) => once(key,() => cut(piece,o.geometry,null,bone,placeIn(o,top)));
      if (B.shades.visible) { let i = 0; B.shades.traverse(o => { if (o.isMesh) pieces.push(plain(stiff(o,B.head,HEADBONE,"shades"+i++),[.02,.025,.03])); }); }
      { const q = stiff(B.plank,B.board,BOARD,"board"), see = reader(B.tex), U = B.plank.geometry.attributes.uv; pieces.push([q,(C,at) => { for (let i = 0; i < q.n; i++) { const d = see(U.getX(q.ids[i]),U.getY(q.ids[i])); fill(C,at+i*4,LIN[see.data[d]],LIN[see.data[d+1]],LIN[see.data[d+2]]); } }]); B.board.children.forEach((o,i) => { if (o.isMesh && o !== B.plank) pieces.push(plain(stiff(o,B.board,BOARD,"board"+i),o.material.color.toArray())); }); }
      shapes.push({pieces, code:BODY_COLOUR, light:MATTE});
      // the hair is one colour, like in the game
      const open = (o,i) => .55+.45*o.geometry.attributes.aX.getX(i), hair = D.hair.value.toArray(), locks = once("hair"+LOOK.gender+"-"+LOOK.hair,() => cut(piece,B.hair.geometry,null,-1,null,null,.03)), head = once("head"+LOOK.gender,() => cut(piece,B.face.geometry,null,-1,null,null,.02));
      pieces.push([locks,(C,at) => locks.ids.forEach((k,i) => { const l = open(B.hair,k); fill(C,at+i*4,hair[0]*l,hair[1]*l,hair[2]*l); })]);
      const own = v => ({value:v?.clone?.() ?? v}); shapes.push({pieces:[[head,(C,at) => head.ids.forEach((k,i) => { const l = open(B.face,k); fill(C,at+i*4,l,l,l); })]], code:HEAD_COLOUR, head:"uniform vec3 uSkin,uIris,uHair; uniform float uWoman,uZinc;\n"+TOON_FACE, uniforms:{uSkin:own(D.skin.value), uIris:own(D.iris.value), uHair:own(D.hair.value), uWoman:own(D.woman.value), uZinc:own(D.zinc.value)}});
    });
    return {bones:BONES+3, shapes};
  }

  const T = ["h",100], crowd = window.CROWD = window.makeCrowd({
    fields:[["p",...T],["j",...T],["h","h",5000,1],["v","b",5],["turn","b",100],["wipe",...T],["sunk","b",20],["charge","b",100],["bits","B"],["fly","b",20],["flip","h",1000],["spin","h",1000],["fv","b",8],["sv","b",8],["nx","b",100],["ny","b",100],["nz","b",100],["up",...T],["out",...T],["vx","b",4],["vy","b",4],["vz","b",4],["glow","b",100]], slide:["p","j"],
    place() { if (mode === "done") doneAt ||= performance.now(); else doneAt = 0; return !(mode === "run" || mode === "done" && performance.now()-doneAt < 5000) || window.RACE?.still() ? null : "surf-b-"+SPOT.id; },
    look:() => LOOK, me:() => S.pos, rival:() => window.RACE?.active() ? RACE.rival?.crowd : 0, here:id => window.RACE?.toRival({crowd:id}),
    state() {
      const s = S, a = s.air, i = readInput(), j = a ? a.j ?? s.j : s.j, o = {p:s.p, j, h:s.h, v:s.v, turn:s.turn, wipe:s.wipe, sunk:s.sunk||0, charge:s.charge, glow:G.slow, bits:(a?1:0)+(s.inside?2:0)+(s.claim > 0?4:0)+(i.u?8:0)+(i.d?16:0)+(i.q?32:0)+(i.e?64:0)+(G.card > 0 || mode === "done"?128:0)};
      if (a) { const r = crossSection(s.p); Object.assign(o,{fly:a.t, flip:a.flip, spin:a.spin, fv:a.fv, sv:a.sv, nx:a.n.x, ny:a.n.y, nz:a.n.z, up:s.pos.y-along(r.y,j), out:-s.pos.z-along(r.a,j), vx:s.vel.x, vy:s.vel.y, vz:s.vel.z}); } return o;
    },
    jumped:(a,b) => (a.bits&1) !== (b.bits&1) || !a.wipe !== !b.wipe || Math.abs(a.p-b.p) > 25,
    make, finish:finishColour, material:() => new THREE.MeshStandardMaterial({roughness:.6, envMap:body.M.fin.envMap, envMapIntensity:.55}),
    set(p, o) {
      const q = p.s, bits = o.bits; if (bits&128 || o.wipe > WIPE.end-.1) return false; const r = crossSection(q.p = clamp(o.p,-60,160)); q.x = curl+q.p; q.j = clamp(o.j,3.4,11.3); q.v = clamp(o.v,0,40); q.h = o.h; q.turn = clamp(o.turn,-1,1); q.inside = !!(bits&2); q.charge = clamp(o.charge,0,1); if (bits&4 && !(q.claim > 0)) q.claim = 1.3; q.sunk = o.sunk; q.wipe = Math.max(0,o.wipe); p.keys = {u:!!(bits&8), d:!!(bits&16), q:!!(bits&32), e:!!(bits&64)}; q.inp = p.keys; p.glow = clamp(o.glow,0,1);      // golden while they are in Flow
      if (p.body && p.glow !== p.lit) { p.lit = p.glow; for (const m of p.body.skin) m.emissive.setRGB(.42*p.glow,.26*p.glow,.04*p.glow); }
      if (bits&1) { const a = q.air ||= {}; Object.assign(a,{t:o.fly, flip:o.flip, spin:o.spin, fv:o.fv, sv:o.sv, q:0, e:0, shift:0, j:q.j, ground:along(r.y,q.j), float:1, n:V3(o.nx,o.ny,o.nz)}); if (a.n.lengthSq() < .1) a.n.set(0,1,0); q.vel.set(o.vx,o.vy,o.vz); q.pos.set(q.x,a.ground+o.up,-along(r.a,q.j)-o.out); }
      else { q.air = null; q.pos.set(q.x,along(r.y,q.j),-along(r.a,q.j)); } p.anchor.copy(q.pos); return true;
    },
    pose(p, dt, out, root) {
      wearing(p,() => { const B = body; if (!dt) { p.mind.p = null; p.s.wipe || (p.mind.fell = false); } Object.assign(B,p.mind,{who:p.s}); poseSurfer(dt); for (const k of STATE) p.mind[k] = B[k];
        B.g.updateMatrixWorld(true); root.copy(B.g.matrixWorld); B.man.updateMatrix(); B.board.updateMatrix(); B.cuff.updateMatrix(); B.bones.forEach((b,i) => M.multiplyMatrices(B.man.matrix,b.matrix).toArray(out,i*16)); M.multiplyMatrices(B.man.matrix,B.head.matrix).toArray(out,HEADBONE*16); B.board.matrix.toArray(out,BOARD*16); M.multiplyMatrices(B.man.matrix,B.cuff.matrix).toArray(out,CUFF*16); });
    }
  });
  const before = advance; advance = dt => { before(dt); crowd.move(); };
})();
