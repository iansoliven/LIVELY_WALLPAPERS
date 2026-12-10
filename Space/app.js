"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const icon = (name) => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const DAY = 86400000,
    INTRO = Date.UTC(2026, 7, 13, 3, 10);
  function site(id, name, lat, lon, elev, zone, basin = false) {
    return {
      id,
      name,
      lat,
      lon,
      elev,
      zone,
      basin,
      observer: new Astronomy.Observer(lat, lon, elev),
    };
  }
  const sites = [
    site("bend", "Big Bend, Texas", 29.2724, -103.3023, 1628, "America/Chicago", true),
    site("chicago", "Chicago, Illinois", 41.8781, -87.6298, 181, "America/Chicago"),
    site("hawaii", "Maunakea, Hawaiʻi", 19.8206, -155.4681, 4205, "Pacific/Honolulu"),
    site("paranal", "Paranal, Chile", -24.627, -70.404, 2635, "America/Santiago"),
    site("greenwich", "Greenwich, England", 51.4779, -0.0015, 46, "Europe/London"),
    site("sydney", "Sydney, Australia", -33.8688, 151.2093, 58, "Australia/Sydney"),
  ];
  const speeds = [
    { v: 1, short: "1×", label: "Real time" },
    { v: 60, short: "60×", label: "1 minute / sec" },
    { v: 600, short: "600×", label: "10 minutes / sec" },
    { v: 3600, short: "3,600×", label: "1 hour / sec" },
    { v: "season", short: "1 d/s", label: "Season sweep" },
  ];
  const taskbarClearances = ["auto", 0, 48, 64, 96, 128];
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("sidereal-preferences-v1") || "{}") || {};
  } catch {}
  const state = {
    ms: INTRO,
    site: sites[0],
    az: 155,
    alt: 27,
    zoom: 1,
    selected: ATLAS[0],
    playing: true,
    speed: 60,
    realtime: false,
    lines: saved.lines ?? true,
    labels: saved.labels ?? true,
    terrain: saved.terrain ?? true,
    atmosphere: saved.atmosphere ?? true,
    fade: saved.fade ?? true,
    quality: ["auto", "high", "light"].includes(saved.quality) ? saved.quality : "auto",
    taskbarClearance: taskbarClearances.includes(saved.taskbarClearance)
      ? saved.taskbarClearance
      : "auto",
    study: false,
    quiet: false,
    tracking: false,
  };
  let panel = "",
    filter = "All",
    search = "",
    slew = null,
    quietReason = "",
    livelyHost = Boolean(window.chrome?.webview),
    nativePaused = false,
    frame = 0,
    lastTick = 0,
    lastPaint = 0,
    lastHud = -Infinity;
  let fps = 30,
    seasonRemainder = 0,
    toastTimer,
    idleTimer,
    panelOpener = null,
    siteFormats = null,
    customSite = null;
  let lastFeatureVisibility = null;
  const hexNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  function displayPrefs() {
    try {
      localStorage.setItem(
        "sidereal-preferences-v1",
        JSON.stringify(
          Object.fromEntries(
            ["lines", "labels", "terrain", "atmosphere", "fade", "quality", "taskbarClearance"].map(
              (k) => [k, state[k]],
            ),
          ),
        ),
      );
    } catch {}
  }
  function schedule() {
    if (!frame && !document.hidden && !nativePaused) frame = requestAnimationFrame(run);
  }
  function redraw() {
    lastHud = -Infinity;
    lastPaint = -Infinity;
    Sky.invalidate();
    schedule();
  }
  function toast(msg) {
    $("toast").textContent = msg;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3300);
  }
  function speed() {
    return speeds.find((s) => s.v === state.speed) || speeds[1];
  }
  function setSpeed(value) {
    state.speed = value;
    state.playing = true;
    state.realtime = false;
    seasonRemainder = 0;
    lastTick = 0;
    if (panel === "time") timePanel();
    redraw();
  }
  function setTime(ms) {
    if (!Number.isFinite(ms)) return;
    state.ms = ms;
    state.realtime = false;
    lastTick = 0;
    seasonRemainder = 0;
    redraw();
  }
  function liveTime() {
    setTime(Date.now());
    state.speed = 1;
    state.playing = true;
    state.realtime = true;
    closePanel();
    toast("Following the current sky");
    redraw();
  }
  function togglePlay() {
    state.playing = !state.playing;
    if (!state.playing) state.realtime = false;
    lastTick = 0;
    if (panel === "time") timePanel();
    redraw();
  }
  function setQuiet(mode) {
    quietReason = mode;
    state.quiet = Boolean(mode);
    $("atlas").classList.toggle("quiet", state.quiet);
    $("atlas").classList.toggle("idle-quiet", mode === "idle");
    $("revealBtn").hidden = !state.quiet;
    if (state.quiet && panel) closePanel();
    if (state.quiet && document.activeElement?.closest(".chrome")) document.activeElement.blur();
    redraw();
  }
  function activity() {
    if (quietReason === "idle") setQuiet("");
    clearTimeout(idleTimer);
    if (state.fade && !state.quiet && !panel && !state.study)
      idleTimer = setTimeout(() => {
        if (!panel && !state.study && !document.hidden) setQuiet("idle");
      }, 60000);
  }
  function astronomicalTime() {
    if (!siteFormats)
      siteFormats = {
        date: new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
          timeZone: state.site.zone,
        }),
        time: new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone: state.site.zone,
        }),
        zone: new Intl.DateTimeFormat("en-US", {
          timeZoneName: "short",
          timeZone: state.site.zone,
        }),
      };
    const d = new Date(state.ms);
    const zone =
      siteFormats.zone.formatToParts(d).find((v) => v.type === "timeZoneName")?.value || "UTC";
    return { date: siteFormats.date.format(d), time: siteFormats.time.format(d) + " " + zone };
  }
  function setObjectTitle(el, obj) {
    el.replaceChildren();
    if (obj.id === "milkyway") {
      el.append("The ");
      const e = document.createElement("em");
      e.textContent = "Milky Way";
      el.append(e);
    } else if (obj.kind === "Galaxy" && obj.name.endsWith(" Galaxy")) {
      el.append(obj.name.replace(" Galaxy", " "));
      const e = document.createElement("em");
      e.textContent = "Galaxy";
      el.append(e);
    } else el.textContent = obj.name;
  }
  function selectObject(obj) {
    clearTimeout(toastTimer);
    $("toast").classList.remove("show");
    state.selected = obj;
    state.tracking = false;
    slew = null;
    lastFeatureVisibility = null;
    setObjectTitle($("featureName"), obj);
    $("featureIntro").textContent = obj.intro;
    $("kindLabel").textContent = obj.kind;
    $("featureCode").textContent = obj.code;
    $("findBtn").lastElementChild.textContent = "Locate";
    redraw();
  }
  function distanceText(obj) {
    const p = Sky.positions.get(obj.id);
    if (!obj.body || !p?.distance) return obj.distance || "";
    if (obj.id === "moon")
      return Math.round(p.distance * 149597870.7).toLocaleString("en-US") + " km";
    const au = p.distance,
      mins = au * 8.316746;
    return (
      hexNumber.format(au) +
      " AU · " +
      (mins > 100 ? (mins / 60).toFixed(1) + " light-hours" : mins.toFixed(1) + " light-min")
    );
  }
  function visibilityText(obj) {
    const p = Sky.positions.get(obj.id);
    if (!p) return "";
    const sign = p.alt >= 0 ? "+" : "−",
      e = sign + Math.abs(p.alt).toFixed(1) + "°";
    return (
      e +
      " · " +
      (Sky.visibility(state, p) ? "Above horizon" : p.alt < 0 ? "Below horizon" : "Behind terrain")
    );
  }
  function refreshStudyFacts() {
    const obj = state.selected;
    const facts = [
      [obj.id === "milkyway" ? "To galactic center" : "Distance from Earth", distanceText(obj)],
      ...obj.facts,
      ["Local altitude", visibilityText(obj)],
    ];
    const dl = $("studyFacts");
    for (let i = 0; i < facts.length; i++) {
      let row = dl.children[i];
      if (!row) {
        row = document.createElement("div");
        row.append(document.createElement("dt"), document.createElement("dd"));
        dl.append(row);
      }
      row.firstChild.textContent = facts[i][0];
      row.lastChild.textContent = facts[i][1];
    }
  }
  function openStudy(obj) {
    if (panel) closePanel(false);
    if (state.quiet) setQuiet("");
    selectObject(obj);
    state.study = true;
    clearTimeout(idleTimer);
    $("atlas").classList.add("studying");
    $("study").hidden = false;
    $("studyCategory").textContent = obj.kind + "  /  " + obj.code;
    setObjectTitle($("studyName"), obj);
    $("studyIntro").textContent = obj.intro;
    $("studyNote").textContent = obj.note;
    $("studyDetail").textContent = obj.detail;
    $("plateCaption").textContent = obj.caption;
    Sky.updatePositions(state);
    refreshStudyFacts();
    ObjectStudy.open(obj);
    $("dragHint").textContent = ObjectStudy.isPlate() ? "Drag to pan" : "Drag to rotate";
    $("backSky").focus({ preventScroll: true });
    redraw();
  }
  function backToSky() {
    state.study = false;
    $("study").hidden = true;
    $("atlas").classList.remove("studying");
    ObjectStudy.close();
    $("dragHint").textContent = "Drag to look";
    $("closerBtn").focus({ preventScroll: true });
    redraw();
    activity();
  }
  function locate(track = true, silent = false) {
    Sky.updatePositions(state);
    const p = Sky.positions.get(state.selected.id);
    if (!p) return;
    if (!Sky.visibility(state, p)) {
      if (!silent) toast(visibilityText(state.selected));
      state.tracking = false;
      redraw();
      return;
    }
    const targetAz = state.az + (((p.az - state.az + 540) % 360) - 180);
    slew = { start: performance.now(), a: state.az, b: state.alt, toA: targetAz, toB: p.alt };
    state.tracking = track;
    $("findBtn").lastElementChild.textContent = track ? "Tracking" : "Locate";
    redraw();
  }
  function detach() {
    state.tracking = false;
    slew = null;
    $("findBtn").lastElementChild.textContent = "Locate";
  }
  function atHighest() {
    const obj = state.selected;
    let best = null;
    for (let i = 0; i <= 96; i++) {
      const ms = state.ms + (i * DAY) / 96,
        p = Sky.atTime(obj, ms, state.site);
      if (Sky.visibility(state, p) && (!best || best.alt < p.alt)) best = { ms, alt: p.alt };
    }
    if (!best) {
      openPanel("site", $("siteBtn"));
      toast("This object stays below the horizon here. Choose another site.");
      return;
    }
    setTime(best.ms);
    Sky.updatePositions(state);
    locate();
    toast("Moved to the object's high point in the next 24 hours");
  }
  function setSite(s) {
    state.site = s;
    siteFormats = null;
    lastFeatureVisibility = null;
    detach();
    closePanel();
    Sky.invalidate();
    Sky.updatePositions(state);
    toast(s.name);
    redraw();
  }
  function updateHUD() {
    const t = astronomicalTime();
    $("dateText").textContent = t.date;
    $("timeText").textContent = t.time;
    $("siteText").textContent = state.site.name;
    $("speedBtn").textContent = speed().short;
    $("playBtn").setAttribute("aria-label", state.playing ? "Pause time" : "Resume time");
    $("playBtn").title = state.playing ? "Pause time" : "Resume time";
    $("playBtn")
      .querySelector("use")
      .setAttribute("href", state.playing ? "#i-pause" : "#i-play");
    const z = state.study ? ObjectStudy.zoomValue : state.zoom;
    $("zoomReset").textContent = z.toFixed(1) + "×";
    $("zoomOut").disabled = z <= (state.study ? 0.65 : 0.7) + 0.001;
    $("zoomIn").disabled = z >= (state.study ? 6 : 40) - 0.001;
    const p = Sky.positions.get(state.selected.id);
    if (p) {
      const status = Sky.visibility(state, p)
        ? "visible"
        : p.alt < 0
          ? "Below the horizon"
          : "Behind the ridgeline";
      if (status !== lastFeatureVisibility) {
        lastFeatureVisibility = status;
        $("transitBtn").hidden = status === "visible";
        $("transitBtn").textContent = status + " · Find a viewing time";
      }
    }
    if (state.study) {
      refreshStudyFacts();
      $("dragHint").textContent = ObjectStudy.isPlate() ? "Drag to pan" : "Drag to rotate";
      $("plateCaption").textContent = ObjectStudy.caption();
    }
    if (panel === "catalog") updateListAltitudes();
  }
  function run(now) {
    frame = 0;
    if (nativePaused || document.hidden) return;
    if (lastTick && state.playing) {
      const elapsed = Math.min(now - lastTick, 1800);
      if (state.realtime) state.ms = Date.now();
      else if (state.speed === "season") {
        seasonRemainder += elapsed;
        const days = Math.floor(seasonRemainder / 1000);
        state.ms += days * DAY;
        seasonRemainder -= days * 1000;
      } else state.ms += elapsed * state.speed;
    }
    lastTick = now;
    if (now - lastPaint >= 1000 / fps - 1 || (!state.playing && !slew)) {
      lastPaint = now;
      Sky.updatePositions(state);
      if (slew) {
        const t = Sky.clamp((now - slew.start) / 650, 0, 1),
          v = 1 - (1 - t) ** 3;
        state.az = Sky.wrap(slew.a + (slew.toA - slew.a) * v);
        state.alt = slew.b + (slew.toB - slew.b) * v;
        if (t === 1) slew = null;
      } else if (state.tracking) {
        const p = Sky.positions.get(state.selected.id);
        state.az = p.az;
        state.alt = Sky.clamp(p.alt, -5, 89.8);
      }
      if (state.study) ObjectStudy.draw(now, state.playing);
      else Sky.paint(state, now, Boolean(slew) || pointers.size > 0);
      if (now - lastHud > 230) {
        updateHUD();
        lastHud = now;
      }
    }
    if (state.playing || slew) schedule();
  }

  const panelNames = {
    catalog: "Object catalog",
    settings: "Sky settings",
    time: "Simulation time",
    site: "Observing site",
  };
  const panelButtons = {
    catalog: "catalogBtn",
    settings: "settingsBtn",
    time: "timeBtn",
    site: "siteBtn",
  };
  function closePanel(restore = true) {
    if (!panel) return;
    $(panelButtons[panel]).setAttribute("aria-expanded", "false");
    panel = "";
    $("panel").hidden = true;
    if (restore && panelOpener?.isConnected) panelOpener.focus({ preventScroll: true });
    panelOpener = null;
    activity();
  }
  function openPanel(which, opener) {
    if (panel === which) {
      closePanel();
      return;
    }
    closePanel(false);
    panel = which;
    panelOpener = opener;
    clearTimeout(idleTimer);
    if (state.quiet) setQuiet("");
    $(panelButtons[which]).setAttribute("aria-expanded", "true");
    $("panel").hidden = false;
    $("panel").classList.toggle("bottom-panel", which === "time" || which === "site");
    $("panelTitle").textContent = panelNames[which];
    $("panelBody").scrollTop = 0;
    if (which === "catalog") {
      filter = "All";
      search = "";
      catalogPanel();
    }
    if (which === "settings") settingsPanel();
    if (which === "time") timePanel();
    if (which === "site") sitePanel();
    $("panel").focus({ preventScroll: true });
  }
  function btn(cls, text, fn) {
    const b = document.createElement("button");
    b.className = cls;
    b.textContent = text;
    b.onclick = fn;
    return b;
  }
  function heading(text) {
    const e = document.createElement("h3");
    e.className = "group-title";
    e.textContent = text;
    return e;
  }
  function para(text) {
    const e = document.createElement("p");
    e.className = "panel-copy";
    e.textContent = text;
    return e;
  }
  function action(text, symbol, fn) {
    const b = btn("panel-action", "", fn);
    b.innerHTML = icon(symbol);
    b.append(text);
    return b;
  }
  function catalogPanel() {
    const b = $("panelBody");
    b.innerHTML =
      '<label class="searchbox">' +
      icon("search") +
      '<input type="search" aria-label="Search objects" placeholder="Search name or designation"></label><div class="filters" aria-label="Object types"></div><div id="results"></div>';
    const input = b.querySelector("input");
    input.value = search;
    input.oninput = () => {
      search = input.value;
      renderResults();
    };
    const filters = b.querySelector(".filters");
    for (const key of ["All", "Solar system", "Stars", "Galaxies"]) {
      const button = btn("", key, () => {
        filter = key;
        for (const x of filters.children) x.setAttribute("aria-pressed", x === button);
        renderResults();
      });
      button.setAttribute("aria-pressed", key === filter);
      filters.append(button);
    }
    renderResults();
  }
  function renderResults() {
    const results = $("results");
    results.replaceChildren();
    const q = search.trim().toLowerCase().replace(/\s+/g, "");
    for (const o of ATLAS) {
      if (
        (filter === "Solar system" && !o.body) ||
        (filter === "Stars" && o.kind !== "Star") ||
        (filter === "Galaxies" && o.kind !== "Galaxy")
      )
        continue;
      if (q && !(o.name + o.code + o.kind + o.region).toLowerCase().replace(/\s+/g, "").includes(q))
        continue;
      const b = btn("list-row", "", () => {
        selectObject(o);
        Sky.updatePositions(state);
        const p = Sky.positions.get(o.id);
        if (Sky.visibility(state, p)) {
          state.az = p.az;
          state.alt = p.alt;
          state.zoom = 1;
        }
        openStudy(o);
      });
      b.dataset.object = o.id;
      b.title = "Explore " + o.name;
      if (o.body || o.kind === "Galaxy") {
        const im = new Image();
        im.alt = "";
        im.src = "assets/thumbs/" + o.plate + (o.kind === "Galaxy" ? ".jpg" : ".webp");
        b.append(im);
      } else {
        const t = document.createElement("span");
        t.className = "star-thumb";
        t.style.setProperty("--c", o.tint);
        t.innerHTML = icon("star");
        b.append(t);
      }
      const text = document.createElement("span"),
        n = document.createElement("strong"),
        c = document.createElement("small");
      n.textContent = o.name;
      c.textContent = o.kind + " · " + o.code;
      text.append(n, c);
      b.append(text);
      const alt = document.createElement("span");
      alt.className = "altitude";
      b.append(alt);
      results.append(b);
    }
    if (!results.children.length)
      results.append(para("No matching objects. Try a name like Saturn, Vega or M31."));
    updateListAltitudes();
  }
  function updateListAltitudes() {
    for (const b of document.querySelectorAll("#results .list-row")) {
      const p = Sky.positions.get(b.dataset.object);
      if (!p) continue;
      const el = b.lastElementChild,
        visible = Sky.visibility(state, p);
      el.classList.toggle("down", !visible);
      el.textContent = (visible ? "↗ " : "↘ ") + Math.abs(p.alt).toFixed(0) + "°";
      el.title = visibilityText(ATLAS.find((o) => o.id === b.dataset.object));
      el.setAttribute("aria-label", el.title);
    }
  }
  function toggleRow(text, note, key) {
    const l = document.createElement("label");
    l.className = "setting-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = state[key];
    const words = document.createElement("span");
    words.className = "row-label";
    const title = document.createElement("b"),
      desc = document.createElement("small");
    title.textContent = text;
    desc.textContent = note;
    words.append(title, desc);
    box.onchange = () => {
      state[key] = box.checked;
      displayPrefs();
      redraw();
      activity();
    };
    l.append(words, box);
    return l;
  }
  function preferenceChoices(title, key, options) {
    const group = document.createElement("div");
    group.className = "choices";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", title);
    for (const [value, text] of options) {
      const selected = state[key] === value;
      const button = btn("choice" + (selected ? " active" : ""), text, () => {
        state[key] = value;
        for (const choice of group.children) {
          choice.classList.toggle("active", choice === button);
          choice.setAttribute("aria-pressed", String(choice === button));
        }
        displayPrefs();
        updateTaskbarInset();
        redraw();
      });
      button.setAttribute("aria-pressed", String(selected));
      group.append(button);
    }
    return group;
  }
  function settingsPanel() {
    const body = $("panelBody");
    body.replaceChildren(
      toggleRow("Object labels", "Names and selection markers in the sky.", "labels"),
      toggleRow("Constellation lines", "Connect the stars into familiar figures.", "lines"),
      toggleRow("Mountain horizon", "Show Big Bend’s measured ridgeline at that site.", "terrain"),
      toggleRow("Daylight", "Let the Sun brighten the sky as it rises.", "atmosphere"),
      toggleRow("Fade idle controls", "Move the pointer to restore them after one minute.", "fade"),
      heading("Taskbar clearance"),
      preferenceChoices(
        "Taskbar clearance",
        "taskbarClearance",
        taskbarClearances.map((value) => [value, value === "auto" ? "Auto-detect" : value + " px"]),
      ),
      heading("Sky detail"),
      preferenceChoices("Sky detail", "quality", [
        ["auto", "Automatic"],
        ["high", "Full detail"],
        ["light", "Lightweight"],
      ]),
      para("Automatic loads the 4K sky faces for high-resolution displays and close views."),
    );
    const credits = document.createElement("details");
    credits.innerHTML = "<summary>Sky data and image credits</summary>";
    credits.append(
      para(
        "Sky photography by ESO / S. Brunier, with NASA Goddard’s Deep Star Maps. Astronomy Engine calculates the positions of the Sun, Moon and planets for the observing site.",
      ),
      para(
        "Big Bend relief uses U.S. Geological Survey elevation data via Mapzen. Other sites use a level horizon. Galaxy close-ups come from ESO, NASA, ESA and their mission teams. Planet maps are by Solar System Scope. Full credits accompany the wallpaper.",
      ),
    );
    body.append(credits);
  }
  function timePanel() {
    const body = $("panelBody");
    body.replaceChildren(heading("Time flow"));
    const choices = document.createElement("div");
    choices.className = "choices";
    for (const s of speeds) {
      const b = btn("choice" + (state.speed === s.v ? " active" : ""), s.label, () =>
        setSpeed(s.v),
      );
      b.setAttribute("aria-pressed", state.speed === s.v);
      choices.append(b);
    }
    body.append(
      choices,
      para(
        state.speed === "season"
          ? "Season sweep advances one calendar day each second at the same UTC hour. Watch the stars shift west as Earth orbits the Sun."
          : "Accelerate the clock to watch Earth carry the sky past your horizon. Season sweep compares the sky at the same UTC hour on successive days.",
      ),
      action("Use current time", "clock", liveTime),
      action("Return to the summer Milky Way", "star", startScene),
      heading("Set a date and time · UTC"),
    );
    const form = document.createElement("form");
    form.className = "input-row";
    const input = document.createElement("input");
    input.type = "datetime-local";
    input.required = true;
    input.setAttribute("aria-label", "Simulation date and time in UTC");
    input.value = new Date(state.ms).toISOString().slice(0, 16);
    const apply = btn("choice", "Set", null);
    apply.type = "submit";
    form.append(input, apply);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      setTime(Date.parse(input.value + "Z"));
      closePanel();
      toast("Simulation time updated");
    };
    body.append(form);
  }
  function sitePanel() {
    const body = $("panelBody");
    body.replaceChildren();
    for (const s of [...sites, ...(customSite ? [customSite] : [])]) {
      const b = btn("site-row", "", () => setSite(s)),
        words = document.createElement("span");
      const n = document.createElement("strong"),
        c = document.createElement("small");
      n.textContent = s.name;
      c.textContent =
        Math.abs(s.lat).toFixed(2) +
        "° " +
        (s.lat < 0 ? "S" : "N") +
        "  ·  " +
        Math.abs(s.lon).toFixed(2) +
        "° " +
        (s.lon < 0 ? "W" : "E");
      words.append(n, c);
      b.append(words);
      if (s === state.site) {
        const active = document.createElement("b");
        active.className = "current";
        active.textContent = "Selected";
        b.append(active);
      }
      body.append(b);
    }
    const details = document.createElement("details");
    details.innerHTML =
      '<summary>Enter coordinates</summary><form class="input-row"><label>Latitude<input aria-label="Latitude" required type="number" min="-90" max="90" step="any" placeholder="29.27"></label><label>Longitude<input aria-label="Longitude" required type="number" min="-180" max="180" step="any" placeholder="−103.30"></label><button class="choice">Apply</button></form>';
    details.append(
      para("Use negative values for south and west. Custom sites display time in UTC."),
    );
    details.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const fields = details.querySelectorAll("input"),
        lat = fields[0].valueAsNumber,
        lon = fields[1].valueAsNumber;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      customSite = site("custom-" + lat + "," + lon, "Custom site", lat, lon, 0, "UTC");
      setSite(customSite);
    };
    body.append(details);
  }
  function startScene() {
    if (panel) closePanel();
    if (state.study) backToSky();
    setTime(INTRO);
    state.site = sites[0];
    siteFormats = null;
    state.az = 155;
    state.alt = 27;
    state.zoom = 1;
    state.speed = 60;
    state.playing = true;
    selectObject(ATLAS[0]);
    Sky.invalidate();
    redraw();
  }
  function zoom(factor, anchor) {
    if (state.study) {
      ObjectStudy.zoom(ObjectStudy.zoomValue * factor);
      redraw();
      return;
    }
    const old = state.zoom,
      value = Sky.clamp(old * factor, 0.7, 40);
    if (value === old) return;
    if (anchor && !state.tracking) {
      Sky.setCamera(state);
      const before = Sky.vectorHoriz(Sky.ray(anchor.x, anchor.y));
      state.zoom = value;
      Sky.setCamera(state);
      const after = Sky.vectorHoriz(Sky.ray(anchor.x, anchor.y));
      state.az = Sky.wrap(state.az + (((before.az - after.az + 540) % 360) - 180));
      state.alt = Sky.clamp(state.alt + before.alt - after.alt, -8, 89.8);
    } else state.zoom = value;
    redraw();
  }
  function resetZoom() {
    if (state.study) ObjectStudy.reset();
    else state.zoom = 1;
    redraw();
  }
  const pointers = new Map();
  let pinch = 0;
  function bindSurface(el, study) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      activity();
      if (panel) {
        closePanel(false);
        return;
      }
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      if (!study) detach();
    });
    el.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      const x = e.clientX,
        y = e.clientY;
      pointers.set(e.pointerId, { x, y });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()],
          d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 2 && d > 2) zoom(d / pinch, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        pinch = d;
        return;
      }
      if (study) ObjectStudy.drag(x - prev.x, y - prev.y);
      else {
        const deg = 180 / Math.PI / Sky.getFocal();
        state.az = Sky.wrap(
          state.az - ((x - prev.x) * deg) / Math.max(0.24, Math.cos(state.alt * Sky.RAD)),
        );
        state.alt = Sky.clamp(state.alt + (y - prev.y) * deg, -8, 89.8);
      }
      redraw();
    });
    function release(e) {
      pointers.delete(e.pointerId);
      pinch = 0;
    }
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        activity();
        zoom(Math.exp(-Sky.clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -450, 450) * 0.00165), {
          x: e.clientX,
          y: e.clientY,
        });
      },
      { passive: false },
    );
  }
  Sky.makeMarkers((obj) => {
    if (panel) closePanel(false);
    selectObject(obj);
  }, openStudy);
  $("markers").addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-Sky.clamp(e.deltaY, -400, 400) * 0.00165), { x: e.clientX, y: e.clientY });
    },
    { passive: false },
  );
  bindSurface($("skyInput"), false);
  bindSurface($("studyStage"), true);
  $("catalogBtn").onclick = () => openPanel("catalog", $("catalogBtn"));
  $("settingsBtn").onclick = () => openPanel("settings", $("settingsBtn"));
  $("siteBtn").onclick = () => openPanel("site", $("siteBtn"));
  $("timeBtn").onclick = () => openPanel("time", $("timeBtn"));
  $("speedBtn").onclick = () => openPanel("time", $("speedBtn"));
  $("playBtn").onclick = togglePlay;
  $("zoomIn").onclick = () => zoom(1.45);
  $("zoomOut").onclick = () => zoom(1 / 1.45);
  $("zoomReset").onclick = resetZoom;
  $("closerBtn").onclick = () => openStudy(state.selected);
  $("findBtn").onclick = () => {
    if (state.tracking) {
      detach();
      redraw();
    } else locate();
  };
  $("backSky").onclick = backToSky;
  $("transitBtn").onclick = atHighest;
  $("closePanel").onclick = () => closePanel();
  $("hideBtn").onclick = () => setQuiet("manual");
  $("revealBtn").onclick = () => {
    setQuiet("");
    activity();
  };
  document.addEventListener("pointermove", activity, { passive: true });
  document.addEventListener("pointerdown", activity, { passive: true });
  document.addEventListener("focusin", activity);
  document.addEventListener("pointerdown", (e) => {
    if (
      panel &&
      !e.target.closest("#panel,.topbar,.footer") &&
      !e.target.closest("#skyInput,#studyStage")
    )
      closePanel(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    activity();
    if (e.key === "Escape") {
      if (panel) closePanel();
      else if (state.quiet) setQuiet("");
      else if (state.study) backToSky();
      else {
        detach();
        redraw();
      }
      return;
    }
    if (e.target.matches("input,select,textarea") || e.target.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (k === "h") {
      setQuiet(state.quiet ? "" : "manual");
      return;
    }
    if (k === "/") {
      e.preventDefault();
      if (panel !== "catalog") openPanel("catalog", $("catalogBtn"));
      $("panelBody").querySelector("input")?.focus();
      return;
    }
    if (panel) return;
    if (e.code === "Space" && !e.target.closest("button,summary")) {
      e.preventDefault();
      togglePlay();
    }
    if (k === "+" || k === "=") {
      e.preventDefault();
      zoom(1.45);
    }
    if (k === "-") {
      e.preventDefault();
      zoom(1 / 1.45);
    }
    if (k.startsWith("arrow")) {
      e.preventDefault();
      const x = k === "arrowleft" ? -1 : k === "arrowright" ? 1 : 0,
        y = k === "arrowup" ? 1 : k === "arrowdown" ? -1 : 0;
      if (state.study) ObjectStudy.drag(x * 22, -y * 22);
      else {
        detach();
        state.az = Sky.wrap(state.az + (x * 5) / state.zoom);
        state.alt = Sky.clamp(state.alt + (y * 5) / state.zoom, -8, 89.8);
      }
      redraw();
    }
  });
  function detectTaskbarHeight() {
    const { height, availHeight, availTop, width, availWidth } = window.screen;
    // A borderless wallpaper can have a different page zoom from the Windows desktop.
    const frameHeight =
      livelyHost && window.outerHeight >= height - 1 ? window.outerHeight : window.innerHeight;
    if (height <= 0 || frameHeight < height - 1) return 0;
    const pageScale = window.innerHeight / frameHeight;
    const reserved = height - availHeight;
    if (availHeight > 0 && reserved > 0) {
      // Both coordinates include the monitor's origin, which can be negative.
      const top = availTop - window.screenY;
      const topInset = top >= 0 && top <= reserved ? top : 0;
      return (reserved - topInset) * pageScale;
    }
    // Some wallpaper hosts report the whole monitor as available even with a visible taskbar.
    const sideDock = availWidth > 0 && availWidth < width;
    return livelyHost && !sideDock ? 48 * pageScale : 0;
  }
  function updateTaskbarInset() {
    const value = state.taskbarClearance === "auto" ? detectTaskbarHeight() : state.taskbarClearance;
    const pixels = Math.ceil(value) + "px";
    const style = document.documentElement.style;
    if (style.getPropertyValue("--taskbar-height") !== pixels) {
      style.setProperty("--taskbar-height", pixels);
      redraw();
    }
  }
  function resize() {
    updateTaskbarInset();
    Sky.size();
    redraw();
  }
  window.addEventListener("resize", resize);
  window.screen.addEventListener?.("change", updateTaskbarInset);
  window.addEventListener("focus", updateTaskbarInset);
  document.fonts?.ready.then(resize);
  document.addEventListener("visibilitychange", () => {
    lastTick = 0;
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    } else {
      updateTaskbarInset();
      redraw();
      activity();
    }
  });
  window.livelyWallpaperPlaybackChanged = (data) => {
    try {
      const value = typeof data === "string" ? JSON.parse(data) : data;
      nativePaused = Boolean(value?.IsPaused ?? value?.isPaused ?? value === true);
    } catch {
      return;
    }
    lastTick = 0;
    if (nativePaused) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else redraw();
  };
  window.livelyPropertyListener = (key, value) => {
    if (!livelyHost) {
      livelyHost = true;
      updateTaskbarInset();
    }
    switch (key) {
      case "labels":
      case "lines":
      case "terrain":
      case "atmosphere":
      case "fade":
        state[key] = value === true || value === 1 || value === "true";
        break;
      case "speed": {
        const s = speeds[Number(value)];
        if (s) setSpeed(s.v);
        break;
      }
      case "quality":
        state.quality = ["auto", "high", "light"][Number(value)] || "auto";
        break;
      case "fps":
        fps = [15, 30, 60][Number(value)] || 30;
        break;
      default:
        return;
    }
    if (panel === "settings") settingsPanel();
    activity();
    redraw();
  };
  selectObject(ATLAS[0]);
  updateTaskbarInset();
  Sky.size();
  Sky.updatePositions(state);
  updateHUD();
  redraw();
  activity();
})();
