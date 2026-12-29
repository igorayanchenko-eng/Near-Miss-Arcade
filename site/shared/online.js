// How many people are online now. Every page of the site tells the program on the server (race.py) where this visitor is:
// data-at="ski", "surf", "football", "basketball" or "home". Nothing else is sent, and nothing is kept.
// Pages with data-at="home" get the numbers back and put them in every element with data-online="all", "ski", "surf", "football" or "basketball".
// A tab nobody has looked at for 20 seconds doesn't count. If the program is off, no numbers are shown and the page works as normal.
{
  const at = document.currentScript.dataset.at, UNSEEN = 20000, LOST = 15000;   // thousandths of a second
  let ws = null, wait = 3000, again = 0, leaving = 0, lost = 0;
  const show = n => { for (const e of document.querySelectorAll("[data-online]")) { const k = n?.[e.dataset.online], ok = Number.isInteger(k); if (ok) e.querySelector("b").textContent = k.toLocaleString("en"); e.hidden = !ok; } };
  const hangUp = () => { clearTimeout(again); again = 0; const w = ws; ws = null; if (w) { w.onopen = w.onmessage = w.onclose = null; w.close(); } lost ||= setTimeout(show, LOST); };
  const call = () => {
    clearTimeout(again); again = 0; if (ws || document.hidden) return;
    try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/race"); } catch { return; }
    ws.onopen = () => ws.send(JSON.stringify({ t: "on", at }));
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === "online") { wait = 3000; clearTimeout(lost); lost = 0; show(m); } };
    ws.onclose = () => { hangUp(); again = setTimeout(call, wait * (.7 + Math.random() * .6)); wait = Math.min(300000, wait * 2); };
  };
  document.addEventListener("visibilitychange", () => { clearTimeout(leaving); if (document.hidden) leaving = setTimeout(hangUp, UNSEEN); else call(); });
  addEventListener("pagehide", hangUp);
  addEventListener("pageshow", e => { if (e.persisted) call(); });
  call();
}
