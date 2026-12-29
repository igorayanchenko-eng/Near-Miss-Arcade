// Accounts: a username and a password, or play as a guest. One account works in both games and keeps scores, goals, unlocked gear and outfits.
// The program on the server (race.py) keeps the accounts. If it is off, nothing about accounts shows and the games work as before.
//
// The games know nothing about accounts: they read and write this browser's storage as always. This file
//  - copies what they saved to the account, and puts what the account has into the storage
//  - while someone is logged in, keeps the guest's own progress aside ("nma-guest:..."), and puts it back when they log out
// data-at="ski", "surf" or "home" says which page this is. It has to load before the game, so keys typed here don't reach it.
window.account = (() => {
  "use strict";
  const at = document.currentScript.dataset.at, inGame = at !== "home";
  const verb = {ski:"Ride", surf:"Surf", home:"Play"}[at];

  // ----- what belongs to a player. New things a game saves are included by themselves -----
  const PROGRESS = /^(downhill|downtheline)-/;
  const DEVICE = /^(downhill-(settings|dev)|downtheline-(vol-.+|fov|shaders|detail|sound|dev))$/;   // about this computer or phone, the same for everyone who uses it
  const HERE = /^downhill-ghost-/;                                 // belongs to the player, but too big to send
  const CHOICE = /-(rider|weather|place|look|pick)$/;              // the last choice counts. For everything else, the best counts
  const LOWEST = /^(downhill-gates|downtheline-medal-.+)$/;        // seconds, and 1 = gold
  const ME = "nma-account", KNOWN = "nma-known", GUEST = "nma-guest", ASIDE = "nma-guest:", LEFT = "nma-left:";

  let works = true; try { localStorage.setItem("nma-test","1"); localStorage.removeItem("nma-test"); } catch { works = false; }
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => localStorage.setItem(k,JSON.stringify(v));
  const me = () => { const m = works && read(ME); return m && typeof m.name === "string" ? m : null; };     // {name, token, rev}. No token: logged out by the server
  const who = () => { const m = me(); return m ? m.name+" "+m.token : ""; };
  const mine = () => Object.keys(localStorage).filter(k => PROGRESS.test(k) && !DEVICE.test(k));
  const live = () => { const d = {}; for (const k of mine()) if (!HERE.test(k)) { const v = read(k); if (v !== null) d[k] = v; } return d; };
  const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const text = v => JSON.stringify(v,(_,x) => plain(x) ? Object.fromEntries(Object.entries(x).sort((a,b) => a[0] < b[0] ? -1 : 1)) : x);   // the order of the keys doesn't matter
  const same = (a, b) => text(a) === text(b);

  // ----- putting two saves together. Nobody ever loses a score or a goal by this -----
  function days(a, b) {       // the daily challenge: a streak belongs to its last day, a best to its own day
    const n = (o, k) => +o[k]||0, last = n(a,"last") === n(b,"last") ? (n(a,"streak") >= n(b,"streak") ? a : b) : n(a,"last") > n(b,"last") ? a : b, best = n(a,"bestDay") === n(b,"bestDay") ? (n(a,"best") >= n(b,"best") ? a : b) : n(a,"bestDay") > n(b,"bestDay") ? a : b;
    return {...a,...b, last:n(last,"last"), streak:n(last,"streak"), total:Math.max(n(a,"total"),n(b,"total")), best:n(best,"best"), bestDay:n(best,"bestDay")};
  }
  function better(a, b, low) {
    if (a === undefined || a === null) return b; if (b === undefined || b === null) return a;
    if (typeof a === "number" && typeof b === "number") return low ? (a > 0 && b > 0 ? Math.min(a,b) : a || b) : Math.max(a,b);
    if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a,...b])];
    if (plain(a) && plain(b)) { const o = {...a}; for (const k of Object.keys(b)) o[k] = Object.hasOwn(a,k) ? better(a[k],b[k],low) : b[k]; return o; }
    return b;
  }
  // far: what the account has. near: what this browser has. known: what the account had when this browser last heard
  function together(far, near, known) {
    const d = {};
    for (const k of new Set([...Object.keys(far),...Object.keys(near)])) {
      if (CHOICE.test(k)) d[k] = !(k in far) || k in near && !same(near[k],known[k]) ? near[k] : far[k];
      else if (k === "downhill-days" && plain(far[k]) && plain(near[k])) d[k] = days(far[k],near[k]);
      else d[k] = better(far[k],near[k],LOWEST.test(k));
    }
    return d;
  }
  // true if this changed anything
  function put(d) { let changed = false; const now = live(); for (const k in d) if (PROGRESS.test(k) && !DEVICE.test(k) && !HERE.test(k) && !same(d[k],now[k])) { write(k,d[k]); changed = true; } return changed; }
  // Someone who logs out leaves a copy here, under their own name. It goes back into their account when they log in again, so nothing is ever only on its way out
  function leaveCopy(name) {
    const all = Object.fromEntries(mine().map(k => [k,localStorage.getItem(k)])), k = LEFT+name.toLowerCase();
    try { localStorage.setItem(k,JSON.stringify(all)); } catch { for (const g in all) if (HERE.test(g)) delete all[g]; localStorage.setItem(k,JSON.stringify(all)); }     // full: without the ghosts
  }
  function findCopy(name, d) {
    const k = LEFT+name.toLowerCase(), all = read(k), near = {}; if (!plain(all)) return d;
    for (const g in all) if (PROGRESS.test(g) && !DEVICE.test(g)) { if (HERE.test(g)) { if (localStorage.getItem(g) === null) try { localStorage.setItem(g,all[g]); } catch {} } else try { near[g] = JSON.parse(all[g]); } catch {} }
    return together(d,near,near);
  }
  const wipe = () => { for (const k of mine()) localStorage.removeItem(k); };
  const setAside = () => { for (const k of mine()) { const v = localStorage.getItem(k); localStorage.removeItem(k); try { localStorage.setItem(ASIDE+k,v); } catch (e) { localStorage.setItem(k,v); throw e; } } };
  const bringBack = () => { for (const k of Object.keys(localStorage)) if (k.startsWith(ASIDE)) { const v = localStorage.getItem(k); localStorage.removeItem(k); localStorage.setItem(k.slice(ASIDE.length),v); } };
  const played = () => Object.entries(live()).some(([k,v]) => !CHOICE.test(k) && (plain(v) ? Object.values(v).some(Boolean) : Array.isArray(v) ? v.length : v));

  // ----- questions to the server. The connection opens when there is something to ask, and closes soon after -----
  let ws = null, number = 0, idle = 0; const open = new Map();
  function line() {
    if (ws && ws.readyState < 2) return ws;
    const w = ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://")+location.host+"/race");
    w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } const answer = open.get(m.n); if (m.t !== "account" || !answer) return; open.delete(m.n); answer(m); };
    w.onclose = () => { if (ws === w) ws = null; for (const [n,q] of [...open]) if (q.w === w) { open.delete(n); q({no:"offline"}); } };
    return w;
  }
  const ask = (what, secs = 20) => new Promise(done => {
    let w; const n = ++number; clearTimeout(idle);
    const answer = m => { clearTimeout(late); if (!open.size) idle = setTimeout(() => { if (!open.size) ws?.close(); },6000); done(m); };
    const late = setTimeout(() => { open.delete(n); answer({no:"offline"}); },secs*1000);
    try { w = line(); } catch { return answer({no:"offline"}); }
    answer.w = w; open.set(n,answer); const say = () => w.send(JSON.stringify({t:"account",n,...what}));
    if (w.readyState === 1) say(); else w.addEventListener("open",say,{once:true});
  });

  // ----- keeping this browser and the account the same -----
  let busy = null, heard = false, behind = false, trouble = false, retryAt = 0;
  const sync = () => busy ||= work().catch(e => { console.error(e); return false; }).finally(() => { busy = null; draw(); });
  async function work() {               // true when the account has everything
    let m = me(); if (!m?.token) return false; const mineNow = who();
    for (let turn = 0; turn < 5; turn++) {
      const known = read(KNOWN)||{}, now = together(known,live(),known);
      if (heard && same(now,known)) return true;
      const r = await ask(heard ? {do:"save", token:m.token, rev:m.rev, data:now} : {do:"hello", token:m.token, rev:m.rev});
      if (who() !== mineNow) return false;                         // logged out or in meanwhile
      if (r.no === "out") { write(ME,{...m, token:null}); return false; }
      if (r.no) { trouble = true; retryAt = Date.now()+30000; return false; }
      trouble = false; m = {...m, rev:r.rev, name:r.name||m.name};
      if (r.data) { const all = together(r.data,live(),known); write(KNOWN,r.data); write(ME,m); if (put(all)) behind = true; }
      else { write(ME,m); if (heard) { write(KNOWN,now); if (put(together(now,live(),now))) behind = true; } }
      heard = true;
    }
    return false;
  }
  // the game reads the storage only when it opens. If another device added something, open it again, but only in the menu
  function refresh() {
    if (!behind || !inGame || document.hidden || box?.open || typeof mode === "undefined" || mode !== "menu") return;
    const menu = document.getElementById("menu"), race = document.getElementById("race"), goals = document.getElementById("goals"), set = document.getElementById("settings");
    if (!menu || menu.hidden || document.body.classList.contains("trip") || [race,goals,set].some(e => e && !e.hidden)) return;
    let last = 0; try { last = +sessionStorage.getItem("nma-again")||0; sessionStorage.setItem("nma-again",Date.now()); } catch { return; }
    behind = false; if (Date.now()-last > 20000) location.reload();
  }

  // ----- logging in and out -----
  async function enter(r, how) {        // how: "new", "add" (put this browser's progress in too) or "" (leave it to the guest)
    const old = me(), again = old && old.name.toLowerCase() === r.name.toLowerCase(), known = read(KNOWN)||{};
    let d = r.data||{};
    if (again) d = together(d,live(),known);
    else if (old) { leaveCopy(old.name); wipe(); }
    else if (how === "new") d = live();
    else if (how === "add") { const near = live(); d = together(d,near,near); }
    else setAside();
    d = findCopy(r.name,d); put(d); localStorage.removeItem(LEFT+r.name.toLowerCase());
    write(KNOWN,r.data||{}); write(ME,{name:r.name, token:r.token, rev:r.rev}); started = who(); heard = true; behind = false;
    await sync();
  }
  function goOut(forGood) { const m = me(); if (m) { if (forGood) localStorage.removeItem(LEFT+m.name.toLowerCase()); else leaveCopy(m.name); } wipe(); localStorage.removeItem(ME); localStorage.removeItem(KNOWN); bringBack(); localStorage.setItem(GUEST,"1"); started = who(); }
  const reopen = () => location.reload();

  // ----- what you see -----
  const LOOK = {
    ski:{round:"18px", panel:"#1d1140", ink:"#fff", soft:"#d9d0f0", quiet:"#ffffff1f", edge:"#ffffff70", field:"#0004", hot:"#ff7a3c", hotInk:"#2a0d02", ring:"#ffd27a", bad:"#ffb3a0", title:'italic 800 42px/.95 "Barlow Condensed",Impact,sans-serif', font:"Barlow", chip:"#1d1140b8", corner:"10px"},
    surf:{round:"26px", panel:"#fff", ink:"#04303c", soft:"#2f5662", quiet:"#d8f1f0", edge:"#04303c80", field:"#fff", hot:"#ff5b45", hotInk:"#2b0500", ring:"#ff5b45", bad:"#b3200c", title:'400 32px/1.08 Shrikhand,"Arial Black",sans-serif', font:"Figtree", chip:"#04303cc4", corner:"10px"},
    home:{round:"22px", panel:"#24104a", ink:"#fff", soft:"#d9d0f0", quiet:"#ffffff1f", edge:"#ffffff70", field:"#0004", hot:"#ffc72e", hotInk:"#24104a", ring:"#fff", bad:"#ffb3a0", title:"400 26px/1.15 'Dela Gothic One','Arial Black',sans-serif", font:"Figtree", chip:"none", chipInk:"inherit", corner:"10px"}
  }[at];
  const css = document.createElement("style"); css.textContent = `
    #account{${Object.entries(LOOK).map(([k,v]) => `--a-${k}:${v}`).join(";")};box-sizing:border-box;width:min(430px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);margin:auto;padding:26px;overflow:auto;border:0;border-radius:var(--a-round);background:var(--a-panel);color:var(--a-ink);font:500 17px/1.4 var(--a-font),system-ui,sans-serif;text-align:left;text-shadow:none;box-shadow:0 20px 70px #0008;touch-action:auto}
    #account::backdrop{background:#0009}
    #account *{box-sizing:border-box}
    #account [hidden]{display:none!important}
    #account form{display:flex;flex-direction:column;gap:14px;margin:0}
    #account h2{font:var(--a-title);margin:0;text-wrap:balance}
    #account p{font-size:17px;line-height:1.4;margin:0;max-width:none;text-shadow:none}#account p.small{font-size:15px;color:var(--a-soft)}
    #account label{display:block;font-weight:700;font-size:15px}#account label small{display:block;font-size:14px;font-weight:500;color:var(--a-soft)}
    #account input:not([type=checkbox]){display:block;width:100%;height:48px;margin-top:5px;padding:0 14px;border:2px solid var(--a-edge);border-radius:12px;background:var(--a-field);color:inherit;font:500 17px/1 var(--a-font),system-ui,sans-serif;user-select:text;-webkit-user-select:text}
    #account label.tick{display:flex;align-items:center;gap:11px;min-height:44px;font-size:16px;font-weight:500;cursor:pointer}#account .tick input{appearance:auto;flex:none;width:24px;height:24px;margin:0;accent-color:var(--a-hot)}
    #account button{display:block;width:100%;min-height:50px;height:auto;margin:0;padding:10px 18px;border:0;border-radius:12px;background:var(--a-quiet);color:var(--a-ink);font:700 17px/1.2 var(--a-font),system-ui,sans-serif;text-align:center;text-shadow:none;cursor:pointer}
    #account button.main{background:var(--a-hot);color:var(--a-hotInk)}#account button:hover{filter:brightness(1.08)}#account button:disabled{opacity:.6;cursor:default}
    #account button.word{min-height:44px;width:auto;align-self:flex-start;padding:0;background:none;text-decoration:underline;font-size:16px}
    #account .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    #account .bad{font-weight:700;color:var(--a-bad)}#account .bad:empty{display:none}
    #account .code{padding:14px 8px;border-radius:12px;background:var(--a-quiet);text-align:center;font:700 clamp(20px,6.4vw,27px)/1.2 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap;user-select:all;-webkit-user-select:all}
    #account :focus-visible{outline:3px solid var(--a-ring);outline-offset:2px}#account h2:focus-visible{outline:none}
    #accountChip{display:flex;align-items:center;gap:8px;min-height:44px;width:auto;margin:0;padding:0 16px;border:0;border-radius:${LOOK.corner};background:${LOOK.chip};color:${LOOK.chipInk||"#fff"};font:700 16px/1 ${LOOK.font},system-ui,sans-serif;cursor:pointer;text-shadow:none}
    #accountChip[hidden]{display:none}#accountChip:hover span{text-decoration:underline}#accountChip svg{flex:none}#accountChip span{line-height:1.3;max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    ${inGame ? `#corner{position:absolute;z-index:2;top:max(16px,env(safe-area-inset-top));right:max(20px,env(safe-area-inset-right));display:flex;gap:8px}#menu #corner #allGames{position:static}
    @media(max-width:640px){#corner{gap:6px;right:max(14px,env(safe-area-inset-right))}#corner #accountChip{padding:0 12px}#corner #accountChip span{max-width:4.6em}#menu #corner #allGames{padding:0 12px}}
    ${at === "surf" ? `@media(max-width:640px){#corner{flex-direction:column;align-items:flex-end}#corner #accountChip span{max-width:3.7em}}@media(max-width:359px){#corner #accountChip span{display:none}}` : ""}
    @media(max-height:480px){#corner{top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right))}#corner #accountChip{font-size:15px;padding:0 11px}${at === "ski" ? "#corner #accountChip{position:fixed;left:max(158px,calc(env(safe-area-inset-left) + 158px));top:max(8px,env(safe-area-inset-top));padding:0 9px;gap:6px}#corner #accountChip span{max-width:3.4em}" : ""}}`
      : `#accountChip{padding:0;font-size:17px}@media(max-width:480px){#accountChip span{max-width:4.6em}nav:has(#accountChip:not([hidden])) a{display:none}}`}`;

  let box = null, chip = null, ready = false, on = false, started = who(), gateDone = null;
  const PERSON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="7.500" r="4.500"/><path d="M3.500 21c.8-5 4.200-7 8.500-7s7.700 2 8.500 7"/></svg>';
  function draw() {
    if (!chip) return; const m = me(); chip.hidden = !(m || on);
    const label = m ? m.token ? m.name : "Log in again" : "Log in"; if (chip.lastChild.textContent !== label) chip.lastChild.textContent = label;
    chip.title = m?.token ? "Your account" : "Log in or create an account";
    const note = box?.open && box.querySelector("#accountSaved"); if (note) note.textContent = saved();
  }
  const saved = () => trouble ? "The server can't be reached right now. Your progress is safe in this browser and goes to your account later." : "Your progress is saved to your account.";

  const WHY = {
    offline:"The server didn't answer. Check your internet connection and try again.", busy:"The server is busy right now. Try again in a minute.", off:"Accounts aren't available right now. You can still play as a guest.", broken:"Something went wrong. Reload the page and try again.",
    wait:"Too many tries. Wait 10 minutes, then try again.", name:"A username has 3 to 16 letters, numbers or underscores, and no spaces.", taken:"That username is taken. Try another one.", short:"Use at least 8 characters for your password.", long:"Use 100 characters or fewer for your password.",
    easy:"That password is too easy to guess. Try three random words.", wrong:"That username and password don't match.", out:"You've been logged out. Close this and log in again."
  };
  const field = (id, label, more, note = "") => `<label>${label}${note && `<small>${note}</small>`}<input id="${id}" name="${id}" ${more}></label>`;
  const NAME = 'autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="16" required', PASSWORD = 'type="password" maxlength="100" required autocapitalize="none" autocorrect="off" spellcheck="false"';
  const SEE = '<label class="tick"><input type="checkbox" id="see">Show password</label>', BAD = '<p class="bad" role="alert"></p>';
  const nice = code => code.replace(/(.{4})(?=.)/g,"$1-");
  const VIEWS = {
    gate:() => `<h2 tabindex="-1">Who's ${{ski:"riding",surf:"surfing",home:"playing"}[at]}?</h2><p>An account keeps your scores, gear and outfits on any computer or phone. One account works in Downhill and Down the Line.</p>
      <button class="main" type="button" data-go="signup">Create account</button><button type="button" data-go="login">Log in</button><button type="button" data-do="guest">${verb} as guest</button><p class="small">A guest's scores stay in this browser only.</p>`,
    signup:() => `<h2>Create account</h2>${field("username","Username",NAME,"3 to 16 letters or numbers. Don't use your real name.")}${field("password","Password",PASSWORD+' autocomplete="new-password" minlength="8"',"At least 8 characters. Don't reuse one from another site.")}${SEE}
      ${played() ? "<p>The scores and gear you already have in this browser go into your account.</p>" : ""}${BAD}<button class="main">Create account</button><div class="two"><button type="button" data-go="login">Log in instead</button><button type="button" data-do="guest">${verb} as guest</button></div>
      <p class="small">We keep only your username, a scrambled copy of your password and your game progress.</p>`,
    login:() => { const m = me(); return `<h2>${m ? "Log in again" : "Log in"}</h2>${m ? "<p>You were logged out. Log in again to keep saving to your account. If you play as a guest instead, you won't see this progress until you log in.</p>" : ""}${field("username","Username",NAME)}${field("password","Password",PASSWORD+' autocomplete="current-password"')}${SEE}
      ${!m && played() ? '<label class="tick"><input type="checkbox" id="add" checked>Add the scores in this browser to my account</label>' : ""}${BAD}<button class="main">Log in</button><div class="two"><button type="button" data-go="signup"${m ? " hidden" : ""}>Create account</button><button type="button" data-do="guest">${verb} as guest</button></div><button type="button" class="word" data-go="forgot">Forgot your password?</button>`; },
    forgot:() => `<h2>Forgot your password?</h2><p>Use the 12-letter recovery code you got when you made your account. Without it we can't get your account back, because we don't have your email or your password.</p>${field("username","Username",NAME)}${field("code","Recovery code",'autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="20" required')}${field("password","New password",PASSWORD+' autocomplete="new-password" minlength="8"',"At least 8 characters")}${SEE}${BAD}<button class="main">Save new password</button><button type="button" data-go="login">Back</button>`,
    code:() => `<h2 tabindex="-1">Save your recovery code</h2><p>If you forget your password, this code is the only way back into your account. Write it down or take a picture of it.</p><p class="code"></p><div class="two"><button type="button" data-do="copy">Copy</button><button class="main" type="button" data-do="kept">I saved it</button></div>`,
    account:() => `<h2 tabindex="-1" id="accountName"></h2><p id="accountSaved"></p>${BAD}<button class="main" type="button" data-do="close">Done</button><button type="button" data-go="leave">Log out</button><div class="two"><button type="button" data-go="change">Change password</button><button type="button" data-go="remove">Delete account</button></div>`,
    leave:() => `<h2 tabindex="-1">Log out?</h2><p>Your scores, goals and gear stay in your account. You won't see them in the games until you log in again.</p>${BAD}<button class="main" type="button" data-go="account">Stay logged in</button><button type="button" data-do="logout">Log out</button>`,
    change:() => `<h2>Change password</h2><p>You also get a new recovery code, and other computers and phones are logged out.</p>${field("old","Password now",PASSWORD+' autocomplete="current-password"')}${field("password","New password",PASSWORD+' autocomplete="new-password" minlength="8"',"At least 8 characters")}${SEE}${BAD}<button class="main">Save new password</button><button type="button" data-go="account">Back</button>`,
    remove:() => `<h2>Delete account?</h2><p>This deletes your username and everything saved in your account, in every game. It can't be undone.</p>${field("password","Password",PASSWORD+' autocomplete="current-password"')}${SEE}${BAD}<button class="main">Delete for good</button><button type="button" data-go="account">Keep my account</button>`
  };
  let view = "", secret = "";
  function show(v) {
    const typed = box.querySelector("#username")?.value; view = v;
    box.innerHTML = `<form novalidate>${VIEWS[v]()}</form>`; box.setAttribute("aria-label",box.querySelector("h2").textContent);
    const name = box.querySelector("#username"); if (name) { name.value = typed || me()?.name || ""; if (me()) name.readOnly = true; }
    if (v === "account") { box.querySelector("#accountName").textContent = me().name; box.querySelector("#accountSaved").textContent = saved(); }
    if (v === "code") box.querySelector(".code").textContent = nice(secret);
    if (!box.open) box.showModal(); box.scrollTop = 0;
    (box.querySelector("h2[tabindex]") || [...box.querySelectorAll("input")].find(i => !i.value && !i.readOnly && i.type !== "checkbox"))?.focus({preventScroll:true});
  }
  const bad = why => { const p = box.querySelector(".bad"); if (p) p.textContent = why === "wrong" && view === "forgot" ? "That username and code don't match." : why === "wrong" && view !== "login" ? "That isn't your password." : WHY[why]||WHY.broken; };
  const value = id => box.querySelector("#"+id)?.value ?? "";
  function guest() { if (me()) goOut(); else localStorage.setItem(GUEST,"1"); box.close(); }
  const act = {
    guest() { const was = me(); guest(); if (was) reopen(); }, close() { box.close(); }, kept() { reopen(); },
    async copy(b) { try { await navigator.clipboard.writeText(nice(secret)); b.textContent = "Copied"; } catch { getSelection().selectAllChildren(box.querySelector(".code")); b.textContent = "Press Ctrl+C or Cmd+C"; } },
    async logout() {
      bad(""); box.querySelector(".bad").textContent = "";
      if (!await sync() && me()?.token) return box.querySelector(".bad").textContent = "Your last progress isn't in your account yet, because the server can't be reached. Try again in a minute.";
      const m = me(); if (m?.token) await ask({do:"logout", token:m.token},5); goOut(); reopen();
    }
  };
  const send = {
    async signup() {
      const name = value("username").trim(), password = value("password"); if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return "name"; if (password.length < 8) return "short";
      const r = await ask({do:"signup", name, password}); if (r.no) return r.no; await enter(r,"new"); secret = r.code; show("code");
    },
    async login() {
      const r = await ask({do:"login", name:value("username").trim(), password:value("password")}); if (r.no) return r.no;
      await enter(r,box.querySelector("#add")?.checked ? "add" : ""); reopen(); return "stay";
    },
    async forgot() {
      if (value("password").length < 8) return "short"; const r = await ask({do:"forgot", name:value("username").trim(), code:value("code"), password:value("password")}); if (r.no) return r.no;
      await enter(r,""); secret = r.code; show("code");
    },
    async change() {
      if (value("password").length < 8) return "short"; const m = me(), r = await ask({do:"change", token:m.token, old:value("old"), password:value("password")}); if (r.no) return r.no;
      write(ME,{...me(), token:r.token}); started = who(); secret = r.code; show("code");
    },
    async remove() { const m = me(), r = await ask({do:"delete", token:m.token, password:value("password")}); if (r.no) return r.no; goOut(true); reopen(); return "stay"; }
  };
  function build() {
    document.head.append(css); box = document.createElement("dialog"); box.id = "account"; document.body.append(box);
    box.addEventListener("click",e => { const b = e.target.closest("button"); if (e.target.id === "see") for (const i of box.querySelectorAll("[autocomplete$=password]")) i.type = e.target.checked ? "text" : "password"; if (!b || b.disabled) return; if (b.dataset.go) show(b.dataset.go); else if (b.dataset.do) act[b.dataset.do](b); });
    box.addEventListener("submit",async e => {
      e.preventDefault(); const go = box.querySelector("button.main"); if (!send[view] || go.disabled) return; const said = go.textContent; box.querySelector(".bad").textContent = ""; go.disabled = true; go.textContent = "One moment…";
      let why; try { why = await send[view](); } catch (x) { console.error(x); why = "broken"; } if (why === "stay") return; if (go.isConnected) { go.disabled = false; go.textContent = said; } if (why) bad(why);
    });
    // Escape must not close the page with the recovery code by accident. Closing the first question means: play as a guest
    box.addEventListener("cancel",e => { if (view === "code" || box.querySelector("button.main:disabled")) e.preventDefault(); });
    box.addEventListener("close",() => { if (view === "code") return reopen(); if (gateDone) { if (!me()) localStorage.setItem(GUEST,"1"); gateDone(); gateDone = null; } box.innerHTML = ""; });
    for (const kind of ["pointerdown","pointermove","pointerup","touchstart","touchmove","touchend","mousedown","wheel"]) box.addEventListener(kind,e => e.stopPropagation(),{passive:true});
    chip = Object.assign(document.createElement("button"),{id:"accountChip", type:"button", hidden:true, innerHTML:PERSON+"<span></span>"});
    chip.onclick = () => { const m = me(); show(m?.token ? "account" : m ? "login" : "gate"); };
    if (inGame) { const corner = document.createElement("div"), all = document.getElementById("allGames"); corner.id = "corner"; all.before(corner); corner.append(chip,all); } else document.querySelector("header nav").append(chip);
    ready = true; draw();
  }
  // the game must not hear keys typed here
  for (const kind of ["keydown","keyup","keypress"]) addEventListener(kind,e => { if (box?.open) e.stopImmediatePropagation(); },true);

  // ----- start -----
  const page = new Promise(done => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded",done,{once:true}) : done());
  const asked = !works ? Promise.resolve(false) : me()?.token ? sync().then(() => true) : ask({do:"on"},8).then(r => on = r.on === true);
  if (works) page.then(build); asked.then(draw);
  const changedElsewhere = () => { if (works && who() !== started && !(me() && !me().token)) reopen(); };         // logged in or out in another tab: this page still has the other player's things
  if (works) {
    addEventListener("storage",e => { if (e.key === ME || e.key === null) changedElsewhere(); });
    addEventListener("pageshow",e => { if (e.persisted) changedElsewhere(); });
    document.addEventListener("visibilitychange",() => { retryAt = 0; if (me()?.token) sync(); });
    setInterval(() => { if (me()?.token && Date.now() > retryAt) sync().then(refresh); },4000);
  }
  // The first time someone opens a game: log in, or play as a guest. Resolves once they chose, or at once if there is nothing to choose
  const waiting = secs => new Promise(done => setTimeout(done,secs*1000,false));
  const gate = (async () => {
    if (!works || !inGame || me() || localStorage.getItem(GUEST) || new URLSearchParams(location.search).has("race")) return;
    const yes = await Promise.race([asked,waiting(4)]); await page;
    if (!yes || me() || box.open || typeof mode !== "undefined" && mode !== "menu") return;
    await new Promise(done => { gateDone = done; show("gate"); });
  })();
  return {gate, sync};
})();
