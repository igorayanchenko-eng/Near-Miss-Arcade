// "Make your own game": idea, survey, playing. Everything happens in the browser: nothing is sent anywhere, and it costs nothing.
// words.js understands the idea, games.js has the ten kinds of game, draw.js draws them.
"use strict";
{
  const $ = id => document.getElementById(id), { PLACES, KINDS, TWISTS, NO_WIND, NO_GIANTS, LIKES, STARS, nameOf } = Words;
  const SAVED = "nma-made", MOST = 24, COLORS = [["#d93a2b","#8f1c14"],["#17803f","#0c5327"],["#1a7d8a","#0b525d"],["#7a3cf0","#4a1ba6"],["#c42c7b","#7d124c"]];
  const TRIES = ["A frog crossing a river of lava", "Tiny tanks on a kitchen table", "Stack pancakes as high as you can", "Escape a maze before the lights go out", "A dragon that delivers pizza"];
  const LOOKS = { retro: "Retro pixels", cartoon: "Cartoon", real: "Realistic", neon: "Neon glow", blocks: "Toy blocks" }, LOOK_WORDS = { retro: "retro pixel pixels old arcade 8bit 8 16", cartoon: "cartoon cute funny silly", real: "realistic real", neon: "neon glow glowing cyber cyberpunk tron", blocks: "lego block blocks brick toy toys tiny voxel minecraft" };
  const cap = t => t[0].toUpperCase() + t.slice(1), pick = l => l[Math.random() * l.length | 0], an = w => (/^[aeiou]/.test(w) && !/^(uni|ufo)/.test(w) ? "an " : "a ") + w;
  const title = (kind, hero, good) => { const h = cap(nameOf(hero)); return { run: h + " Rush", jump: h + " Up", cross: h + " Crossing", shoot: h + " Attack", maze: h + " Maze", stack: cap(nameOf(good)) + " Tower", catch: h + " Catch", fly: h + " Flight", eat: "Hungry " + h, smash: h + " Smash" }[kind]; };

  let mine = []; try { mine = JSON.parse(localStorage.getItem(SAVED)) || []; } catch {} if (!Array.isArray(mine)) mine = []; mine = mine.filter(g => g && g.spec && Games.KINDS[g.spec.kind] && PLACES[g.spec.place]);
  const keep = () => { try { localStorage.setItem(SAVED, JSON.stringify(mine)); } catch {} };

  // ----- screens -----
  let game = null, idea = null, plan = null, now = null;
  function show(which) {
    document.body.classList.toggle("playing", which === "play"); for (const s of ["idea", "survey", "play"]) $(s).hidden = s !== which;
    if (which !== "play") { game?.stop(); game = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); scrollTo(0, 0); }
    if (which === "idea") list(); if (which === "survey") $("gameName").focus({ preventScroll: true });
  }
  const bad = (where, text) => { $(where).textContent = text || ""; $(where).hidden = !text; };
  function list() {
    $("mine").hidden = !mine.length;
    $("mine").querySelector("ul").replaceChildren(...mine.map(g => {
      const li = document.createElement("li"), open = document.createElement("button"), x = document.createElement("button"), c = COLORS[g.spec.seed % COLORS.length]; li.style.setProperty("--c", c[0]); li.style.setProperty("--s", c[1]);
      open.className = "open"; const label = g.spec.hero + " " + g.name + ", " + g.spec.dim; open.textContent = label; open.onclick = () => play(g); x.className = "x"; x.textContent = "×"; x.setAttribute("aria-label", "Delete " + g.name);
      x.onclick = () => { if (x.dataset.sure) { mine = mine.filter(m => m !== g); keep(); list(); } else { x.dataset.sure = 1; open.textContent = "Press × again to delete " + g.name; setTimeout(() => { delete x.dataset.sure; open.textContent = label; }, 4000); } };
      li.append(open, x); return li;
    }));
  }

  // ----- 1. the idea -----
  $("ideaF").onsubmit = e => {
    e.preventDefault(); const text = $("text").value.trim(); bad("ideaBad"); if (text.length < 3) { bad("ideaBad", "Type an idea for a game first."); return $("text").focus(); }
    ask(text);
  };
  $("text").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("ideaF").requestSubmit(); } };
  for (const t of TRIES) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.onclick = () => { $("text").value = t; $("text").focus(); }; $("tries").append(b); }

  // ----- 2. the survey. The best guess is chosen already, so "Make my game" works at once -----
  // fills in what the idea didn't say
  function think(text) {
    const r = Words.read(text), place = r.place || pick(["forest", "space", "sea", "city", "clouds", "candy", "beach", "castle"]), p = PLACES[place];
    const hero = r.hero, good = r.good || (LIKES[hero] !== r.bad && LIKES[hero]) || p.good, other = [p.bad, "🗿", "👾", "💣"].find(g => g !== hero && g !== good), foe = r.bad && r.bad !== good ? r.bad : other;
    const order = [...r.score].map(([k, n]) => [k, n + Math.random() * .5]).sort((a, b) => b[1] - a[1]).map(([k]) => k), has = l => l.split(" ").some(w => r.words.includes(w));
    return { ...r, hero, good, bad: foe, place, kinds: order.slice(0, 5), look: Object.keys(LOOKS).find(k => has(LOOK_WORDS[k])) || pick(["cartoon", "blocks"]), dim: has("2d") ? "2D" : "3D" };
  }
  function ask(text, old) {
    idea = text; plan = old ? { ...think(text), ...old.plan } : think(text); const p = plan, star = p.hero, q = [];
    if (!star || p.asked) { p.asked = true; q.push(["hero", "Who is the star?", STARS.map(g => [g, g + " " + cap(nameOf(g))]), star || STARS[0]]); }
    q.push(["dim", "2D or 3D?", [["2D", "2D"], ["3D", "3D"]], p.dim], ["look", "What should it look like?", Object.entries(LOOKS), p.look], ["kind", "What do you do in it?", p.kinds.map(k => [k, KINDS[k][0]]), p.kind || p.kinds[0]], ["twist", "Any surprises?", Object.entries(TWISTS).map(([k, [n]]) => [k, n]), p.twist]);
    $("questions").replaceChildren(...q.map(([id, label, options, chosen]) => {
      const f = document.createElement("fieldset"), l = document.createElement("legend"), box = document.createElement("div"); l.textContent = label; box.className = "picks";
      for (const [v, t] of options) { const la = document.createElement("label"), r = document.createElement("input"), s = document.createElement("span"); r.type = "radio"; r.name = id; r.value = v; r.checked = v === chosen; s.textContent = t; la.append(r, s); box.append(la); }
      f.append(l, box); return f;
    }));
    bad("surveyBad"); update(); show("survey");
  }
  const answers = () => Object.fromEntries(new FormData($("surveyF")));
  // the name, the sentence and the surprises follow the answers
  function update() {
    const a = answers(), hero = a.hero || plan.hero, { good, bad: foe } = parts(hero); $("gameName").textContent = title(a.kind, hero, good);
    $("reply").textContent = (plan.known ? "" : "I don't know those words yet, so pick the star yourself. ") + `You play ${an(nameOf(hero))} ${{ volcano: "on a volcano", snow: "in the snow", sea: "in the sea", space: "in space", forest: "in the forest", desert: "in the desert", city: "in the city", kitchen: "in the kitchen", castle: "at the castle", spooky: "on a spooky night", beach: "on the beach", farm: "on the farm", clouds: "up in the clouds", school: "at school", candy: "in candy land", stadium: "in a stadium" }[plan.place]}, with ${Words.many(good)} to get and ${Words.many(foe)} to watch out for.`;
    for (const i of document.querySelectorAll("input[name=twist]")) { const no = (i.value === "wind" && NO_WIND.includes(a.kind)) || (i.value === "giants" && NO_GIANTS.includes(a.kind)); i.parentNode.hidden = no; if (no && i.checked) document.querySelector("input[name=twist][value=none]").checked = true; }
  }
  // the hero never collects or fears itself
  function parts(hero) { let { good, bad: foe } = plan; if (!plan.saidGood && plan.asked) good = LIKES[hero] || good; if (good === hero) good = "⭐"; if (foe === hero || foe === good) foe = ["🗿", "💣", "👾"].find(g => g !== hero && g !== good); return { good, bad: foe }; }
  $("surveyF").onchange = update;
  $("surveyF").onsubmit = e => {
    e.preventDefault(); const a = answers(), hero = a.hero || plan.hero, spec = { seed: 1 + Math.random() * 99999 | 0, hero, ...parts(hero), place: plan.place, dim: a.dim, look: a.look, kind: a.kind, twist: a.twist }; spec.name = title(a.kind, hero, spec.good);
    const g = { id: now?.changing || Date.now().toString(36), name: spec.name, spec, idea, plan: { ...plan, ...a, words: undefined, score: undefined, hero } }; mine = [g, ...mine.filter(m => m.id !== g.id)].slice(0, MOST); keep();
    try { window.umami?.track("Made a game"); } catch {} play(g);
  };
  $("again").onclick = () => { now = null; show("idea"); $("text").focus(); };

  // ----- 3. playing -----
  let library = null; const three = () => window.THREE ? Promise.resolve() : library ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "../shared/three.min.js"; s.onload = ok; s.onerror = () => { library = null; no(); }; document.head.append(s); });
  async function play(g) {
    now = g; game?.stop(); game = null; $("playName").textContent = g.name; show("play"); let spec = g.spec;
    if (spec.dim === "3D") try { $("frame").textContent = ""; await three(); } catch { spec = { ...spec, dim: "2D" }; } if (now !== g || $("play").hidden) return;
    try { game = Games.start(spec, $("frame")); } catch (e) { if (spec.dim !== "3D") throw e; game = Games.start({ ...spec, dim: "2D" }, $("frame")); }      // no 3D on this device
  }
  $("changeB").onclick = () => { const g = now; now = { changing: g.id }; ask(g.idea || g.name, g); };
  $("newB").onclick = () => { now = null; $("text").value = ""; bad("ideaBad"); show("idea"); $("text").focus(); };
  $("fullB").onclick = () => { $("frame").requestFullscreen?.().then(() => game?.focus()).catch(() => {}); }; if (!document.fullscreenEnabled) $("fullB").hidden = true;
  window.maker = { get game() { return game; } };
  show("idea");
}
