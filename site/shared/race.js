// Racing against another person. Both games use this file for the "Race someone" screen, the connection and the countdown.
// What happens on the mountain or the wave is in race-downhill.js and race-surf.js.
// If the racing program on the server is off, only this screen says so. Playing alone never needs it.
window.makeRace = function (game) {
  "use strict";
  const COUNT = 3, SLOW = 45000, GRACE = 10000, STAY = 6000, now = () => performance.now();
  // phase: off, joining, waiting, lobby, loading, count, run, done, won (someone left, and this shows who won), error
  const R = {phase:"off", seat:0, code:"", public:false, both:false, pick:0, k:0, startAt:0, rival:null, problem:""};
  let ws = null, late = 0, noteLeft = 0, wanted = null, ticks = -1, verdict = null;
  const ME = Math.random().toString(36).slice(2,12);      // so your rival knows it's you when you come back after a lost connection

  // ----- what you see -----
  const css = document.createElement("style"); css.textContent = `
    #race{position:fixed;z-index:4;left:max(24px,3vw);top:50%;transform:translateY(-50%);width:min(430px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:flex;flex-direction:column;gap:16px;padding:24px;border-radius:var(--round);background:var(--panel);color:var(--text);box-shadow:0 20px 70px #0006}
    #race[hidden],#raceNote[hidden],#raceCount[hidden],#raceTag[hidden],#raceResult[hidden]{display:none}
    #race h2{font:var(--title);margin:0}#race p{margin:0;line-height:1.4}#race>*{flex:none}
    #race .pick{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
    #race .pick button{display:block;height:auto;min-height:66px;padding:9px 13px;text-align:left;background:var(--quiet);color:inherit;border-radius:12px}#race .pick b{display:block;font-size:17px}#race .pick span{display:block;font-size:14px;font-weight:500;line-height:1.25}
    #race .pick button[aria-pressed=true]{background:var(--on);color:var(--onText)}
    #race form{display:flex;gap:8px;align-items:end}#race label{flex:1;font-size:14px;font-weight:700}
    #race input{display:block;box-sizing:border-box;width:100%;min-width:0;height:48px;margin-top:5px;padding:0 14px;border:2px solid var(--edge);border-radius:12px;background:var(--field);color:inherit;font:700 17px/1 inherit;font-family:inherit}
    #race input{user-select:text;-webkit-user-select:text}
    #raceCode{letter-spacing:.22em;text-transform:uppercase}
    #race .code{font:var(--number);letter-spacing:.1em}
    #race .both{display:flex;gap:10px}#race .both button{flex:1}
    #race .wait{display:flex;align-items:center;gap:12px;font-weight:700}#race .wait::before{content:"";flex:none;width:18px;height:18px;border-radius:50%;border:4px solid var(--edge);border-top-color:var(--hot);animation:raceTurn 1s linear infinite}@keyframes raceTurn{to{transform:rotate(1turn)}}
    .raceOver #done{visibility:hidden}
    #race .plain{background:var(--quiet)}
    #race :focus-visible{outline:3px solid var(--ring);outline-offset:2px}
    #raceCount{position:fixed;z-index:3;left:0;right:0;top:30%;text-align:center;pointer-events:none;color:#fff;font:var(--number);font-size:clamp(90px,22vw,210px);line-height:1;text-shadow:0 5px 40px #000a}#raceCount.words{font-size:clamp(30px,5vw,52px)}#raceCount.beat{animation:raceBeat .9s ease-out both}@keyframes raceBeat{0%{transform:scale(1.5);opacity:0}15%{transform:scale(1);opacity:1}75%{opacity:1}100%{opacity:.2;transform:scale(.92)}}
    #raceNote{position:fixed;z-index:5;left:50%;top:max(150px,24vh);transform:translateX(-50%);width:max-content;max-width:calc(100vw - 32px);padding:10px 20px;border-radius:99px;background:var(--glass);color:#fff;font-weight:700;text-align:center;pointer-events:none}
    #raceTag{position:fixed;z-index:1;left:0;top:0;padding:3px 11px;border-radius:99px;background:var(--hot);color:var(--hotText);font-weight:700;font-size:14px;line-height:1.4;white-space:nowrap;pointer-events:none;will-change:transform}
    #raceResult{width:100%;margin:14px 0 0;border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums}#raceResult td,#raceResult th{padding:9px 12px;font-weight:700}#raceResult th{font-size:14px;padding-block:2px}#raceResult td+td,#raceResult th+th{text-align:right}#raceResult .me{background:var(--quiet)}#raceResult .me td:first-child{border-radius:10px 0 0 10px}#raceResult .me td:last-child{border-radius:0 10px 10px 0}
    @media(max-width:640px),(max-aspect-ratio:1/1){#race{left:0;right:0;top:auto;bottom:0;transform:none;width:auto;max-height:82vh;border-radius:var(--round) var(--round) 0 0;padding:20px 16px}#race .pick{grid-template-columns:1fr 1fr}}
    @media(max-height:560px){#race{padding:14px 18px;gap:10px}#race .pick button{min-height:44px}#race .pick span{display:none}#raceNote{top:84px}}
    @media(prefers-reduced-motion:reduce){#race .wait::before{animation-duration:4s!important}#raceCount.beat{animation:none}}`;
  document.head.append(css);
  const paint = e => { for (const k in game.colours) e.style.setProperty("--"+k,game.colours[k]); return e; };
  const make = (tag, id) => { const e = paint(Object.assign(document.createElement(tag),{id, hidden:true})); document.body.append(e); return e; };
  const panel = make("section","race"), count = make("p","raceCount"), note = make("p","raceNote"), tag = make("div","raceTag"); panel.setAttribute("aria-label","Race someone"); note.setAttribute("role","status");
  const link = () => location.origin+location.pathname+"?race="+R.code;

  function draw(focus = true) {
    if (panel.hidden) return;
    const list = `<div class="pick" role="group" aria-label="${game.pickText}">${game.places.map((p,i) => `<button type="button" data-do="pick" data-i="${i}" aria-pressed="${i === R.pick}"><b>${p.name}</b><span>${p.note}</span></button>`).join("")}</div>`;
    panel.innerHTML = {
      off:`<h2>${game.title}</h2><p>${game.about}</p><button type="button" class="go" data-do="new">Race a friend</button><button type="button" class="plain" data-do="any">Race anyone who's online</button>
        <form><label>Got a code from a friend?<input id="raceCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="BCDF"></label><button class="plain">Join</button></form><button type="button" class="plain" data-do="close">Back to menu</button>`,
      joining:`<h2>${game.title}</h2><p class="wait">Connecting…</p><button type="button" class="plain" data-do="close">Cancel</button>`,
      waiting: R.public ? `<h2>Looking for a rival</h2><p class="wait">Waiting for someone to join…</p><p>This only works while someone else is looking too. Sending a friend a link is usually quicker.</p><div class="both"><button type="button" class="go" data-do="new">Race a friend</button><button type="button" class="plain" data-do="close">Cancel</button></div>`
        : `<h2>Invite your friend</h2><p>Send them this link. The race screen opens for both of you when they join.</p><label>Link<input id="raceLink" readonly value="${link()}"></label><button type="button" class="go" data-do="copy">Copy link</button><p>Or they can type this code:</p><p class="code">${R.code}</p><p class="wait">Waiting for them to join…</p><button type="button" class="plain" data-do="close">Cancel</button>`,
      lobby:`<h2>Your rival is here</h2><p>${game.pickText}. Either of you can choose and start.</p>${list}<button type="button" class="go" data-do="start">Start the race</button><button type="button" class="plain" data-do="close">Leave</button>`,
      won: verdict ? `<h2>${verdict.title}</h2><p>${verdict.why}</p><button type="button" class="go" data-do="lobby">${ws ? "Back to the lobby" : "Continue"}</button>` : "",
      error:`<h2>${game.title}</h2><p>${R.problem}</p><button type="button" class="go" data-do="retry">Try again</button><button type="button" class="plain" data-do="close">Back to menu</button>`
    }[R.phase]||"";
    if (focus) panel.querySelector(".go,button")?.focus({preventScroll:true});
  }
  const show = on => { panel.hidden = !on; document.body.classList.toggle("raceOver",on && R.phase === "won"); if (on) { if (R.phase !== "won") game.hideMenu(); draw(); } };
  const phase = p => { R.phase = p; clearTimeout(late); if (["off","joining","waiting","lobby","won","error"].includes(p)) { count.hidden = tag.hidden = true; show(true); } else show(false); };
  const say = (text, secs = 3) => { note.textContent = text; note.hidden = false; clearTimeout(noteLeft); noteLeft = setTimeout(() => note.hidden = true,secs*1000); };
  const big = (text, words) => { count.hidden = false; count.className = words ? "words" : "beat"; count.textContent = text; if (!words) for (const a of count.getAnimations()) { a.cancel(); a.play(); } };

  // ----- the connection -----
  const tell = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const toRival = m => { if (R.both && ws && ws.readyState === 1 && ws.bufferedAmount < 20000) ws.send("~"+JSON.stringify(m)); };
  function cut() { const w = ws; ws = null; if (w) { w.onclose = w.onmessage = w.onopen = null; w.close(); } }
  function hangUp() { cut(); R.both = false; R.code = ""; away = missing = came = 0; clearTimeout(again); }
  function fail(text) { hangUp(); R.problem = text; phase("error"); }
  function dial(ask) {
    let w; try { w = ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://")+location.host+"/race"); } catch { return false; }
    w.onopen = () => tell({t:"join",game:game.id,...ask}); w.onmessage = e => { if (typeof e.data === "string") try { heard(e.data); } catch (err) { console.error(err); } }; w.onclose = dropped; return true;
  }
  function join(ask) {
    wanted = ask; phase("joining"); if (ws && ws.readyState === 1) return tell({t:"join",game:game.id,...ask});
    hangUp(); if (!dial(ask)) return fail("Racing isn't available right now. You can still play on your own.");
    late = setTimeout(() => fail("The race server didn't answer. Check your internet connection and try again."),10000);
  }
  function dropped() {
    const p = R.phase, had = R.both; ws = null; if (away) { again = setTimeout(comeBack,1200); return; } R.both = false;
    if (["loading","count"].includes(p)) { game.stop(); fail("The connection was lost."); }
    else if (p === "run" || p === "done") { if (open()) { away = now(); missing = 0; say("Connection lost. Trying to get you back in…",GRACE/1000); comeBack(); } else if (had) lost("Connection lost."); }
    else if (p !== "won") fail(p === "joining" ? "Racing isn't available right now. Try again in a minute." : "The connection was lost.");
  }
  function lost(text) { R.both = false; missing = 0; if (R.rival) R.rival.gone = true; if (R.phase === "run") say(text+" You can still finish."); game.changed(); }

  // ----- when someone leaves during a race -----
  // Leaving on purpose (menu, closing the page) decides the race at once. A lost connection or a page in the background gets GRACE to come back
  let away = 0, missing = 0, came = 0, again = 0, last = now(), warned = false, home = 0;      // since when: I lost the connection, my rival did, someone took the empty seat
  const open = () => { const q = R.rival; return (R.phase === "run" || R.phase === "done") && !!q && !q.quit && !q.gone && !(q.end && q.end.sure !== 0); };      // not decided yet
  function comeBack() { clearTimeout(again); if (!away) return; if (!dial({how:"code",code:R.code})) again = setTimeout(comeBack,1200); }
  function ended(won, title, why) {      // the one place where a race ends because someone left
    away = missing = came = 0; clearTimeout(again); verdict = {won, title, why}; game.stop(); game.leftOver?.(); note.hidden = true; phase("won"); game.sound(won ? 1 : 0); clearTimeout(home); home = setTimeout(toLobby,STAY);
  }
  function toLobby() { clearTimeout(home); if (R.phase !== "won") return; R.rival = R.rival && {look:R.rival.look, crowd:R.rival.crowd, id:R.rival.id}; phase(R.both ? "lobby" : ws ? "waiting" : "off"); }
  function win() {
    const q = R.rival; if (q.end) { q.end.sure = 1; missing = 0; if (!R.both) q.gone = true; return game.changed(); }      // they were over the line: what they had counts
    toRival({out:1}); ended(true,"You won!","Your rival left the race.");
  }
  setInterval(() => {
    const t = now(), slept = t-last > 3000; last = t; if (!["run","done"].includes(R.phase) || !R.rival) return; const q = R.rival;
    if (slept) { q.heard = t; if (missing) missing = t; if (away) away = t; return; }      // this page was asleep itself, so it can't tell who was away
    if (away) { if (t-away > GRACE) { hangUp(); ended(false,"Connection lost","You couldn't get back into the race. Check your internet connection."); } return; }
    if (!open() || document.hidden) return; const quiet = t-(missing||q.heard);
    if (quiet > GRACE || missing && came && t-came > 2000) win(); else if (quiet > 3000 && !warned) { warned = true; say("Your rival's connection is gone. You win if they don't come back",6); } else if (quiet < 1000) warned = false;
  },500);
  addEventListener("pagehide",() => { if (open() && !R.mine) { toRival({quit:1}); ws?.close(); } });

  function heard(text) {
    if (text[0] === "~") { const m = JSON.parse(text.slice(1)); if (m && typeof m === "object") fromRival(m); return; }
    const m = JSON.parse(text);
    if (m.t === "room") { R.code = m.code; R.public = m.public; R.seat = m.seat; const fresh = m.both && !R.both; R.both = m.both; if (fresh) toRival({look:game.look()});
      if (away) { away = 0; if (m.both) { toRival({back:ME}); if (R.mine) toRival({end:R.mine}); R.rival.heard = now(); say("You're back in the race"); } else missing = now(); return; }
      if (R.phase === "run" || R.phase === "done") { if (fresh) { if (missing) came = now(); else { say("A rival joined"); game.changed(); } } } else if (R.phase !== "won" && (fresh || !m.both)) { if (fresh) { toRival({pick:R.pick}); game.sound(1); } phase(m.both ? "lobby" : "waiting"); } }
    if (away && m.t === "full") { cut(); again = setTimeout(comeBack,1200); return; }      // the server still holds my old connection
    if (away && m.t === "none") { hangUp(); return ended(false,"Race over","The race server was restarted, so this race doesn't count."); }
    if (m.t === "none") fail("That race doesn't exist any more. Ask your friend for a new link."); if (m.t === "full") fail("That race already has two players."); if (m.t === "bye") fail("You were waiting for a long time, so the connection was closed.");
    if (m.t === "left") { if (["loading","count"].includes(R.phase)) { game.stop(); R.both = false; phase("waiting"); say("Your rival left"); } else if (open()) { R.both = false; missing = now(); came = 0; } else if (R.phase === "run" || R.phase === "done") lost("Your rival left."); else if (R.phase === "won") R.both = false; else { R.both = false; phase("waiting"); say("Your rival left"); } }
    if (m.t === "start" && !["run","count"].includes(R.phase)) load(m);
    if (m.t === "go" && m.k === R.k && R.phase === "loading") { phase("count"); ticks = COUNT+1; R.startAt = now()+COUNT*1000; if (R.seat === 1) sameClock(m.k); }
  }
  function load(m) {
    const at = m.data.place; R.pick = Number.isInteger(at) && game.places[at] ? at : 0; R.k = m.k; R.startAt = Infinity; R.rival = {look:R.rival?.look, crowd:R.rival?.crowd, id:R.rival?.id, last:null, end:null, quit:false, gone:false, heard:now()}; R.mine = null; away = missing = came = 0; warned = false; clearTimeout(home); phase("loading"); note.hidden = true; toRival({look:game.look(), id:ME});
    late = setTimeout(() => { if (R.phase === "loading") { game.stop(); phase(R.both ? "lobby" : "waiting"); say("Your rival's game didn't load in time"); } },SLOW);
    const k = m.k; game.load(R.pick,R.seat,() => { if (R.phase !== "loading" || R.k !== k) return; big("Waiting for your rival…",true); tell({t:"ready",k}); });
  }
  const good = Number.isFinite;
  // both must start at the same moment, also when "go" reached one of them late. The second player asks the first how long it still takes, a few times, and trusts the quickest answer
  let quickest = 1e9;
  function sameClock(k) { quickest = 1e9; const ask = () => { if (R.phase !== "count" || R.k !== k) return; toRival({ask:now()}); setTimeout(ask,200); }; ask(); }
  function fromRival(m) {
    if (Number.isInteger(m.crowd)) { R.rival ||= {}; R.rival.crowd = m.crowd; }      // their number among everyone here (crowd.js), so they are not drawn twice
    if (m.look && typeof m.look === "object") { R.rival ||= {}; R.rival.look = m.look; game.dressed?.(m.look); }
    if (typeof m.id === "string") { R.rival ||= {}; R.rival.id = m.id; }
    if (m.back) { if (["run","done"].includes(R.phase) && m.back === R.rival?.id) { missing = came = 0; R.rival.heard = now(); if (R.mine) toRival({end:R.mine}); say("Your rival is back"); game.changed(); } else toRival({out:1}); }
    if (m.out && open()) return ended(false,"Your rival won","You were away from the race for too long.");
    if (Number.isInteger(m.pick) && game.places[m.pick]) { R.pick = m.pick; if (R.phase === "lobby") draw(false); }
    if (good(m.ask) && R.seat === 0 && R.phase === "count") toRival({answer:m.ask, left:R.startAt-now()});
    if (good(m.answer) && good(m.left) && R.seat === 1 && R.phase === "count") { const trip = now()-m.answer, at = now()+m.left-trip/2; if (trip >= 0 && trip < quickest && Math.abs(at-now()) < 5000) { quickest = trip; R.startAt = at; } }
    const q = R.rival; if (!q || !["count","run","done"].includes(R.phase)) return;
    if (Array.isArray(m.s) && m.s.length < 40 && m.s.every(good)) { q.heard = now(); game.heard(m.s); }
    if (m.end && typeof m.end === "object" && !(q.end && q.end.sure !== 0) && Object.values(m.end).every(v => good(v))) { q.end = m.end; game.changed(); }
    if (m.quit && q.end && q.end.sure === 0) { q.end.sure = 1; game.changed(); }   // left just after the finish line: what they had counts
    if (m.quit && !q.end) { win(); }
  }

  // ----- buttons -----
  const act = {
    new:() => join({how:"new"}), any:() => join({how:"any"}), retry:() => wanted ? join(wanted) : phase("off"),
    lobby:toLobby,
    close:() => { if (R.phase === "won") return toLobby(); hangUp(); R.phase = "off"; R.rival = null; show(false); note.hidden = true; game.showMenu(); },
    copy:async b => { const box = document.getElementById("raceLink"); try { await navigator.clipboard.writeText(link()); } catch { box.select(); document.execCommand("copy"); } b.textContent = "Copied"; setTimeout(() => { if (b.isConnected) b.textContent = "Copy link"; },2000); },
    pick:b => { R.pick = +b.dataset.i; toRival({pick:R.pick}); draw(false); panel.querySelector("[aria-pressed=true]").focus({preventScroll:true}); },
    start:b => { b.disabled = true; b.textContent = "Starting…"; tell({t:"start",data:{place:R.pick}}); setTimeout(() => { if (b.isConnected) { b.disabled = false; b.textContent = "Start the race"; } },4000); }
  };
  panel.addEventListener("click",e => { const b = e.target.closest("[data-do]"); if (b) act[b.dataset.do](b); if (e.target.id === "raceLink") e.target.select(); });
  panel.addEventListener("submit",e => { e.preventDefault(); const code = document.getElementById("raceCode").value.trim().toUpperCase(); if (/^[A-Z]{4}$/.test(code)) join({how:"code",code}); else document.getElementById("raceCode").focus(); });
  addEventListener("keydown",e => { if (panel.hidden) return; e.stopImmediatePropagation(); if (e.code === "Escape") act.close(); },true);   // the game must not hear keys typed here

  // ----- for the game -----
  return Object.assign(R,{
    say, toRival, tag, paint, toLobby,
    active:() => ["loading","count","run","done","won"].includes(R.phase), riding:() => R.phase === "run", still:() => ["loading","count","won"].includes(R.phase),
    open() { R.phase = R.both ? "lobby" : ws && R.code ? "waiting" : "off"; phase(R.phase); },
    clock:() => (now()-R.startAt)/1000,
    // call once a frame while the race is about to start
    tick() { if (R.phase !== "count") return; const left = Math.ceil((R.startAt-now())/1000); if (left === ticks) return; ticks = left; if (left > 0) { big(String(left)); game.sound(0); } else { R.phase = "run"; if (R.rival) R.rival.heard = now(); big("GO!"); game.sound(1); setTimeout(() => count.hidden = true,900); game.begin(); } },
    end(mine) { R.mine = mine; toRival({end:mine}); }, done() { R.phase = "done"; tag.hidden = true; },
    rivalBusy:() => !!((R.both || missing || away) && R.rival && !(R.rival.end && R.rival.end.sure !== 0) && !R.rival.quit), rivalAway:() => R.rival && now()-R.rival.heard > 2500,
    again() { if (!R.both) return R.open(); if (!R.rivalBusy()) tell({t:"start",data:{place:R.pick}}); },
    leave() { if (R.phase === "run") toRival({quit:1}); if (away) hangUp(); missing = came = 0; const on = R.both; R.phase = on ? "lobby" : ws ? "waiting" : "off"; phase(R.phase); if (!on && !ws) say("Race ended",2); },
    // the label over the rival's head. When they are out of sight it waits at the edge of the screen
    point(at, camera, text) {
      camera.updateMatrixWorld(); const v = at.clone().applyMatrix4(camera.matrixWorldInverse), behind = v.z > 0, w = innerWidth, h = innerHeight; v.applyMatrix4(camera.projectionMatrix);
      let x = (behind ? -v.x : v.x)*.5+.5, y = behind ? 1 : .5-v.y*.5; const out = behind || x < .03 || x > .97 || y < .1 || y > .8; const edge = Math.min(.45,80/w); x = Math.max(edge,Math.min(1-edge,x)); y = Math.max(x*w < 240 ? Math.min(.6,240/h) : .14,Math.min(.74,y));
      tag.hidden = false; const s = "Rival "+text+(out ? behind ? " behind you" : x > .5 ? " →" : " ←" : ""); if (tag.textContent !== s) tag.textContent = s; tag.style.transform = `translate(${(x*w).toFixed(1)}px,${(y*h).toFixed(1)}px) translate(-50%,-100%)`;
    },
    // someone opened a link from a friend
    invited() { const c = new URLSearchParams(location.search).get("race"); if (!c) return false; history.replaceState(null,"",location.pathname); if (/^[a-z]{4}$/i.test(c)) join({how:"code",code:c.toUpperCase()}); else fail("That link isn't complete. Ask your friend to send it again."); return true; }
  });
};
