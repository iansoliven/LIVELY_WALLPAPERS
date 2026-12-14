"use strict";
const Sky = (() => {
  const RAD = Math.PI / 180;
  const $ = (id) => document.getElementById(id);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const wrap = (x) => ((x % 360) + 360) % 360;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const names = [
    "North",
    "Northeast",
    "East",
    "Southeast",
    "South",
    "Southwest",
    "West",
    "Northwest",
  ];
  const horizonFrame = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const faces = {
    px: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    nx: [
      [-1, 0, 0],
      [0, -1, 0],
      [0, 0, 1],
    ],
    py: [
      [0, 1, 0],
      [-1, 0, 0],
      [0, 0, 1],
    ],
    ny: [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
    pz: [
      [0, 0, 1],
      [1, 0, 0],
      [0, -1, 0],
    ],
    nz: [
      [0, 0, -1],
      [1, 0, 0],
      [0, 1, 0],
    ],
  };
  const sphere = (ra, dec) => {
    const a = ra * RAD,
      b = dec * RAD,
      c = Math.cos(b);
    return [c * Math.cos(a), c * Math.sin(a), Math.sin(b)];
  };
  const vectorHoriz = (vec) => ({
    az: wrap(Math.atan2(vec[0], vec[1]) / RAD),
    alt: Math.asin(clamp(vec[2], -1, 1)) / RAD,
  });
  const skyImages = {},
    positions = new Map(ATLAS.map((o) => [o.id, { local: [0, 0, 0], az: 0, alt: 0, distance: null }])),
    pins = new Map();
  const fixedVectors = ATLAS.map((obj) => obj.body ? null : objectVector(obj).vec);
  const bodies = ATLAS.filter((obj) => obj.body);
  const ctx = $("guides").getContext("2d"),
    compass = $("compass").getContext("2d"),
    footer = document.querySelector(".footer");
  const lineGroups = ATLAS.filter((o) => o.figure).map((object) => ({
    object, nodes: object.figure.nodes.map((node) => positions.get(node[2])), paths: object.figure.paths,
  }));
  let visibleSegments = [], lastFigure = null, markersHidden = true;
  let hadLines = false;
  const bodyBounds = [];
  function markerRank(obj) {
    if (obj.body) return 0;
    if (obj.kind === "Star") return obj.magnitude + 1;
    if (obj.figure) return 2.4;
    return obj.mag === undefined ? 2.2 : 2.5 + obj.mag * 0.15;
  }
  const markerOrder = ATLAS.slice().sort((a, b) => markerRank(a) - markerRank(b));
  let forward,
    right,
    up,
    frame,
    width = 1,
    height = 1,
    nativeScale = 1,
    focal = 1,
    terrainKey = "";
  let sampleSite,
    firstSample,
    nextSample,
    lastQuality = 0,
    lastLines = -Infinity,
    sceneStamp = "",
    lastMatrixMS = NaN,
    lastSeasonFraction = -1;
  let daylight = 0,
    horizonY = 0;
  const BASE_FOV = 69;
  const SKY_LAYER = 2304, GROUND_LAYER = 2048;
  function makeFace(name, src, pixels) {
    const img = new Image();
    img.className = "face";
    img.alt = "";
    img.draggable = false;
    img.src = src;
    sizeFace(img, name, pixels);
    return img;
  }
  function sizeFace(img, name, pixels) {
    // The camera sits at the cube center. Its radius controls compositor tile
    // allocation without changing the field of view or the output resolution.
    const radius = Math.round(pixels / (2 * Math.max(1, window.devicePixelRatio)));
    if (img.style.width === radius * 2 + "px") return;
    const [n, u, v] = faces[name];
    img.style.width = img.style.height = radius * 2 + "px";
    // A fraction of a texel of overlap closes rasterization seams between planes.
    const s = 1.0006,
      offset = n.map((val, i) => radius * (val - s * u[i] + s * v[i]));
    const m = [
      ...u.map((val) => s * val),
      0,
      ...v.map((val) => -s * val),
      0,
      ...n.map((val) => -val),
      0,
      ...offset,
      1,
    ];
    img.style.transform = "matrix3d(" + m.join(",") + ")";
  }
  const groundFaces = ["px", "nx", "py", "ny", "nz"];
  for (const name of Object.keys(faces)) {
    skyImages[name] = makeFace(name, "assets/sky/" + name + ".jpg", SKY_LAYER);
    $("skyCube").append(skyImages[name]);
  }
  let requestedLandscape = null, failedLandscape = null;
  async function setLandscape(id) {
    requestedLandscape = id;
    failedLandscape = null;
    const cube = $("groundCube");
    const ground = $("groundWindow");
    const flat = $("flatGround");
    ground.hidden = true;
    flat.hidden = false;
    if (!id) return;
    if (cube.dataset.site !== id) {
      const prefix = id === "bend" ? "" : id + "-";
      const images = groundFaces.map((name) =>
        makeFace(name, "assets/terrain/" + prefix + name + ".webp", GROUND_LAYER),
      );
      // Decode just the requested panorama and swap its five faces together.
      try {
        await Promise.all(images.map((image) => image.decode()));
      } catch {
        if (requestedLandscape === id) {
          failedLandscape = id;
          ground.dispatchEvent(new Event("error"));
        }
        return;
      }
      if (requestedLandscape !== id) return;
      cube.replaceChildren(...images);
      cube.dataset.site = id;
    }
    ground.hidden = false;
    flat.hidden = true;
  }
  function size() {
    width = window.innerWidth;
    height = window.innerHeight;
    for (const [i, img] of Array.from($("groundCube").children).entries())
      sizeFace(img, groundFaces[i], GROUND_LAYER);
    nativeScale = Math.min(
      window.devicePixelRatio || 1,
      4096 / Math.max(width, height),
      Math.sqrt((4096 * 2160) / (width * height)),
    );
    const c = $("guides");
    c.width = Math.round(width * nativeScale);
    c.height = Math.round(height * nativeScale);
    ctx.setTransform(nativeScale, 0, 0, nativeScale, 0, 0);
    const b = $("compass").getBoundingClientRect();
    if (b.width && b.height) {
      $("compass").width = Math.round(b.width * nativeScale);
      $("compass").height = Math.round(b.height * nativeScale);
    }
    lastLines = -Infinity;
    lastQuality = 0;
    terrainKey = "";
  }
  function makeFrame(time, site) {
    const rot = Astronomy.Rotation_EQJ_HOR(time, site.observer).rot;
    return rot.map((col) => [-col[1], col[0], col[2]]);
  }
  function rotateEq(vec, basis, out = [0, 0, 0]) {
    for (let i = 0; i < 3; i++) out[i] = vec[0] * basis[0][i] + vec[1] * basis[1][i] + vec[2] * basis[2][i];
    return out;
  }
  function objectVector(obj, time, site) {
    if (!obj.body) return { vec: sphere(obj.ra, obj.dec), distance: null };
    const eq = Astronomy.Equator(obj.body, time, site.observer, false, true);
    return { vec: sphere(eq.ra * 15, eq.dec), distance: eq.dist };
  }
  function atTime(obj, ms, site) {
    const time = Astronomy.MakeTime(new Date(ms)),
      v = objectVector(obj, time, site);
    return { ...vectorHoriz(rotateEq(v.vec, makeFrame(time, site))), distance: v.distance };
  }
  function sampleSky(ms, site) {
    const t = Astronomy.MakeTime(new Date(ms));
    return {
      ms,
      frame: makeFrame(t, site),
      bodies: ATLAS.map((obj) => obj.body ? objectVector(obj, t, site) : null),
    };
  }
  function blendVector(a, b, t) {
    return a.map((v, i) => v + (b[i] - v) * t);
  }
  function unit(v) {
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function blendFrame(a, b, t) {
    // Keep the sky cube orthonormal between nearby horizon orientations.
    const x = unit(blendVector(a[0], b[0], t));
    const z = unit(cross(x, blendVector(a[1], b[1], t)));
    return [x, cross(z, x), z];
  }
  function updatePositions(state) {
    const seasonal = state.speed === "season";
    const seasonFraction = seasonal ? state.seasonFraction : -1;
    if (sampleSite === state.site && state.ms === lastMatrixMS && seasonFraction === lastSeasonFraction)
      return;
    // Daily endpoints keep Season sweep at its chosen UTC hour. Ordinary playback
    // interpolates ten-minute ephemerides, including the Moon's topocentric motion.
    const step = seasonal ? 86400000 : 600000;
    const start = seasonal ? state.ms : Math.floor(state.ms / step) * step;
    if (sampleSite !== state.site) {
      firstSample = nextSample = null;
      sampleSite = state.site;
    }
    if (firstSample?.ms !== start)
      firstSample = nextSample?.ms === start ? nextSample : sampleSky(start, state.site);
    if (nextSample?.ms !== start + step) nextSample = sampleSky(start + step, state.site);
    const t = seasonal ? seasonFraction : (state.ms - start) / step;
    frame = blendFrame(firstSample.frame, nextSample.frame, t);
    for (const [i, obj] of ATLAS.entries()) {
      let vec = fixedVectors[i], distance = null;
      if (obj.body) {
        const a = firstSample.bodies[i], b = nextSample.bodies[i];
        vec = unit(blendVector(a.vec, b.vec, t));
        distance = a.distance + (b.distance - a.distance) * t;
      }
      const p = positions.get(obj.id), local = rotateEq(vec, frame, p.local);
      p.az = wrap(Math.atan2(local[0], local[1]) / RAD);
      p.alt = Math.asin(clamp(local[2], -1, 1)) / RAD;
      p.distance = distance;
    }
    lastMatrixMS = state.ms;
    lastSeasonFraction = seasonFraction;
  }
  function setCamera(state) {
    const az = state.az * RAD,
      alt = state.alt * RAD,
      sa = Math.sin(az),
      ca = Math.cos(az),
      se = Math.sin(alt),
      ce = Math.cos(alt);
    forward = [sa * ce, ca * ce, se];
    right = [ca, -sa, 0];
    up = [-sa * se, -ca * se, ce];
    focal = (height / 2 / Math.tan((BASE_FOV * RAD) / 2)) * state.zoom;
  }
  function transform(el, basis) {
    const m = [];
    for (const axis of basis) m.push(dot(right, axis), -dot(up, axis), -dot(forward, axis), 0);
    m.push(0, 0, focal, 1);
    el.style.transform = "matrix3d(" + m.join(",") + ")";
  }
  function project(v) {
    const depth = dot(v, forward);
    if (depth <= 0.012) return null;
    return {
      x: width / 2 + (focal * dot(v, right)) / depth,
      y: height / 2 - (focal * dot(v, up)) / depth,
      depth,
    };
  }
  function ray(x, y) {
    const a = (x - width / 2) / focal,
      b = (height / 2 - y) / focal;
    const v = forward.map((n, i) => n + a * right[i] + b * up[i]),
      l = Math.hypot(...v);
    return v.map((n) => n / l);
  }
  function ridge(state, az) {
    const horizon = state.site.horizon;
    if (!state.terrain || !horizon || failedLandscape === state.site.id) return 0;
    const p = (wrap(az) / 360) * horizon.length,
      i = Math.floor(p),
      t = p - i;
    return horizon[i] * (1 - t) + horizon[(i + 1) % horizon.length] * t;
  }
  function visibility(state, p) {
    return p.alt >= ridge(state, p.az);
  }
  function textureQuality(state, now) {
    if (now - lastQuality < 500 && lastQuality > 0) return;
    lastQuality = now;
    const detailed =
      state.quality === "high" ||
      (state.quality === "auto" &&
        (width * nativeScale > 1750 || height * nativeScale > 1500 || state.zoom > 1.28));
    const needed = new Set();
    if (detailed) {
      for (let y = 0; y <= 4; y++)
        for (let x = 0; x <= 6; x++) {
          const r = ray((x * width) / 6, (y * height) / 4),
            e = frame.map((axis) => dot(r, axis));
          let k = 0;
          if (Math.abs(e[1]) > Math.abs(e[k])) k = 1;
          if (Math.abs(e[2]) > Math.abs(e[k])) k = 2;
          needed.add((e[k] > 0 ? "p" : "n") + "xyz"[k]);
        }
    }
    for (const [name, img] of Object.entries(skyImages)) {
      if (needed.has(name)) img.lastHigh = now;
      const high = detailed && (needed.has(name) || now - (img.lastHigh ?? -1e8) < 3000);
      const src = "assets/sky/" + name + (high ? "-4k" : "") + ".jpg";
      // Wide views can expose five faces. Keep those layers compact on HiDPI
      // screens and reserve full-size layers for close views of a single face.
      sizeFace(img, name, needed.size === 1 && needed.has(name) ? 4096 : SKY_LAYER);
      if (img.getAttribute("src") !== src) img.src = src;
    }
  }
  function makeMarkers(onSelect, onHover, onLeave) {
    const fragment = document.createDocumentFragment();
    for (const obj of ATLAS) {
      const el = document.createElement("button");
      el.id = "pin-" + obj.id;
      el.className = "pin";
      el.dataset.kind = obj.kind;
      el.hidden = true;
      const dotEl = document.createElement("span"),
        name = document.createElement("span");
      dotEl.className = "seed";
      name.className = "pin-name";
      name.textContent = obj.id === "milkyway" ? "Galactic center" : obj.name.replace(/^The /, "");
      el.append(dotEl, name);
      el.setAttribute("aria-label", "Select " + obj.name);
      el.setAttribute("aria-haspopup", "dialog");
      el.setAttribute("aria-controls", "feature");
      el.setAttribute("aria-expanded", "false");
      el.setAttribute("aria-description", "Point to preview. Activate to keep the card open.");
      el.onpointerenter = (e) => {
        if (e.pointerType !== "touch" && !(e.buttons & 1)) onHover(obj, el);
      };
      el.onpointerleave = () => onLeave(el);
      el.onclick = (e) => onSelect(obj, el, e.detail === 0);
      fragment.append(el);
      pins.set(obj.id, el);
    }
    $("markers").append(fragment);
  }
  function updateMarkers(state, highlighted) {
    if (!state.labels || state.quiet) {
      if (!markersHidden) {
        for (const el of pins.values()) el.hidden = true;
        markersHidden = true;
      }
      return null;
    }
    markersHidden = false;
    const boxes = [],
      rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const featureEl = $("feature");
    const feature =
      featureEl.getAttribute("role") === "dialog" ? null : featureEl.getBoundingClientRect();
    const markerBottom = footer.getBoundingClientRect().top - 0.85 * rem;
    const labelLimit = clamp(Math.round(width * height / (rem * rem * 460)), 6, 24);
    let selectedAnchor = null;
    for (let i = -1; i < markerOrder.length; i++) {
      const obj = i < 0 ? highlighted : markerOrder[i];
      if (i >= 0 && obj === highlighted) continue;
      const el = pins.get(obj.id),
        p = positions.get(obj.id),
        active = obj === highlighted;
      let screen = visibility(state, p) ? project(p.local) : null;
      if (
        screen &&
        (screen.x < rem ||
          screen.x > width - rem ||
          screen.y < 4.8 * rem ||
          screen.y > markerBottom)
      )
        screen = null;
      const nearCard = screen && feature &&
        screen.y > feature.top - 0.85 * rem && screen.y < feature.bottom + 0.85 * rem;
      if (nearCard && screen.x > feature.left - rem && screen.x < feature.right + rem)
        screen = null;
      if (el.hidden !== !screen) el.hidden = !screen;
      if (screen) {
        const nameWidth = (obj.id === "milkyway" ? 14 : obj.name.length) * 0.45 * rem;
        const wide = active && screen.x + nameWidth + 3.6 * rem <= width - 0.6 * rem;
        const r = (wide ? 0.825 : 0.5) * rem;
        const w = nameWidth + (wide ? 3.6 : 1.2) * rem;
        const label = (active || boxes.length < labelLimit) && screen.x + w <= width - 0.4 * rem &&
          !(nearCard && screen.x < feature.right && screen.x + w > feature.left) &&
          !boxes.some((b) => screen.x < b.x + b.w && screen.x + w > b.x && Math.abs(screen.y - b.y) < 1.6 * rem);
        el.classList.toggle("active", active);
        el.classList.toggle("wide", wide);
        el.classList.toggle("point", !label);
        if (active) selectedAnchor = screen;
        el.style.transform =
          "translate(" +
          Math.round((screen.x - r) * 10) / 10 +
          "px," +
          Math.round((screen.y - 0.85 * rem) * 10) / 10 +
          "px)";
        if (label) boxes.push({ x: screen.x, y: screen.y, w });
      }
    }
    return selectedAnchor;
  }
  const radii = {
    sun: 695700,
    moon: 1737,
    mercury: 2440,
    venus: 6052,
    mars: 3390,
    jupiter: 69911,
    saturn: 58232,
    uranus: 25362,
    neptune: 24622,
  };
  function drawBodies(state, lines) {
    const sun = positions.get("sun").local;
    for (const obj of bodies) {
      const p = positions.get(obj.id),
        s = project(p.local);
      if (!s || !visibility(state, p)) continue;
      const opacity =
        obj.id === "sun" ? 1 : obj.id === "moon" ? 1 - daylight * 0.54 : Math.pow(1 - daylight, 2);
      if (!opacity) continue;
      const angular = Math.asin(Math.min(0.95, radii[obj.id] / (149597870.7 * p.distance)));
      const r = Math.max(
        obj.id === "uranus" || obj.id === "neptune" ? 0.95 : 1.65,
        (Math.tan(angular) * focal) / s.depth,
      );
      const halo = obj.id === "moon" ? r : Math.max(4.5, r * (obj.id === "sun" ? 3.2 : 2.4));
      if (s.x < -halo || s.x > width + halo || s.y < -halo || s.y > height + halo) continue;
      const warm =
        obj.id === "sun"
          ? "#fff5cb"
          : obj.id === "mars"
            ? "#f4a67c"
            : obj.id === "moon"
              ? "#d6dce2"
              : "#e8e1d4";
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = opacity;
      if (!lines) {
        const pad = Math.ceil(halo) + 2;
        bodyBounds.push([Math.floor(s.x) - pad, Math.floor(s.y) - pad, 2 * pad, 2 * pad]);
      }
      if (obj.id !== "moon") {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, halo);
        g.addColorStop(0, warm + "b0");
        g.addColorStop(1, warm + "00");
        ctx.fillStyle = g;
        ctx.fillRect(-halo, -halo, halo * 2, halo * 2);
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = warm;
      ctx.fill();
      if (obj.id === "moon") {
        // Orient the bright limb toward the Sun projected on the lunar tangent plane.
        const along = dot(sun, p.local),
          tangent = sun.map((n, i) => n - along * p.local[i]);
        const tip = project(p.local.map((n, i) => n + tangent[i] * 0.002));
        if (tip) ctx.rotate(Math.atan2(tip.y - s.y, tip.x - s.x));
        ctx.beginPath();
        ctx.arc(0, 0, r, Math.PI / 2, Math.PI * 1.5);
        ctx.ellipse(
          0,
          0,
          Math.max(0.001, Math.abs(along) * r),
          r,
          0,
          -Math.PI / 2,
          Math.PI / 2,
          along < 0,
        );
        ctx.fillStyle = "#151b2b";
        ctx.fill();
      }
      ctx.restore();
    }
  }
  // A great-circle arc projects to a straight segment. Clip the chord before
  // projecting so a guide star below the horizon or behind the camera doesn't
  // remove the visible part of its constellation.
  function projectGuideSegment(a, b) {
    if (a.screen && b.screen) return [a.screen, b.screen];
    let start = 0, end = 1;
    for (const [u, v] of [[a.local[2], b.local[2]], [a.depth - 0.02, b.depth - 0.02]]) {
      if (u < 0 && v < 0) return null;
      if (u < 0) start = Math.max(start, u / (u - v));
      if (v < 0) end = Math.min(end, u / (u - v));
    }
    if (start >= end) return null;
    return [a.screen || project(blendVector(a.local, b.local, start)),
      b.screen || project(blendVector(a.local, b.local, end))];
  }
  function drawGuides(state, now, moving, highlighted) {
    const focus = highlighted.figure ? highlighted.id : null;
    if (!moving && focus === lastFigure && now - lastLines < 80) return;
    lastFigure = focus;
    lastLines = now;
    visibleSegments = [];
    const lines = state.lines && !state.quiet && (daylight < 1 || focus !== null);
    // With the guides off only planets, the Sun and Moon can leave pixels behind.
    if (lines || hadLines) ctx.clearRect(0, 0, width, height);
    else for (const rect of bodyBounds) ctx.clearRect(...rect);
    bodyBounds.length = 0;
    hadLines = lines;
    if (lines) {
      for (const group of lineGroups) {
        const nodes = group.nodes.map(({ local }) => {
          const depth = dot(local, forward);
          return { local, depth, screen: local[2] >= 0 && depth >= 0.02 ? project(local) : null };
        });
        ctx.beginPath();
        for (const path of group.paths) {
          for (let i = 1; i < path.length; i++) {
            const segment = projectGuideSegment(nodes[path[i - 1]], nodes[path[i]]);
            if (!segment) continue;
            const [a, b] = segment;
            if (Math.min(a.x, b.x) > width || Math.max(a.x, b.x) < 0 ||
                Math.min(a.y, b.y) > height || Math.max(a.y, b.y) < 0) continue;
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            visibleSegments.push({ a, b, object: group.object });
          }
        }
        const bright = group.object.id === focus;
        ctx.lineWidth = bright ? 1.7 : clamp(width / 2100, 0.7, 1.2);
        ctx.strokeStyle = bright ? "rgba(163,218,222,0.82)" : "rgba(181,199,226," + (0.28 * (1 - daylight)).toFixed(3) + ")";
        ctx.stroke();
      }
    }
    drawBodies(state, lines);
    const hidden = !lines && !bodyBounds.length;
    if (ctx.canvas.hidden !== hidden) ctx.canvas.hidden = hidden;
  }
  function constellationAt(state, x, y) {
    if (!visibleSegments.length || !state.labels || !state.lines || state.quiet || state.study || daylight > 0.98 ||
        !visibility(state, vectorHoriz(ray(x, y)))) return null;
    let match = null, nearest = 36;
    for (const { a, b, object } of visibleSegments) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const distance = (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
      if (distance < nearest) { match = object; nearest = distance; }
    }
    return match;
  }
  function drawCompass(az) {
    const c = $("compass"),
      w = c.width / nativeScale,
      h = c.height / nativeScale;
    if (!w || !h) return;
    compass.setTransform(nativeScale, 0, 0, nativeScale, 0, 0);
    compass.clearRect(0, 0, w, h);
    compass.lineWidth = 0.9;
    compass.strokeStyle = "#d5d2c9aa";
    compass.beginPath();
    for (let a = Math.ceil((az - 37) / 2.5) * 2.5; a <= az + 37; a += 2.5) {
      const x = w / 2 + ((a - az) * w) / 74,
        major = Math.abs(a % 10) < 0.01;
      compass.moveTo(x, h * 0.49);
      compass.lineTo(x, major ? h * 0.95 : h * 0.68);
    }
    compass.stroke();
    compass.fillStyle = "#e5c793";
    compass.beginPath();
    compass.moveTo(w / 2 - 3, 0);
    compass.lineTo(w / 2 + 3, 0);
    compass.lineTo(w / 2, 5);
    compass.fill();
    $("bearingText").textContent = names[Math.round(wrap(az) / 45) % 8];
    $("degreeText").textContent = String(Math.round(wrap(az)) % 360).padStart(3, "0") + "°";
  }
  function paint(state, now, moving, highlighted = state.selected) {
    updatePositions(state);
    setCamera(state);
    const f = focal.toFixed(3) + "px";
    if ($("skyWindow").style.perspective !== f) {
      $("skyWindow").style.perspective = f;
      $("groundWindow").style.perspective = f;
    }
    transform($("skyCube"), frame);
    transform($("groundCube"), horizonFrame);
    horizonY = height / 2 + focal * Math.tan(state.alt * RAD);
    const sun = positions.get("sun"),
      k = clamp((sun.alt + 14) / 20, 0, 1);
    daylight = state.atmosphere ? k * k * (3 - 2 * k) : 0;
    const landscape = state.terrain && state.site.horizon ? state.site.id : "";
    const envKey = [landscape, Math.round(horizonY), Math.round(daylight * 100)].join("/");
    if (envKey !== terrainKey) {
      terrainKey = envKey;
      $("daylight").style.opacity = (daylight * 0.97).toFixed(3);
      $("daylight").style.background =
        "linear-gradient(180deg,#38648c 0%,#87a8b9 " +
        Math.max(15, clamp((horizonY / height) * 100, 0, 110) - 7) +
        "%,#d9b39b 100%)";
      if (requestedLandscape !== landscape) setLandscape(landscape);
      $("groundWindow").style.filter =
        daylight > 0.01 ? "brightness(" + (1 + daylight * 0.92).toFixed(2) + ")" : "none";
      $("flatGround").style.background =
        "linear-gradient(to bottom, transparent " +
        (horizonY - 88) +
        "px,rgba(93,102,132,.42) " +
        (horizonY - 1) +
        "px,#273042 " +
        horizonY +
        "px,#101724 " +
        (horizonY + 160) +
        "px)";
    }
    textureQuality(state, now);
    drawGuides(state, now, moving, highlighted);
    const selectedAnchor = updateMarkers(state, highlighted);
    const s = state.az.toFixed(1) + "/" + width + "/" + state.quiet;
    if (s !== sceneStamp) {
      sceneStamp = s;
      drawCompass(state.az);
    }
    return selectedAnchor;
  }
  return {
    RAD,
    clamp,
    wrap,
    ray,
    vectorHoriz,
    positions,
    visibility,
    constellationAt,
    atTime,
    updatePositions,
    makeMarkers,
    paint,
    size,
    setCamera,
    baseFov: BASE_FOV,
    getFocal: () => focal,
    invalidate() {
      lastQuality = 0;
      lastLines = -Infinity;
      lastMatrixMS = NaN;
      sceneStamp = "";
    },
  };
})();
