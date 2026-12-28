// Helps Umami measure how long people stay. Umami counts a visit from its first signal to its last,
// and opening a page sends only one. So this sends another every 2 minutes while someone is active,
// and one when they leave. It stops after 30 minutes, because Umami closes a visit then.
// If Umami is blocked or offline, nothing happens and the page works as normal.
{
  const EVERY = 120, SHORTEST = 15, LONGEST = 29 * 60;   // seconds
  const place = document.currentScript.dataset.place, now = () => performance.now() / 1000;
  const opened = now(); let sent = opened, active = opened;
  const signal = () => {
    if (now() - sent < SHORTEST || now() - opened > LONGEST) return;
    try { if (window.umami) { sent = now(); Promise.resolve(window.umami.track("Time on " + place)).catch(() => {}); } } catch {}
  };
  for (const kind of ["keydown", "pointerdown", "pointermove", "touchstart", "scroll"])
    addEventListener(kind, () => { active = now(); }, { passive: true, capture: true });
  // which play button was pressed, and whether a game was really started
  const note = what => { try { Promise.resolve(window.umami?.track(what)).catch(() => {}); } catch {} };
  addEventListener("click", e => { const game = e.target.closest?.("[data-game]"); if (game) note("Pressed play: " + game.dataset.game); }, true);
  let begun = false;
  setInterval(() => { if (!begun && window.umami && (typeof mode !== "undefined" && mode === "run" || typeof M !== "undefined" && M?.demo === false)) { begun = true; note("Started " + place); } }, 1000);
  setInterval(() => { if (!document.hidden && now() - active < EVERY && now() - sent >= EVERY - 1) signal(); }, 10000);
  document.addEventListener("visibilitychange", () => { if (document.hidden && now() - active < EVERY) signal(); });
}
