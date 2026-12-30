// "Make your own game": idea, survey, waiting, playing. The program on the server (server/maker.py) asks Claude and sends the game back.
// The game runs in a locked box: an iframe that can't reach this page, the visitor's saved things, or any other website.
"use strict";
{
  const $ = id => document.getElementById(id);
  const SAVED = "nma-made", BUSY = "nma-making", MOST = 12, EXPECTED = 34000;   // letters in a usual game, for the wall of bricks
  const COLORS = [["#ff4b3a","#a8201c"],["#2fb469","#17703d"],["#1d8d9b","#0d5a66"],["#7a3cf0","#4a1ba6"],["#d8368b","#8c1656"]];
  const TRIES = ["A frog crossing a river of lava", "Tiny tanks on a kitchen table", "Stack pancakes as high as you can", "Escape a maze before the lights go out", "A dragon that delivers pizza"];
  const LOST = "The connection was lost. Try again.";

  // ----- what this browser keeps: the visitor's games, and the one that is being made now -----
  const read = (box, key, none) => { try { return JSON.parse(box.getItem(key)) ?? none; } catch { return none; } };
  const keep = (box, key, value) => { try { value === null ? box.removeItem(key) : box.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  let mine = read(localStorage, SAVED, []); if (!Array.isArray(mine)) mine = [];
  function save(game) {
    mine = [game, ...mine.filter(g => g.id !== game.id)].slice(0, MOST);
    while (!keep(localStorage, SAVED, mine) && mine.length > 1) mine.pop();     // full: the oldest goes
  }

  // ----- screens -----
  let now = "idea", game = null, id = null, name = "";
  function show(which) {
    now = which; document.body.classList.toggle("playing", which === "play");
    for (const s of ["idea", "survey", "making", "play"]) $(s).hidden = s !== which;
    if (which !== "play") { $("frame").replaceChildren(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); scrollTo(0, 0); }
    if (which === "idea") list();
    if (which === "survey") $("gameName").focus({ preventScroll: true });
    if (which === "making") $("makingName").focus({ preventScroll: true });
  }
  const bad = (where, text) => { $(where).textContent = text || ""; $(where).hidden = !text; };
  function list() {
    $("mine").hidden = !mine.length;
    $("mine").querySelector("ul").replaceChildren(...mine.map((g, i) => {
      const li = document.createElement("li"), open = document.createElement("button"), x = document.createElement("button"), c = COLORS[(g.id.charCodeAt(0) + g.id.charCodeAt(1)) % COLORS.length];
      li.style.setProperty("--c", c[0]); li.style.setProperty("--s", c[1]);
      open.className = "open"; open.textContent = g.name; open.onclick = () => play(g);
      x.className = "x"; x.textContent = "×"; x.setAttribute("aria-label", "Delete " + g.name);
      x.onclick = () => { if (x.dataset.sure) { mine.splice(i, 1); keep(localStorage, SAVED, mine); list(); } else { x.dataset.sure = 1; open.textContent = "Press × again to delete " + g.name; setTimeout(() => { delete x.dataset.sure; open.textContent = g.name; }, 4000); } };
      li.append(open, x); return li;
    }));
  }

  // ----- the line to the server. While a game is being made it calls again when the line drops -----
  let ws = null, waiting = null, tries = 0, timer = 0;
  function call(message) {
    waiting = message || waiting;
    if (ws?.readyState === 1) { if (waiting) { ws.send(JSON.stringify(waiting)); waiting = null; } return; }
    if (ws) return;
    try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/maker"); } catch { return; }
    ws.onopen = () => { tries = 0; if (waiting) { ws.send(JSON.stringify(waiting)); waiting = null; } };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } hear(m); };
    ws.onclose = () => {
      ws = null; clearTimeout(timer);
      if (now === "making") { if (++tries > 8) { waiting = null; return stopped(LOST); } waiting ||= { t: "back", id }; timer = setTimeout(call, 1000 * Math.min(tries, 5)); }
      else if (waiting || $("ideaGo").disabled) { waiting = null; hear({ t: "no", why: "off", say: "The game maker isn't open right now. Try again later." }); }
    };
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && now === "making" && !ws) { tries = 0; clearTimeout(timer); call({ t: "back", id }); } });

  function hear(m) {
    if (m.t === "hi") { if (!m.open && now === "idea") bad("ideaBad", "All of today's games have been made. Come back tomorrow for more."); }
    else if (m.t === "survey") { ready(); id = m.id; name = m.name; ask(m); }
    else if (m.t === "at" && m.id === id && now === "making") write(m.n, m.code);
    else if (m.t === "game" && m.id === id && now === "making") { keep(sessionStorage, BUSY, null); const g = { id: m.id, name: m.name, html: m.html, version: m.version, at: Date.now() }; save(g); note(m.name); play(g, true); }
    else if (m.t === "no") { ready(); if (now === "idea") bad("ideaBad", m.say); else if (now === "making") stopped(m.say); }
  }
  const note = () => { try { window.umami?.track("Made a game"); } catch {} };

  // ----- 1. the idea -----
  const ready = () => { $("ideaGo").disabled = false; $("ideaGo").textContent = "Next"; };
  $("ideaF").onsubmit = e => {
    e.preventDefault(); const idea = $("text").value.trim(); bad("ideaBad");
    if (idea.length < 3) { bad("ideaBad", "Type an idea for a game first."); return $("text").focus(); }
    $("ideaGo").disabled = true; $("ideaGo").textContent = "Thinking…"; call({ t: "idea", idea });
  };
  $("text").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!$("ideaGo").disabled) $("ideaF").requestSubmit(); } };
  for (const t of TRIES) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.onclick = () => { $("text").value = t; $("text").focus(); }; $("tries").append(b); }

  // ----- 2. the survey. Claude's own suggestion is chosen already, so "Make my game" works at once -----
  function ask(m) {
    $("gameName").textContent = m.name; $("reply").textContent = m.say; bad("surveyBad");
    $("questions").replaceChildren(...m.questions.map((q, n) => {
      const f = document.createElement("fieldset"), l = document.createElement("legend"), p = document.createElement("div"); l.textContent = q.ask; p.className = "picks";
      q.options.forEach((o, i) => { const la = document.createElement("label"), r = document.createElement("input"), s = document.createElement("span"); r.type = "radio"; r.name = "q" + n; r.value = i; r.checked = i === q.pick; s.textContent = o; la.append(r, s); p.append(la); });
      f.append(l, p); return f;
    }));
    show("survey");
  }
  $("surveyF").onsubmit = e => {
    e.preventDefault(); const f = new FormData($("surveyF")), answers = []; for (let n = 0; f.has("q" + n); n++) answers.push(+f.get("q" + n));
    game = null; make({ t: "make", id, answers });
  };
  $("again").onclick = () => { show("idea"); $("text").focus(); };

  // ----- 3. waiting -----
  const COUNT = 50; let from = 0;
  for (let i = 0; i < COUNT; i++) $("bricks").append(document.createElement("i"));
  function make(message, say) {
    $("makingName").textContent = name; $("status").textContent = say || "Thinking up your game"; $("code").firstChild.textContent = ""; from = 0;
    for (const b of $("bricks").children) b.className = "";
    keep(sessionStorage, BUSY, { id, name }); tries = 0; show("making"); call(message);
  }
  function write(n, code) {
    const t = $("code").firstChild;
    if (n > from) { t.textContent = (t.textContent + code).slice(-900); from = n; $("status").textContent = "Writing the code: " + n.toLocaleString("en") + " letters so far"; }
    // the wall never quite fills before the game is there, however long the code gets
    const on = Math.floor(COUNT * .97 * (1 - Math.exp(-n / EXPECTED * 1.9)));
    for (let i = 0; i < on; i++) { const b = $("bricks").children[COUNT - 10 * (1 + (i / 10 | 0)) + i % 10]; if (!b.className) { const c = COLORS[(i * 7 + (i / 10 | 0) * 3) % 5]; b.style.setProperty("--c", c[0]); b.style.setProperty("--s", c[1]); b.className = "on"; } }
  }
  // it didn't work out: back to where the visitor was, with the reason
  function stopped(say) {
    keep(sessionStorage, BUSY, null);
    if (game) { play(game); tell(say); }
    else if ($("questions").children.length) { show("survey"); bad("surveyBad", say); }
    else { show("idea"); bad("ideaBad", say); }
  }

  // ----- 4. playing -----
  const HERE = location.origin, LIBRARY = HERE + "/shared/three.min.js";
  // goes in front of the game: what it may load (nothing but the 3D library), and a messenger that says when it breaks
  const LOCK = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline' ${LIBRARY};style-src 'unsafe-inline';img-src data: blob:;media-src data: blob:;font-src data:;form-action 'none';base-uri 'none'"><script>{let n=0;const s=m=>{if(n++<3)parent.postMessage({nma:"broke",error:String(m).slice(0,400)},"*")};addEventListener("error",e=>s(e.message+(e.lineno?" (line "+e.lineno+", "+e.colno+")":"")));addEventListener("unhandledrejection",e=>s(e.reason&&e.reason.message||e.reason))}<\/script>`;
  const boxed = html => LOCK + html.replace(/^\s*<!doctype[^>]*>/i, "").replace(/(<script[^>]*\ssrc=)(["'])[^"']*three[^"']*\2/gi, (_, a) => a + '"' + LIBRARY + '"');
  let frame = null, started = 0, fresh = false;
  function play(g, isNew) {
    game = g; id = g.id; name = g.name; fresh = !!isNew; tell(); $("playName").textContent = g.name; show("play");
    frame = document.createElement("iframe"); frame.setAttribute("sandbox", "allow-scripts allow-pointer-lock"); frame.setAttribute("allow", "autoplay; gamepad; fullscreen 'none'"); frame.title = g.name;
    frame.srcdoc = boxed(g.html); started = performance.now(); frame.onload = () => frame.focus();
    $("frame").replaceChildren(frame);
  }
  const tell = say => { $("note").firstElementChild.textContent = say || ""; $("note").hidden = !say; };
  $("note").querySelector("button").onclick = () => { tell(); frame?.focus(); };
  addEventListener("message", e => {
    if (!frame || e.source !== frame.contentWindow || e.data?.nma !== "broke" || now !== "play") return;
    if (!fresh) return;                                         // an older game that breaks now and then is left alone
    fresh = false; const error = String(e.data.error).slice(0, 400);
    if (!game.fixed) { game.fixed = true; make({ t: "fix", id, error }, "The game has a mistake in it, so it's being repaired"); }
    else tell("This game has a mistake in it. Press \"Change it\" and say what goes wrong.");
  });
  $("newB").onclick = () => { $("text").value = ""; bad("ideaBad"); show("idea"); $("text").focus(); };
  $("fullB").onclick = () => { $("frame").requestFullscreen?.().then(() => frame.focus()).catch(() => {}); };
  if (!document.fullscreenEnabled) $("fullB").hidden = true;
  $("changeB").onclick = () => { $("want").value = ""; bad("changeBad"); $("change").showModal(); };
  $("changeNo").onclick = () => $("change").close();
  $("change").addEventListener("close", () => { if (now === "play") frame?.focus(); });
  $("changeF").onsubmit = e => {
    e.preventDefault(); const want = $("want").value.trim(); if (want.length < 3) return bad("changeBad", "Type what you want to change.");
    $("change").close(); make({ t: "change", id, want }, "Changing your game");
  };

  // ----- opening the page: carry on with a game that is being made -----
  const busy = read(sessionStorage, BUSY, null);
  if (busy?.id) { id = busy.id; name = busy.name || ""; game = mine.find(g => g.id === id) || null; make({ t: "back", id }); }
  else { show("idea"); call({ t: "hi" }); }
}
