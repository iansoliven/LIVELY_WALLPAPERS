const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "Space");
const context = vm.createContext({});
for (const script of ["assets/constellations.js", "assets/stars.js", "assets/deep-sky.js", "catalog.js"])
  vm.runInContext(fs.readFileSync(path.join(root, script), "utf8"), context, { filename: script });
const catalog = vm.runInContext("ATLAS", context);
const byId = new Map(catalog.map((object) => [object.id, object]));

test("every selectable target has a distinct ID, a readable card, and a position", () => {
  assert.equal(byId.size, catalog.length);
  for (const object of catalog) {
    for (const field of ["name", "code", "intro", "note", "detail", "caption"])
      assert.ok(object[field]?.trim(), object.id + " missing " + field);
    if (object.body) continue;
    assert.ok(object.ra >= 0 && object.ra < 360 && Math.abs(object.dec) <= 90, object.id);
    if (!object.figure) assert.ok(object.distance, object.id);
  }
});

test("every guide in the 88 constellation figures resolves to a selectable star", () => {
  const figures = catalog.filter((object) => object.figure);
  assert.equal(figures.length, 88);
  const stars = new Set();
  for (const { figure } of figures) {
    assert.ok(figure.span > 0 && figure.span <= 180, figure.name);
    for (const route of figure.paths) {
      assert.ok(route.length >= 2, figure.name);
      for (const index of route) {
        const id = figure.nodes[index]?.[2];
        assert.equal(byId.get(id)?.kind, "Star", figure.name + " guide " + id);
        stars.add(id);
      }
    }
  }
  assert.ok(stars.size >= 757);
});

test("every photographic close-up has an offline plate and catalog thumbnail", () => {
  const photos = catalog.filter((object) => object.studyType === "photo");
  assert.ok(photos.length >= 33);
  for (const { plate } of photos) {
    for (const folder of ["plates", "thumbs"]) {
      const file = path.join(root, "assets", folder, plate + ".jpg");
      assert.equal(fs.readFileSync(file).readUInt16BE(0), 0xffd8, file);
    }
  }
});
