const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "Space", "playback.js"), "utf8");
const { rate } = vm.runInNewContext(source + "\nPlayback");
const sky = { speed: 60, zoom: 1, motion: "adaptive" };

test("idle motion scales with sky drift, zoom, and the user's frame limit", () => {
  assert.equal(rate(sky, 60, false), 5);
  assert.equal(rate({ ...sky, speed: 1 }, 60, false), 1);
  assert.equal(rate({ ...sky, zoom: 3 }, 60, false), 15);
  assert.equal(rate({ ...sky, zoom: 40 }, 15, false), 15);
  assert.equal(rate({ ...sky, motion: "eco" }, 60, false), 2);
  assert.equal(rate({ ...sky, motion: "smooth" }, 60, false), 30);
  for (const speed of [600, 3600, "season"]) {
    assert.equal(rate({ ...sky, speed }, 60, false), 60);
    assert.equal(rate({ ...sky, speed, quiet: true }, 60, false), 30);
    assert.equal(rate({ ...sky, speed, motion: "eco" }, 60, false), 15);
  }
  for (const motion of ["eco", "adaptive", "smooth"]) {
    for (const limit of [15, 30, 60]) assert.equal(rate({ ...sky, motion }, limit, true), limit);
  }
});

// Drive timers and animation frames separately so no wall-clock sleeps are needed.
function simulation() {
  let now = 0, id = 0, fps = 5;
  const timers = new Map(), frames = new Map(), draws = [];
  const { createLoop } = vm.runInNewContext(source + "\nPlayback", {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout: (fn, delay) => { timers.set(++id, { fn, at: now + delay }); return id; },
    clearTimeout: (key) => timers.delete(key),
  });
  const loop = createLoop((time, elapsed) => {
    draws.push({ time, elapsed });
    return fps;
  });
  function advance(ms) {
    now += ms;
    for (const [key, timer] of timers) {
      if (timer.at <= now) {
        timers.delete(key);
        timer.fn();
      }
    }
    for (const [key, fn] of [...frames]) {
      frames.delete(key);
      fn(now);
    }
  }
  return { loop, timers, frames, draws, advance, setRate(value) { fps = value; } };
}

test("idle playback sleeps and accounts for the full time between frames", () => {
  const sim = simulation();
  sim.loop.request();
  sim.advance(10);
  for (const fps of [5, 2, 1]) {
    sim.setRate(fps);
    sim.loop.request();
    sim.advance(10);
    const start = sim.draws.length;
    for (let i = 0; i < fps; i++) {
      assert.equal(sim.timers.size, 1);
      assert.equal(sim.frames.size, 0);
      sim.advance(1000 / fps);
    }
    assert.equal(sim.draws.length - start, fps);
    assert.equal(sim.draws.slice(start).reduce((sum, frame) => sum + frame.elapsed, 0), 1000);
  }
});

test("input interrupts sleep without losing time or queuing duplicate frames", () => {
  const sim = simulation();
  sim.setRate(1);
  sim.loop.request();
  sim.advance(10);
  sim.advance(420);
  sim.setRate(60);
  for (let i = 0; i < 10; i++) sim.loop.request(60);
  assert.equal(sim.timers.size, 0);
  assert.equal(sim.frames.size, 1);
  sim.advance(12);
  assert.equal(sim.draws.at(-1).elapsed, 432);
  sim.advance(17);
  assert.equal(sim.draws.at(-1).elapsed, 17);
  sim.advance(400);
  assert.equal(sim.draws.at(-1).elapsed, 50);
});

test("host pause cancels sleeps and frames and resume skips hidden time", () => {
  const sim = simulation();
  for (const fps of [5, 60]) {
    sim.setRate(fps);
    sim.loop.request();
    sim.advance(16);
    assert.equal(sim.draws.at(-1).elapsed, 0);
    const count = sim.draws.length;
    sim.loop.stop();
    assert.equal(sim.timers.size + sim.frames.size, 0);
    sim.advance(60000);
    assert.equal(sim.draws.length, count);
  }
  sim.setRate(0);
  sim.loop.request();
  sim.advance(16);
  assert.equal(sim.timers.size + sim.frames.size, 0);
});
