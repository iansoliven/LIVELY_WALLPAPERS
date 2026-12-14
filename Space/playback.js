"use strict";
const Playback = (() => {
  function rate(state, limit, moving, plate) {
    if (moving) return limit;
    if (state.study) return Math.min(limit, plate ? 1 : 15);
    const eco = state.motion === "eco";
    if (state.speed === "season" || state.speed >= 600) {
      if (eco) return Math.min(limit, 15);
      return state.quiet && state.motion === "adaptive" ? Math.min(limit, 30) : limit;
    }
    if (state.motion === "smooth") return Math.min(limit, 30);

    // At 60×, the center of a 1600-pixel-high sky moves about 5 pixels/s.
    // Increase the cadence with magnification, keeping clock speed independent.
    const drift = state.speed === 1 ? 1 / 10 : eco ? 2 : 5;
    return Math.min(limit, eco ? 15 : 30, Math.max(1, Math.round(drift * state.zoom)));
  }

  // The renderer returns its next target rate, or zero when playback stops.
  function createLoop(render) {
    let frame = 0, timer = 0, last = null, due = 0, interval = 0;
    function queue() {
      if (frame || timer) return;
      const delay = due - performance.now();
      if (delay > 45) {
        // Sleep between slow updates, then align the actual paint with vsync.
        timer = setTimeout(() => {
          timer = 0;
          frame = requestAnimationFrame(tick);
        }, delay - 16);
      } else frame = requestAnimationFrame(tick);
    }
    function tick(now) {
      frame = 0;
      if (now + 0.75 < due) return queue();
      // Allow the sleep we scheduled, but bound time lost to an actual stall.
      const elapsed = last === null ? 0 : Math.min(Math.max(0, now - last), Math.max(50, interval * 1.5));
      last = now;
      const fps = render(now, elapsed);
      if (!fps) {
        last = null;
        due = 0;
        return;
      }
      interval = 1000 / fps;
      due = due && now - due < interval ? due + interval : now + interval;
      queue();
    }
    return {
      request(limit = 0) {
        // Camera input can preempt an idle timer without overrunning the frame cap.
        due = limit && last !== null ? Math.min(due, last + 1000 / limit) : 0;
        clearTimeout(timer);
        timer = 0;
        queue();
      },
      resetClock() {
        last = null;
      },
      stop() {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        frame = timer = due = 0;
        last = null;
      },
    };
  }
  return { rate, createLoop };
})();
