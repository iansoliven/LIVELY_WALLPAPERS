const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "Space");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const horizons = vm.runInNewContext(read("assets/horizon.js") + "\nSITE_HORIZONS");

test("each site has a full horizon profile, offline panorama and picker preview", () => {
  const sites = ["bend", "chicago", "hawaii", "paranal", "greenwich", "sydney"];
  assert.deepEqual(Object.keys(horizons).sort(), sites.sort());
  for (const id of sites) {
    const profile = horizons[id];
    assert.equal(profile.length, 360 * 20, id);
    assert.ok(profile.every((alt) => Number.isFinite(alt) && alt >= 0 && alt < 45), id);
    assert.ok(Math.max(...profile) - Math.min(...profile) > 1, id);
    const prefix = id === "bend" ? "" : id + "-";
    const faces = ["px", "nx", "py", "ny", "nz"].map((face) => prefix + face);
    for (const name of [...faces, id + "-preview"]) {
      const bytes = fs.readFileSync(path.join(root, "assets", "terrain", name + ".webp"));
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP", name);
      assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, name);
    }
  }
});

test("visibility interpolates across north and falls back to a level horizon", () => {
  // Only the two canvas contexts and the sky image container are used at startup.
  const element = { getContext() {}, append() {} };
  const Sky = vm.runInNewContext(read("world.js") + "\nSky", {
    ATLAS: [],
    document: { getElementById: () => element, querySelector: () => element },
    window: { devicePixelRatio: 1.25 },
    Image: class { style = {}; },
  });
  for (const [id, horizon] of Object.entries(horizons)) {
    const state = { site: { id, horizon }, terrain: true };
    for (let i = 0; i < horizon.length; i += 1) {
      const az = (i - 0.5) * 360 / horizon.length;
      const edge = (horizon.at(i - 1) + horizon[i]) / 2;
      assert.equal(Sky.visibility(state, { az, alt: edge - 0.001 }), false, id);
      assert.equal(Sky.visibility(state, { az, alt: edge + 0.001 }), true, id);
    }
    state.terrain = false;
    assert.equal(Sky.visibility(state, { az: 0, alt: 0 }), true);
  }
  const custom = { site: { id: "custom" }, terrain: true };
  assert.equal(Sky.visibility(custom, { az: 0, alt: 0 }), true);
  assert.equal(Sky.visibility(custom, { az: 360, alt: -0.1 }), false);
});
