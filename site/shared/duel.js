// Playing Rooftop Rivals and Rim Rivals against someone on another computer. Only on the website: build.py adds this file to both games.
// It uses the same program on the server as the races (server/race.py). If that is off, only the online screen says so.
//
// How it works: player 1's computer (seat 0) plays the real match. Player 2's computer sends its keys there, and gets back where everybody is,
// 30 times a second. So that player 2 doesn't feel the trip there and back, their computer plays on from the last news with their own newest keys
// (guess), and slides softly to the right place when the news differs. Nothing that counts, like goals, is ever decided by a guess.
// The games call this through NET (01-base.js). TO ADD A FIELD that a player or the ball needs on both screens: add it to GAME below.
(() => {
  "use strict";
  const GRACE = 10000, QUIET = 1300, STAY = 6000, AHEAD = .4, EVERY = 30, now = () => performance.now(), good = Number.isFinite, el = id => document.getElementById(id);
  const football = KEY.startsWith("rooftop");
  // numbers of each player that are sent only when they differ from the usual value. "act" is a word from ACTS
  const GAME = football ? {
    id:"football", states:["ready","play","goal","end"], places:"map",
    player:{full:0,slide:0,down:0,cool:0,charge:-1,pw:-1,kick:0,dive:0,diveS:0,diveV:0,joy:0,press:0,fast:0,tiredOut:0},
    ball:["shot","id","flash","glide","big","pw"], things:["bend","aim"], match:["in","scored"], who:"hero"
  } : {
    id:"basketball", states:["ready","play","scored","end"], places:"court",
    player:{y:0,vy:0,act:0,at:0,charge:-1,rel:0,cool:0,safe:0,joy:0,fx:0,fz:0,y0:0,gx:0,gz:0,len:0,isOop:0,fancy:0,dr:0,hot:0,oop:0,fast:0,tiredOut:0},
    ball:["id","hot","dead","toT","tip","rebound","lob"], things:["sh","spin"], match:["scored","sc","poss"], who:"get"
  };
  const ACTS = ["","shoot","jump","dunk","lay","swipe","stun","fall","fake","hang"], EXTRA = Object.entries(GAME.player), BASE = ["x","z","vx","vz","face","sta"], SIX = ["x","y","z","vx","vy","vz"];
  // both computers must have the same version of the game
  const VERSION = (() => { let h = 7; for (const c of "2"+JSON.stringify([TUNE,LEVEL.normal,GAME,POOL,MAPS.map(m => m.id),TEAMS.length])) h = (h*31+c.charCodeAt(0))|0; return h; })();

  // phase: off, joining, waiting, lobby, draft, match, won (someone left, and this shows who won), error
  let phase = "off", ws = null, both = false, code = "", open = false, problem = "", wanted = null, late = 0, verdict = null, rivalId = "", rivalGone = false, want = ["",""], noteT = 0, home = 0;
  let heard = 0, away = 0, missing = 0, came = 0, again = 0, last = now();      // when I last heard my rival, and since when: I lost the connection, my rival did, someone took the empty seat
  const ME = Math.random().toString(36).slice(2,12);
  const host = () => NET.seat === 0, live = () => phase === "match" && M.state !== "end";

  // ---------- what you see ----------
  const css = document.createElement("style"); css.textContent = `
    #net .card{width:min(480px,100%)}#net p{line-height:1.4}#net form{display:flex;gap:8px;align-items:end}#net label{flex:1;font-weight:700;font-size:15px}
    #net input{display:block;width:100%;height:48px;margin-top:5px;padding:0 12px;border:2px solid #ffffff66;border-radius:10px;background:#160729;color:#fff;font:700 17px/1 var(--txt);user-select:text;-webkit-user-select:text}
    #netCode{letter-spacing:.22em;text-transform:uppercase}#net .code{font:400 44px/1 var(--big);letter-spacing:.1em}
    #net .wait{display:flex;align-items:center;gap:12px;font-weight:700}#net .wait::before{content:"";flex:none;width:18px;height:18px;border-radius:50%;border:4px solid #ffffff40;border-top-color:var(--sun);animation:netTurn 1s linear infinite}@keyframes netTurn{to{transform:rotate(1turn)}}
    #netNote{position:fixed;z-index:9;left:50%;top:max(84px,13vh);transform:translateX(-50%);width:max-content;max-width:calc(100vw - 32px);padding:10px 20px;border-radius:99px;background:#fff;color:#2a0f3d;font-weight:700;text-align:center;pointer-events:none}
    #netBar{background:var(--pane);border-radius:14px;padding:10px 14px;line-height:1.35}#netBar b{display:block;font-size:19px;color:var(--sun)}
    #chat{position:fixed;z-index:8;right:12px;bottom:12px;display:flex;flex-direction:column-reverse;align-items:flex-end;gap:8px;width:min(330px,calc(100vw - 24px));pointer-events:none}#chat.play{right:auto;bottom:auto;left:12px;top:12px;flex-direction:column;align-items:flex-start}#chat>*{pointer-events:auto}
    #chatB{background:#fff;color:#2a0f3d;box-shadow:0 3px 14px #0006}#chatB:hover{background:#efe6ff}#chatB b{background:var(--hot);color:#fff;border-radius:99px;padding:1px 8px;margin-left:7px}
    #chatBox{width:100%;background:var(--pane);border-radius:14px;padding:10px;display:grid;gap:8px;box-shadow:0 8px 30px #0008}#chatLog{height:min(150px,22vh);overflow-y:auto;display:flex;flex-direction:column;gap:4px;user-select:text;-webkit-user-select:text}#chatLog p,#chatNew p{overflow-wrap:anywhere;line-height:1.3}#chat p b{color:var(--p1)}#chat p.r b{color:var(--p2)}#chatLog .none{opacity:.75}
    #chatBox form{display:flex;gap:6px}#chatBox input{flex:1;height:44px;padding:0 12px;border:2px solid #ffffff66;border-radius:10px;background:#160729;color:#fff;font:500 16px/1 var(--txt);user-select:text;-webkit-user-select:text}#chatQ{display:flex;flex-wrap:wrap;gap:5px}#chatQ button{min-height:36px;padding:5px 10px;font-size:15px}#chatQ kbd{min-width:0;height:auto;padding:2px 5px;font-size:12px;margin:0 6px 0 0;box-shadow:none}#chatMute{min-height:36px;font-size:14px;background:none;text-decoration:underline;justify-self:start;padding:4px}
    #chatNew{display:grid;gap:4px;max-width:100%;pointer-events:none}#chat:not(.play) #chatNew{justify-items:end}#chatNew p{background:#160729e6;border-radius:10px;padding:6px 11px;width:max-content;max-width:100%}.chatOn #menu{padding-bottom:70px}
    /* during the match it stays small, so that you still see the game. the number keys are for strangers, who have no box to type in */
    #chatBox:not(.quick) kbd,.play #chatBox:not(.quick) #chatQ{display:none}.play #chatBox{padding:8px;background:#160729d9}.play #chatLog{height:58px}.play #chatMute{min-height:24px;padding:0 4px}
    @media(pointer:coarse){#chatQ kbd,#chatB i{display:none}}#chatB i{font-style:normal;font-weight:500;opacity:.75}
    @media(max-width:640px){#chat.play{top:64px}}
    @media(max-width:420px){#mode button{font-size:16px!important}}
    @media(prefers-reduced-motion:reduce){#net .wait::before{animation-duration:4s}}`; document.head.append(css);
  const add = (tag, id, to, more = {}) => { const e = Object.assign(document.createElement(tag),{id, hidden:true, ...more}); to.append(e); return e; };
  const panel = add("div","net",document.body,{className:"sheet"}), note = add("div","netNote",document.body); note.setAttribute("role","status");
  const online = add("button","netOpen",$("mode"),{hidden:false, textContent:"Online"}), bar = add("div","netBar",$("teams").parentNode); $("teams").before(bar);
  bar.innerHTML = "<b>Your rival is here</b>Both of you can change the match and start it."; const leave = add("button","netLeave",$("how").parentNode,{textContent:"Leave online play"});
  const link = () => location.origin+location.pathname+"?play="+code;
  const say2 = (text, secs = 3.5) => { note.textContent = text; note.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => note.hidden = true,secs*1000); };
  function draw() {
    const html = {
      off:`<h2>Play online</h2><p>Play 1 against 1 with someone on another computer.</p><button class="go" data-do="new">Invite a friend</button><button data-do="any">Play anyone who's online</button>
        <form><label>Got a code from a friend?<input id="netCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="BCDF"></label><button>Join</button></form><button data-do="close">Back to menu</button>`,
      joining:`<h2>Play online</h2><p class="wait">Connecting…</p><button data-do="close">Cancel</button>`,
      waiting:open ? `<h2>Looking for a rival</h2><p class="wait">Waiting for someone to join…</p><p>This only works while someone else is looking too. Sending a friend a link is usually quicker.</p><button class="go" data-do="new">Invite a friend</button><button data-do="close">Cancel</button>`
        : `<h2>Invite your friend</h2><p>Send them this link. You both see the match setup when they join.</p><label>Link<input id="netLink" readonly value="${link()}"></label><button class="go" data-do="copy">Copy link</button><p>Or they choose Online and type this code:</p><p class="code">${code}</p><p class="wait">Waiting for them to join…</p><button data-do="close">Cancel</button>`,
      won:verdict ? `<h2>${verdict[0]}</h2><p>${verdict[1]}</p><button class="go" data-do="lobby">Continue</button>` : "",
      error:`<h2>Play online</h2><p>${problem}</p><button class="go" data-do="retry">Try again</button><button data-do="close">Back to menu</button>` }[phase] || "";
    panel.hidden = !html; if (html) { panel.innerHTML = `<div class="card">${html}</div>`; const b = panel.querySelector(".go,button"); if (b) b.focus({preventScroll:true}); }
    bar.hidden = leave.hidden = phase !== "lobby";
  }
  const to = p => { phase = p; clearTimeout(late); draw(); chatShow(); };
  // NET.on = the menu, the teams and the match belong to both of you
  function mine(on) { NET.on = on; if (on) return; MAP = MAPS.find(m => m.id === save.map) || MAPS[0]; size(); }
  function lobby() { clearTimeout(home); want = ["",""]; rivalGone = false; note.hidden = true; $("play").disabled = false; if (!both) return alone2(); phase = "lobby"; NET.on = true; toMenu(); draw(); chatShow(); $("play").focus({preventScroll:true}); }
  function alone2() { if (NET.on || !M.demo) { mine(false); toMenu(); } to(ws && code ? "waiting" : "off"); }

  // ---------- the connection ----------
  const tellServer = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const toRival = m => { if (both && ws && ws.readyState === 1) ws.send("~"+JSON.stringify(m)); };
  function cut() { const w = ws; ws = null; if (w) { w.onclose = w.onmessage = w.onopen = null; w.close(); } }
  function hangUp() { cut(); both = false; code = ""; away = missing = came = 0; clearTimeout(again); clearTimeout(home); }
  function fail(text) { hangUp(); if (NET.on || !M.demo) { mine(false); toMenu(); } problem = text; to("error"); }
  function dial(ask) {
    let w; try { w = ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://")+location.host+"/race"); } catch { return false; }
    w.onopen = () => tellServer({t:"join",game:GAME.id,...ask}); w.onclose = dropped; w.onmessage = e => { if (typeof e.data === "string") try { hear(e.data); } catch (err) { console.error(err); } }; return true;
  }
  function join(ask) {
    wanted = ask; to("joining"); if (ws && ws.readyState === 1) return tellServer({t:"join",game:GAME.id,...ask});
    hangUp(); if (!dial(ask)) return fail("Online play isn't available right now. You can still play on this computer.");
    late = setTimeout(() => fail("The game server didn't answer. Check your internet connection and try again."),10000);
  }
  function dropped() {
    ws = null; if (away) { again = setTimeout(comeBack,1200); return; } both = false;
    if (live()) { away = now(); missing = 0; comeBack(); return; }
    if (phase === "match") { rivalGone = true; say2("The connection was lost."); return; }
    if (phase !== "won") fail(phase === "joining" ? "Online play isn't available right now. Try again in a minute." : "The connection was lost.");
  }
  function comeBack() { clearTimeout(again); if (away && !dial({how:"code",code})) again = setTimeout(comeBack,1200); }

  // ---------- when someone leaves during a match: the other one wins, and goes back to the match setup ----------
  function ended(title, why) { away = missing = came = 0; clearTimeout(again); note.hidden = true; if (sheet === "info") closeInfo(); verdict = [title,why]; to("won"); clearTimeout(home); home = setTimeout(lobby,STAY); }
  function win() { toRival({out:1}); snd.roar(.8); ended("You win!","Your rival left the match."); }
  setInterval(() => {
    const t = now(), slept = t-last > 3000; last = t; if (!live()) return;
    if (slept) { heard = t; if (missing) missing = t; if (away) away = t; return; }                        // this page was asleep itself, so it can't tell who was away
    if (away) { if (t-away > GRACE) { hangUp(); ended("Connection lost","You couldn't get back into the match. Check your internet connection."); } else say2("Connection lost. Trying to get you back in…",1.5); return; }
    if (document.hidden) return; const quiet = t-(missing || heard);
    if (quiet > GRACE || missing && came && t-came > 2500) win(); else if (quiet > QUIET) say2("Your rival's connection is gone. You win in "+Math.max(1,Math.ceil((GRACE-quiet)/1000))+" if they don't come back",1);
  },500);
  addEventListener("pagehide",() => { if (live()) toRival({quit:1}); cut(); });

  function hear(text) {
    if (text[0] === "~") { const m = JSON.parse(text.slice(1)); if (m && typeof m === "object") fromRival(m); return; }
    const m = JSON.parse(text);
    if (m.t === "room") {
      const fresh = m.both && !both; code = m.code; open = m.public; both = m.both;
      if (away) { NET.seat = m.seat; away = 0; heard = now(); if (both) toRival({back:ME}); else missing = now(); return; }
      if (phase === "match" || phase === "won") { if (fresh && missing) came = now(); return; }            // is it them again? they say so with "back"
      NET.seat = m.seat; if (!both) return alone2(); if (!fresh) return;
      const s = NET.set = JSON.parse(JSON.stringify({teams:save.teams,mins:save.mins,map:save.map,size:save.size})); if (s.teams[0] === s.teams[1]) s.teams = [0,1];
      chatClear(); toRival({hi:VERSION,id:ME}); if (host()) toRival({set:s}); lobby(); snd.pop(); return;
    }
    if (m.t === "left") { both = false; if (live()) { missing = now(); came = 0; return; } if (phase === "match") { rivalGone = true; return say2("Your rival left"); } if (phase === "won") return; alone2(); return say2("Your rival left"); }
    if (away && m.t === "full") { cut(); again = setTimeout(comeBack,1200); return; }                         // the server still holds my old connection
    if (away && m.t === "none") { hangUp(); return ended("Match over","The game server was restarted, so this match doesn't count."); }
    if (m.t === "none") fail("That match doesn't exist any more. Ask your friend for a new link."); if (m.t === "full") fail("That match already has two players."); if (m.t === "bye") fail("You were waiting for a long time, so the connection was closed.");
  }

  // ---------- the match setup, building teams, and starting ----------
  const pickSet = s => { const c = NET.set, n = TEAMS.length; if (!s || !c) return;
    if (Array.isArray(s.teams) && s.teams.length === 2 && s.teams.every(t => Number.isInteger(t) && t >= 0 && t < n) && s.teams[0] !== s.teams[1]) c.teams = s.teams.slice();
    const has = (id,v) => el(id) && [...el(id).children].some(b => b.dataset.v === String(v)); if (has("mins",s.mins)) c.mins = s.mins; if (has("size",s.size)) c.size = s.size; if (MAPS.some(m => m.id === s.map)) c.map = s.map; };
  function showSet(s) { const old = NET.set.size; pickSet(s); MAP = MAPS.find(m => m.id === NET.set.map); size(); if (phase !== "lobby") return; if (old !== NET.set.size) demo(); else buildTeams(); drawMenu(); }
  const nums = squads => squads.map(s => s.map(c => POOL.indexOf(c))), squadsNow = () => typeof squadOf === "function" ? [squadOf(D,0),squadOf(D,1)] : D.teams;
  NET.did = (what, i, cards) => { if (what === "set") toRival({set:NET.set}); else toRival({d:[what,i,cards]}); };
  // someone pressed a button that starts something. player 1's computer starts it for both
  NET.want = what => {
    if (!both || rivalGone) return lobby();
    if (phase === "match") { want[NET.seat] = what; toRival({want:what}); for (const [id,w] of [["again","again"],["redraft","draft"]]) el(id).textContent = w === what ? "Waiting for your rival…" : LABEL[id]; return host() && agree(); }      // after a match both have to want the same
    if (host()) begin(what); else toRival({want:what});
  };
  const LABEL = {again:el("again").textContent, redraft:el("redraft").textContent};
  const agree = () => { if (want[0] && want[0] === want[1]) begin(want[0]); };
  function begin(what) {
    if (live() || phase === "won") return; const m = {go:what, set:NET.set, first:Math.random() < .5 ? 0 : 1}; if (what === "match" && (phase !== "draft" || turnOf(D) >= 0)) return;
    if (what !== "draft") m.squads = nums(what === "again" ? M.squads : squadsNow()); toRival(m); go(m);
  }
  function go(m) {
    showSet(m.set); want = ["",""]; rivalGone = false; note.hidden = true; for (const id in LABEL) el(id).textContent = LABEL[id];
    if (m.go === "draft") { to("draft"); openDraft(); D.first = m.first; if ("t" in D) D.t = m.first; return showDraft(true); }
    const squads = m.squads.map(s => s.map(i => POOL[i])); to("match"); fresh(); mute = !host(); start(squads); mute = false; heard = now();
  }
  function theirs([what, i, cards]) {                // what my rival chose while building their team
    if (phase !== "draft" || turnOf(D) !== 1-NET.seat || !Number.isInteger(i)) return;
    if (what === "pick" && POOL[i] && pick(D,POOL[i])) { snd.pop(); if (turnOf(D) < 0) snd.roar(.5); else if (whyNot(D,POOL[spot])) { const n = POOL.findIndex(q => !whyNot(D,q)); if (n >= 0) spot = n; } }
    if (what === "form" && FORMS[i] && chooseForm(D,FORMS[i])) { snd.pop(); spot = 0; }
    if (what === "open" && D.step === "pack" && D.packs[D.t][i] && Array.isArray(cards) && cards.length && cards.every(c => POOL[c])) { D.cards = cards.map(c => POOL[c]); D.pack = i; D.step = "open"; spot = 0; snd.rip(false); }
    if (what === "take" && takeCard(D,i)) { spot = 0; snd.pop(); if (D.step === "done") snd.roar(.5); showDraft(); D.last = null; } else showDraft();
    if (turnOf(D) < 0) el("dGo").focus({preventScroll:true});
  }
  NET.quit = () => { if (sheet === "info") closeInfo(); toRival({quit:1}); if (!both) hangUp(); lobby(); };

  function fromRival(m) {
    if (m.back) { if (live() && m.back === rivalId) { missing = came = 0; heard = now(); say2("Your rival is back",2); if (host()) lastSent = 0; } else toRival({out:1}); return; }
    if (m.hi !== undefined) { rivalId = String(m.id); if (m.hi !== VERSION) { fail("One of you has an older version of the game. Refresh the page on both computers, then try again."); } return; }
    if (missing) return;                             // a stranger in the empty seat
    heard = now();
    if (m.i) return host() && phase === "match" ? theirKeys(m.i) : undefined;
    if (m.s || m.e) { if (!host() && phase === "match") { if (m.e) events.push(...m.e); if (m.s) news = m; } return; }
    if (m.out && live()) return ended("Your rival won","You were away from the match for too long.");
    if (m.stats) { if (!host()) theStats = m; return; }
    if (m.go) return !host() && !live() ? go(m) : undefined;
    if (m.c !== undefined || m.q !== undefined) return chatHeard(m);
    if (m.set) return phase === "lobby" ? showSet(m.set) : undefined;
    if (m.d) return theirs(m.d);
    if (m.want) { if (phase === "match") { if (live()) return; want[1-NET.seat] = m.want; if (want[NET.seat] !== m.want) say2(m.want === "again" ? "Your rival wants a rematch" : "Your rival wants a new draft",8); return host() && agree(); } return host() ? begin(m.want === "again" ? "draft" : m.want) : undefined; }
    if (m.quit) { if (live()) return win(); if (phase === "match") { rivalGone = true; return say2("Your rival went back to the match setup"); } if (phase === "draft") { lobby(); say2("Your rival went back to the match setup"); } }
  }

  // ---------- the chat between the two of you. nothing is kept anywhere: it goes straight to the other screen ----------
  // friends who joined with a link or code can type. strangers ("Play anyone who's online") only get the ready-made messages, and typed ones from them are never shown
  const QUICK = ["Good luck!","Nice one!","Wow!","So close!","Sorry!","Ha ha!","One moment","Good game!"], LONGEST = 120, TOAST = 6000;
  const chat = add("div","chat",document.body), chatB = add("button","chatB",chat,{hidden:false}), box = add("div","chatBox",chat), fresh2 = add("div","chatNew",chat,{hidden:false}); fresh2.setAttribute("aria-live","polite");
  let muted = false, unread = 0, lastSaid = 0, lastHeard = 0, typed = null;
  box.innerHTML = `<div id="chatLog" tabindex="0" aria-label="Messages"></div><div id="chatQ">${QUICK.map((q,i) => `<button type="button" data-q="${i}"><kbd>${i+1}</kbd>${q}</button>`).join("")}</div><form><input id="chatIn" maxlength="${LONGEST}" autocomplete="off" aria-label="Your message" placeholder="Write a message"><button>Send</button></form><button type="button" id="chatMute"></button>`;
  const log = el("chatLog"), field = el("chatIn");
  function chatShow() {
    const on = both && ["lobby","draft","match"].includes(phase); if (!on && !chat.hidden) chatOpen(false); chat.hidden = !on; document.body.classList.toggle("chatOn",on); chat.classList.toggle("play",phase === "match");
    box.querySelector("form").hidden = open; if (typed !== open) { typed = open; box.classList.toggle("quick",open); } chatLabel();
  }
  function chatLabel() { chatB.innerHTML = box.hidden ? `Chat${phase === "match" ? " <i>Enter</i>" : ""}${unread ? `<b>${unread}</b>` : ""}` : "Close chat"; chatB.setAttribute("aria-expanded",!box.hidden); el("chatMute").textContent = muted ? "Show your rival's messages again" : "Mute your rival"; }
  function chatOpen(on) { box.hidden = !on; if (on) { unread = 0; fresh2.textContent = ""; down.clear(); touch.shoot = touch.sprint = touch.passHeld = false; if (!open) field.focus({preventScroll:true}); log.scrollTop = 1e6; } else if (chat.contains(document.activeElement)) document.activeElement.blur(); chatLabel(); }
  function chatClear() { log.innerHTML = `<p class="none">${open ? "Say something to your rival. With people you don't know, there are only ready-made messages." : "Say something to your rival."}</p>`; fresh2.textContent = ""; unread = 0; muted = false; box.hidden = true; }
  const line = (who, text) => { const p = document.createElement("p"), b = document.createElement("b"); p.className = who === 1 ? "r" : ""; b.textContent = drafter(who)+": "; p.append(b,text); return p; };      // always as plain text
  function chatAdd(who, text) {
    const none = log.querySelector(".none"); if (none) none.remove(); log.append(line(who,text)); while (log.children.length > 60) log.firstChild.remove(); log.scrollTop = 1e6;
    if (!box.hidden) return; if (who !== NET.seat) unread++; const p = line(who,text); fresh2.append(p); while (fresh2.children.length > 3) fresh2.firstChild.remove(); setTimeout(() => p.remove(),TOAST); chatLabel();
  }
  function chatSay(m) { if (!both || now()-lastSaid < 500) return false; lastSaid = now(); toRival(m); chatAdd(NET.seat,m.c ?? QUICK[m.q]); if (phase === "match" && !sheet) chatOpen(false); return true; }
  function chatHeard(m) {
    if (muted || now()-lastHeard < 250) return; const text = Number.isInteger(m.q) ? QUICK[m.q] : !open && typeof m.c === "string" ? m.c.replace(/\s+/g," ").trim().slice(0,LONGEST) : ""; if (!text) return; lastHeard = now(); chatAdd(1-NET.seat,text); snd.tick();
  }
  chatB.onclick = () => { wake(); chatOpen(box.hidden); if (open || box.hidden) chatB.blur(); }; el("chatMute").onclick = () => { muted = !muted; chatLabel(); };
  box.addEventListener("click",e => { const b = e.target.closest("[data-q]"); if (b) { chatSay({q:+b.dataset.q}); if (chat.contains(document.activeElement)) document.activeElement.blur(); } });
  box.addEventListener("submit",e => { e.preventDefault(); const c = field.value.replace(/\s+/g," ").trim(); if (!c) return chatOpen(false); if (chatSay({c})) field.value = ""; });
  addEventListener("keydown",e => {                // keys typed in the chat never reach the game
    if (chat.hidden || !panel.hidden) return; const inside = e.target instanceof Node && chat.contains(e.target);
    if (e.code === "Escape" && !box.hidden) { e.stopImmediatePropagation(); return chatOpen(false); }
    if (inside) return e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; const n = /^Digit[1-8]$/.test(e.code) ? +e.code[5]-1 : -1; if (!box.hidden && open && n >= 0) { e.stopImmediatePropagation(); return chatSay({q:n}); }
    if (/^(Numpad)?Enter$/.test(e.code) && phase === "match" && !sheet) { e.preventDefault(); e.stopImmediatePropagation(); chatOpen(box.hidden); }
  },true);

  // ---------- packing the match into a few numbers ----------
  const r2 = v => Math.round(v*100) || 0, r3 = v => Math.round(v*1000) || 0, idx = p => M.ps.indexOf(p), at2 = i => M.ps[i] || null;
  function pack(v) {                                 // events and small things: players become {p:number}
    if (typeof v === "number") return Math.round(v*1000)/1000; if (!v || typeof v !== "object") return v; const i = idx(v); if (i >= 0) return {p:i}; const h = M.humans.indexOf(v); if (h >= 0) return {h}; if (v instanceof Set) return 0;
    const o = {}; for (const k in v) o[k] = pack(v[k]); return o;
  }
  function unpack(v) { if (!v || typeof v !== "object") return v; if (v.p !== undefined) return M.ps[v.p]; if (v.h !== undefined) return M.humans[v.h]; const o = {}; for (const k in v) o[k] = unpack(v[k]); return o; }
  function packPlayer(p) { const a = BASE.map(k => r2(p[k])), more = []; let mask = 0; EXTRA.forEach(([k,d],i) => { const v = k === "act" ? ACTS.indexOf(p.act) : r3(+p[k] || 0); if (v !== (k === "act" ? 0 : d*1000)) { mask |= 1 << i; more.push(v); } }); a.push(mask,...more); return a; }
  function setPlayer(p, a) { BASE.forEach((k,i) => p[k] = a[i]/100); let n = 7; EXTRA.forEach(([k,d],i) => { const v = a[6] & 1 << i ? a[n++] : null; p[k] = k === "act" ? ACTS[v || 0] : v === null ? d : v/1000; }); if (football) p.lk = null; }
  function packAll() {
    const h = M.humans, k = h[1].p, pad = mePad, m = {s:[ack,GAME.states.indexOf(M.state),M.score[0],M.score[1],r3(M.clock),r3(M.wait),+M.golden,r3(M.slow),idx(M[GAME.who]),idx(h[0].p),r3(h[0].cd),h[0].lock ? 1 : 0,idx(k),r3(h[1].cd),h[1].lock ? 1 : 0,...GAME.match.map(q => r3(M[q] || 0))],
      p:M.ps.map(packPlayer), b:[...SIX.map(q => r2(ball[q])),idx(ball.own),idx(ball.last),idx(ball.to),...GAME.ball.map(q => r3(+ball[q] || 0))], t:GAME.things.map(q => ball[q] ? pack(ball[q]) : 0), r:pad ? [r2(pad.x),r2(pad.z),+!!pad.sprint,+!!pad.held,+!!pad.passHeld] : [0,0,0,0,0]};
    if (football && k.lk) m.l = pack(k.lk); return m;
  }
  function setAll(m) {
    const s = m.s, h = M.humans; M.state = GAME.states[s[1]]; M.score[0] = s[2]; M.score[1] = s[3]; M.clock = s[4]/1000; M.wait = s[5]/1000; M.golden = !!s[6]; M.slow = s[7]/1000; M[GAME.who] = at2(s[8]);
    [0,1].forEach(k => { const [p,cd,lock] = s.slice(9+k*3); h[k].p = M.ps[p]; h[k].cd = cd/1000; h[k].lock = lock ? {x:0,z:0} : null; }); GAME.match.forEach((q,i) => M[q] = s[15+i]/1000);
    m.p.forEach((a,i) => setPlayer(M.ps[i],a)); tag(); SIX.forEach((q,i) => ball[q] = m.b[i]/100); ball.own = at2(m.b[6]); ball.last = at2(m.b[7]); ball.to = at2(m.b[8]); GAME.ball.forEach((q,i) => ball[q] = m.b[9+i]/1000);
    GAME.things.forEach((q,i) => ball[q] = m.t[i] ? unpack(m.t[i]) : null); if (football) { ball.kiss = null; if (m.l) h[1].p.lk = unpack(m.l); } else { ball.tried = new Set(M.ps); ball.keep = null; }
    rivalPad = {x:m.r[0]/100,z:m.r[1]/100,sprint:!!m.r[2],held:!!m.r[3],passHeld:!!m.r[4],pass:false,down:false};
  }

  // ---------- one frame of the match ----------
  const none = () => ({x:0,z:0,sprint:false,pass:false,passHeld:false,down:false,held:false});
  let mute = false, guess = false, mePad = null, rivalPad = none(), ack = 0, got = 0, claim = -1, out = [], lastSent = 0, sentEnd = false, theStats = null;      // player 1's computer
  let news = null, events = [], pend = [], unsent = [], n = 0, stuck = false, wasHeld = false, wasKey = "", budget = 0, off = null;                                          // player 2's computer
  function fresh() { mePad = null; rivalPad = none(); ack = got = 0; claim = -1; out = []; lastSent = 0; sentEnd = false; theStats = null; news = null; events = []; pend = []; unsent = []; n = 0; stuck = false; wasHeld = false; wasKey = ""; off = null; }
  NET.tell = (what, a) => { if (guess || mute) return true; if (NET.on && phase === "match" && host() && !M.demo && what !== "switch") out.push([what,...a.map(pack)]); return false; };
  function steps(gt, pads, between) {                // the same small ticks as in the game's own frame()
    const k = Math.max(1,Math.ceil(gt*120)); for (const p of pads) if (p.down && !p.held) p.tap = true; for (const p of pads) if (p.tap) p.held = true;
    for (let i = 0; i < k; i++) { if (between) between(); step(gt/k,pads); for (const p of pads) { p.pass = p.down = false; if (p.tap) p.held = p.tap = false; } if (guess && halt()) return; }
  }
  NET.run = dt => {
    if (phase !== "match" && phase !== "won") return; const stop = phase === "won" || away || missing || now()-heard > QUIET;
    const pad = stop || !panel.hidden ? none() : readPads()[0]; if (stop) hits.clear(); if (host()) runHost(dt,pad,stop); else runGuest(dt,pad,stop);
  };

  // player 1: the real match, with the keys that arrived from player 2
  function theirKeys(list) {
    for (const [k,,x,z,f,c] of list) { if (!(k > got)) continue; got = k; const p = rivalPad; p.x = clamp(x/100 || 0,-1,1); p.z = clamp(z/100 || 0,-1,1); p.sprint = !!(f&1); if (f&2) p.pass = true; p.passHeld = !!(f&4); if (f&8) p.down = true; p.held = !!(f&16); if (c >= 0) claim = c/1000; else if (f&8) claim = -1; }
  }
  function runHost(dt, pad, stop) {
    if (!stop) {
      ack = got; mePad = pad;
      // how far their bar was when they let go counts as they saw it, not as it looked here after the trip
      steps(dt*M.slow,[pad,rivalPad],() => { if (claim < 0 || rivalPad.held) return; const p = M.humans[1].p; if (p.charge >= 0 && ball.own === p && Math.abs(p.charge-claim) < .5 && (football || p.act === "shoot")) { if (football) p.charge = Math.min(p.charge < 1 ? .999 : 1,claim) === claim ? claim : claim >= 1 ? 1 : claim; else p.at = claim*TUNE.meter; } claim = -1; });
      if (M.state === "end" && !sentEnd) { sentEnd = true; toRival({stats:M.stats, each:football ? 0 : M.ps.map(p => [p.pts,p.reb,p.stl,p.blk])}); }
    }
    const t = now(); if (t-lastSent < EVERY-4 || !ws || ws.bufferedAmount > 6000) return; lastSent = t;
    const m = packAll(); if (out.length) m.e = out.splice(0,12); if (JSON.stringify(m).length > 1980) { toRival({e:m.e}); delete m.e; } toRival(m);
  }

  // player 2: play on from the last news
  const bot0 = bot, keeper0 = football ? keeper : null;
  bot = (p, dt) => guess ? coast(p,dt) : bot0(p,dt);                // in a guess the computer's players just keep going the way they were going
  if (football) keeper = (p, dt) => guess && !(p.dive > 0) ? undefined : keeper0(p,dt);
  function coast(p, dt) { if (football) { if (ball.to === p && !ball.own) { const m = meet(p); goTo(p,m.x,m.z,true,dt,.1); } } else acting(p,{x:0,z:0,held:true},dt); }
  let s0 = "", score0 = [0,0], clock0 = 0;
  const halt = () => { if (M.state === s0) return false; if (s0 === "ready" && M.state === "play" || s0 === "scored" && M.state === "play") { s0 = M.state; return false; } M.state = s0; M.score[0] = score0[0]; M.score[1] = score0[1]; M.clock = Math.max(M.clock,.01); stuck = true; return true; };
  function ahead(list) {                             // list = my keys that player 1's computer hasn't used yet
    if (stuck) return; const real = Math.random; guess = true; Math.random = () => .5; s0 = M.state; score0 = [...M.score];
    try { for (const q of list) { steps(q.dt*M.slow,[{...rivalPad},{...q.pad}]); if (stuck) break; } } finally { guess = false; Math.random = real; }
  }
  const spots = () => [...M.ps.map(p => [p.x,p.y || 0,p.z]),[ball.x,ball.y,ball.z]];
  function shift(k) { if (!off) return; M.ps.forEach((p,i) => { p.x += off[i][0]*k; p.z += off[i][2]*k; if (!football) p.y += off[i][1]*k; }); const b = off[M.ps.length]; ball.x += b[0]*k; ball.y += b[1]*k; ball.z += b[2]*k; }
  function runGuest(dt, pad, stop) {
    shift(-1); if (!off) off = spots().map(() => [0,0,0]);
    const me = M.humans[1].p, c = !pad.held && wasHeld && me.charge >= 0 ? r3(me.charge) : -1; wasHeld = pad.held;
    const q = {dt, pad:{...pad}}, flags = +!!pad.sprint | (pad.pass ? 2 : 0) | (pad.passHeld ? 4 : 0) | (pad.down ? 8 : 0) | (pad.held ? 16 : 0); q.n = ++n; pend.push(q); if (pend.length > 900) pend.shift(); unsent.push([q.n,Math.round(dt*1000),r2(pad.x),r2(pad.z),flags,c]); if (unsent.length > 50) unsent.splice(0,unsent.length-50);
    // send at once when a key changed, otherwise 30 times a second
    const t = now(), key = flags+","+Math.round(pad.x*4)+","+Math.round(pad.z*4); budget = Math.min(6,budget+dt*45);
    if (ws && ws.bufferedAmount < 6000 && budget >= 1 && (key !== wasKey || t-lastSent >= EVERY-4)) { wasKey = key; lastSent = t; budget--; toRival({i:unsent}); unsent = []; }
    const soon = list => { let s = 0; return list.filter(p => (s += p.dt) <= AHEAD); }, few = soon(pend); if (!stop && few[few.length-1] === q) ahead([q]);
    if (news) {
      const was = spots(), before = M.state; setAll(news); pend = pend.filter(p => p.n > news.s[0]); news = null; stuck = false; if (theStats) { M.stats = theStats.stats; if (theStats.each) theStats.each.forEach((a,i) => [M.ps[i].pts,M.ps[i].reb,M.ps[i].stl,M.ps[i].blk] = a); theStats = null; }
      const E = events; events = []; for (const [what,...a] of E) if (say[what]) say[what](...a.map(unpack));
      ahead(soon(pend)); const is = spots(), jump = M.state === "ready" && before !== "ready";
      off = off.map((o,i) => { const v = o.map((e,k) => e+was[i][k]-is[i][k]); return jump || hyp(...v) > 6 ? [0,0,0] : v; });
    }
    const k = Math.exp(-11*dt); for (const o of off) for (let i = 0; i < 3; i++) o[i] *= k; shift(1);
  }

  // your rival's shot timing is their business: no "Perfect!" or "Held too long!" for it on your screen
  const other = p => NET.on && p && p.h && p.h.k !== NET.seat, only = (what, f) => { const old = say[what]; if (old) say[what] = (p,...a) => other(p) ? f && f(old,p,...a) : old(p,...a); };
  only("full"); only("late",() => snd.touch()); only("shot",(old,p) => old(p,null));

  // ---------- buttons ----------
  const act2 = {
    new:() => join({how:"new"}), any:() => join({how:"any"}), retry:() => wanted ? join(wanted) : to("off"), lobby,
    close:() => { hangUp(); if (NET.on) { mine(false); toMenu(); } to("off"); panel.hidden = true; note.hidden = true; },
    copy:async b => { const box = el("netLink"); try { await navigator.clipboard.writeText(link()); } catch { box.select(); document.execCommand("copy"); } b.textContent = "Copied"; setTimeout(() => { if (b.isConnected) b.textContent = "Copy link"; },2000); }
  };
  panel.addEventListener("click",e => { const b = e.target.closest("[data-do]"); wake(); if (b) { snd.tick(); act2[b.dataset.do](b); } if (e.target.id === "netLink") e.target.select(); });
  panel.addEventListener("submit",e => { e.preventDefault(); const c = el("netCode").value.trim().toUpperCase(); if (/^[A-Z]{4}$/.test(c)) join({how:"code",code:c}); else el("netCode").focus(); });
  online.onclick = e => { e.stopPropagation(); wake(); snd.tick(); to("off"); }; leave.onclick = () => act2.close();
  addEventListener("keydown",e => { if (panel.hidden) return; e.stopImmediatePropagation(); if (e.code === "Escape") (phase === "won" ? act2.lobby : act2.close)(); },true);      // the game must not hear keys typed here
  window.DUEL = {get phase() { return phase; }, get off() { return off; }, get pend() { return pend.length; }, get size() { return JSON.stringify(packAll()).length; }, get ws() { return ws; }, get code() { return code; }};      // for tests
  panel.hidden = true;
  const invited = new URLSearchParams(location.search).get("play"); if (invited !== null) { history.replaceState(null,"",location.pathname); if (/^[a-z]{4}$/i.test(invited)) join({how:"code",code:invited.toUpperCase()}); else fail("That link isn't complete. Ask your friend to send it again."); }
})();
