"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const icon = (name) => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const DAY = 86400000,
    INTRO = Date.UTC(2026, 7, 13, 3, 10);
  function site(id, name, lat, lon, elev, zone, view = null) {
    return {
      id,
      name,
      lat,
      lon,
      elev,
      zone,
      view,
      horizon: SITE_HORIZONS[id],
      observer: new Astronomy.Observer(lat, lon, elev),
    };
  }
  const sites = [
    site("bend", "Big Bend, Texas", 29.2724, -103.3023, 1628, "America/Chicago", { az: 141, alt: 25 }),
    site("chicago", "Chicago, Illinois", 41.8781, -87.6298, 181, "America/Chicago", { az: 307, alt: 18 }),
    site("hawaii", "Maunakea, Hawaiʻi", 19.8206, -155.4681, 4205, "Pacific/Honolulu", { az: 255, alt: 17 }),
    site("paranal", "Paranal, Chile", -24.627, -70.404, 2635, "America/Santiago", { az: 198, alt: 19 }),
    site("greenwich", "Greenwich, England", 51.4779, -0.0015, 46, "Europe/London", { az: 350, alt: 16 }),
    site("sydney", "Sydney, Australia", -33.8688, 151.2093, 58, "Australia/Sydney", { az: 301, alt: 16 }),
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
    ...sites[0].view,
    zoom: 1,
    selected: ATLAS[0],
    playing: true,
    speed: 60,
    seasonFraction: 0,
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
    catalogPage = 0,
    slew = null,
    quietReason = "",
    livelyHost = Boolean(window.chrome?.webview),
    nativePaused = false,
    frame = 0,
    lastTick = 0,
    nextPaint = 0,
    viewChanged = true,
    lastHud = -Infinity;
  let fps = 60,
    toastTimer,
    idleTimer,
    panelOpener = null,
    siteFormats = null,
    customSite = null;
  let lastFeatureVisibility = null;
  let lastWorkAreaCheck = -Infinity;
  const feature = $("feature");
  let popup = null, dismissTimer;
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
    nextPaint = 0;
    viewChanged = true;
    Sky.invalidate();
    schedule();
  }
  function requestView() {
    viewChanged = true;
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
    state.seasonFraction = 0;
    lastTick = 0;
    if (panel === "time") timePanel();
    redraw();
  }
  function setTime(ms) {
    if (!Number.isFinite(ms)) return;
    state.ms = ms;
    state.realtime = false;
    lastTick = 0;
    state.seasonFraction = 0;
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
    if (state.quiet) closeObjectPopup(false);
    if (state.quiet && document.activeElement?.closest(".chrome")) document.activeElement.blur();
    redraw();
  }
  function activity() {
    if (quietReason === "idle") setQuiet("");
    checkDesktopWorkArea();
    clearTimeout(idleTimer);
    if (state.fade && !state.quiet && !panel && !state.study && !popup)
      idleTimer = setTimeout(() => {
        if (!panel && !state.study && !popup && !document.hidden) setQuiet("idle");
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
  function renderFeature(obj) {
    lastFeatureVisibility = null;
    setObjectTitle($("featureName"), obj);
    $("featureIntro").textContent = obj.intro;
    $("kindLabel").textContent = obj.kind;
    $("featureCode").textContent = obj.code;
    $("findBtn").lastElementChild.textContent =
      obj === state.selected && state.tracking ? "Tracking" : "Locate";
    updateFeatureVisibility(obj);
  }
  function selectObject(obj) {
    clearTimeout(toastTimer);
    $("toast").classList.remove("show");
    state.selected = obj;
    state.tracking = false;
    slew = null;
    renderFeature(obj);
    redraw();
  }
  function distanceText(obj) {
    if (obj.figure) return "≈" + obj.figure.span + "°";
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
      (Sky.visibility(state, p) ? "Above horizon" : p.alt < 0 ? "Below horizon" : "Behind landscape")
    );
  }
  function distanceLabel(obj) {
    if (obj.figure) return "Figure span";
    return obj.id === "milkyway" ? "To galactic center" : "Distance from Earth";
  }
  function altitudeLabel(obj) {
    return obj.figure ? "Marker altitude" : "Local altitude";
  }
  function refreshPopupFacts() {
    $("popupDistance").textContent = distanceText(popup.object);
    $("popupAltitude").textContent = visibilityText(popup.object);
  }
  function positionObjectPopup(anchor) {
    if (!popup) return;
    // Keep the last anchor while the pointer is on the card or the marker is out of view.
    if (anchor && popup.pinned && !popup.hovered && !popup.fromLine) popup.anchor = anchor;
    if (popup.hovered && popup.bounds) return;
    if (!popup.bounds) {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const edge = 0.75 * rem;
      const top = document.querySelector(".topbar").getBoundingClientRect().bottom;
      const bottom = document.querySelector(".footer").getBoundingClientRect().top - edge;
      feature.style.maxHeight = Math.max(0, bottom - top) + "px";
      popup.bounds = {
        edge, top, bottom,
        gap: 1.35 * rem,
        width: feature.offsetWidth,
        height: feature.offsetHeight,
        pinWidth: popup.pin.offsetWidth,
      };
    }
    const { edge, top, bottom, gap, width, height, pinWidth } = popup.bounds;
    const { x, y } = popup.anchor;
    let left = x - gap;
    let upper = y + gap;
    if (upper + height > bottom) {
      if (y - gap - height >= top) upper = y - gap - height;
      else {
        // On short displays leave the marker beside the card when space permits.
        left = x - gap - width >= edge ? x - gap - width : x + pinWidth + edge;
        upper = y - height / 2;
      }
    }
    left = Math.round(Sky.clamp(left, edge, innerWidth - edge - width));
    upper = Math.round(Sky.clamp(upper, top, bottom - height));
    feature.style.transform = "translate(" + left + "px," + upper + "px)";
  }
  function openObjectPopup(obj, pin, { pinned = false, keyboard = false, anchor, opener = pin, fromLine = false } = {}) {
    clearTimeout(dismissTimer);
    if (popup?.pin !== pin) {
      if (!anchor) {
        const seed = pin.firstElementChild.getBoundingClientRect();
        anchor = { x: seed.left + seed.width / 2, y: seed.top + seed.height / 2 };
      }
      popup?.pin.setAttribute("aria-expanded", "false");
      popup = { object: obj, pin, opener, anchor, pinned, hovered: false, fromLine };
      clearTimeout(idleTimer);
      feature.setAttribute("role", "dialog");
      pin.setAttribute("aria-expanded", "true");
      if (pinned && state.selected !== obj) selectObject(obj);
      else renderFeature(obj);
      $("featureThumb").replaceChildren(objectThumbnail(obj));
      $("popupDistanceLabel").textContent = distanceLabel(obj);
      $("popupAltitudeLabel").textContent = altitudeLabel(obj);
      refreshPopupFacts();
      feature.scrollTop = 0;
      positionObjectPopup();
      requestView();
    } else if (pinned) pinObjectPopup();
    if (keyboard) $("closeObject").focus({ preventScroll: true });
  }
  function pinObjectPopup() {
    if (!popup) return;
    clearTimeout(dismissTimer);
    popup.pinned = true;
    if (popup.object !== state.selected) selectObject(popup.object);
  }
  function previewSkyObject(obj, pin) {
    if (panel || state.study || state.quiet || mouseDrag || touches.size || popup?.pinned) return;
    openObjectPopup(obj, pin);
  }
  function dismissPreviewSoon() {
    clearTimeout(dismissTimer);
    if (popup && !popup.pinned && !popup.hovered) {
      // Give the pointer time to cross the gap from the moving marker to its card.
      dismissTimer = setTimeout(() => closeObjectPopup(false), 420);
    }
  }
  function closeObjectPopup(restore = true) {
    if (!popup) return;
    clearTimeout(dismissTimer);
    const { pin, opener, object } = popup;
    popup = null;
    pin.setAttribute("aria-expanded", "false");
    feature.removeAttribute("role");
    feature.style.removeProperty("transform");
    feature.style.removeProperty("max-height");
    if (object !== state.selected) renderFeature(state.selected);
    if (restore) (opener.hidden ? $("skyInput") : opener).focus({ preventScroll: true });
    requestView();
    if (!state.quiet) activity();
  }
  const popupResize = new ResizeObserver(() => {
    if (popup) {
      popup.bounds = null;
      positionObjectPopup();
    }
  });
  for (const el of [feature, document.querySelector(".topbar"), document.querySelector(".footer")])
    popupResize.observe(el);
  feature.addEventListener("pointerenter", () => {
    if (popup) {
      clearTimeout(dismissTimer);
      popup.hovered = true;
    }
  });
  feature.addEventListener("pointerleave", () => {
    if (popup) {
      popup.hovered = false;
      dismissPreviewSoon();
      requestView();
    }
  });
  function refreshStudyFacts() {
    const obj = state.selected;
    const facts = [
      [distanceLabel(obj), distanceText(obj)],
      ...obj.facts,
      [altitudeLabel(obj), visibilityText(obj)],
    ];
    const dl = $("studyFacts");
    while (dl.children.length > facts.length) dl.lastElementChild.remove();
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
    endGestures();
    closeObjectPopup(false);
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
    syncZoomControls();
    $("dragHint").textContent = ObjectStudy.isPlate() ? "Drag to pan" : "Drag to rotate";
    $("backSky").focus({ preventScroll: true });
    redraw();
  }
  function backToSky() {
    endGestures();
    state.study = false;
    $("study").hidden = true;
    $("atlas").classList.remove("studying");
    ObjectStudy.close();
    syncZoomControls();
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
    if (state.terrain && s.view) Object.assign(state, s.view, { zoom: 1 });
    closePanel();
    Sky.invalidate();
    Sky.updatePositions(state);
    toast(s.name);
    redraw();
  }
  function updateFeatureVisibility(obj) {
    const p = Sky.positions.get(obj.id);
    if (!p) return;
    const status = Sky.visibility(state, p)
      ? "visible"
      : p.alt < 0 ? "Below the horizon" : "Behind the landscape";
    if (status !== lastFeatureVisibility) {
      lastFeatureVisibility = status;
      $("transitBtn").hidden = status === "visible";
      $("transitBtn").textContent = status + " · Find a viewing time";
    }
  }
  function updateHUD() {
    checkDesktopWorkArea();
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
    syncZoomControls();
    if (popup) refreshPopupFacts();
    updateFeatureVisibility(popup?.object || state.selected);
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
    const fast = state.speed === "season" || state.speed >= 600;
    const moving = viewChanged || Boolean(slew) || Boolean(mouseDrag) || touches.size > 0;
    const interval = 1000 / (fast || moving ? fps : Math.min(30, fps));
    if (lastTick && state.playing) {
      // Drop time lost to a stalled host instead of jumping minutes or hours in one frame.
      const elapsed = Math.min(now - lastTick, Math.max(50, interval * 1.5));
      if (state.realtime) state.ms = Date.now();
      else if (state.speed === "season") {
        state.seasonFraction += elapsed / 1000;
        const days = Math.floor(state.seasonFraction);
        state.ms += days * DAY;
        state.seasonFraction -= days;
      } else state.ms += elapsed * state.speed;
    }
    lastTick = now;
    if (now + 0.75 >= nextPaint || (!state.playing && !slew)) {
      // Preserve the frame cadence when a vsync arrives a fraction of a millisecond late.
      nextPaint = nextPaint > 0 && now - nextPaint < interval ? nextPaint + interval : now + interval;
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
      else {
        const anchor = Sky.paint(state, now, moving || fast, popup?.object || state.selected);
        if (popup) positionObjectPopup(anchor);
      }
      viewChanged = false;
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
    closeObjectPopup(false);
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
  const categoryKinds = { Stars: "Star", Constellations: "Constellation", Galaxies: "Galaxy", Nebulae: "Nebula", Clusters: "Star cluster" };
  const greek = Object.fromEntries(Array.from("αβγδεζηθικλμνξοπρστυφχψω", (letter, i) =>
    [letter, "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega".split(" ")[i]]));
  function searchKey(value) {
    return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[α-ω]/g, (letter) => greek[letter] || letter).replace(/[^a-z0-9]/g, "");
  }
  const catalogIndex = ATLAS.map((obj) => {
    const aliases = (obj.aliases || "").split(/\s+[|·]\s+/);
    const designations = obj.code.split(" · ");
    const catalogNumber = /^([MC])(\d+)$/.exec(designations[0]);
    if (catalogNumber) designations.push((catalogNumber[1] === "M" ? "Messier " : "Caldwell ") + catalogNumber[2]);
    const terms = [obj.name, ...designations, ...aliases,
      ...aliases.filter((s) => /[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(s)).map((s) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, ""))];
    return { obj, terms: terms.filter(Boolean).map(searchKey), context: [obj.kind, obj.region, obj.subtype || ""].map(searchKey) };
  });
  const pageSize = 36;
  function catalogPanel() {
    const b = $("panelBody");
    b.innerHTML =
      '<label class="searchbox">' +
      icon("search") +
      '<input type="search" aria-label="Search objects" placeholder="Search name or designation"></label><div class="filters" aria-label="Object types"></div>' +
      '<div class="catalog-pages"><span id="catalogCount" role="status"></span><button id="prevPage" aria-label="Previous catalog page">Previous</button><button id="nextPage" aria-label="Next catalog page">Next</button></div><div id="results"></div>';
    const input = b.querySelector("input");
    input.value = search;
    input.oninput = () => {
      search = input.value;
      catalogPage = 0;
      renderResults();
    };
    const filters = b.querySelector(".filters");
    for (const key of ["All", "Solar system", ...Object.keys(categoryKinds)]) {
      const button = btn("", key, () => {
        filter = key;
        catalogPage = 0;
        for (const x of filters.children) x.setAttribute("aria-pressed", x === button);
        renderResults();
      });
      button.setAttribute("aria-pressed", key === filter);
      filters.append(button);
    }
    $("prevPage").onclick = () => { catalogPage--; renderResults(); };
    $("nextPage").onclick = () => { catalogPage++; renderResults(); };
    renderResults();
  }
  function objectThumbnail(obj) {
    if (obj.figure) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      ConstellationChart.draw(canvas, obj.figure, { width: 80, height: 80, thumbnail: true });
      return canvas;
    }
    if (obj.body || obj.studyType === "photo") {
      const img = new Image();
      img.alt = "";
      img.src = "assets/thumbs/" + obj.plate + (obj.studyType === "photo" ? ".jpg" : ".webp");
      return img;
    }
    const star = document.createElement("span");
    star.className = "star-thumb";
    star.style.setProperty("--c", obj.tint);
    star.innerHTML = icon("star");
    return star;
  }
  function renderResults() {
    const results = $("results");
    results.replaceChildren();
    const q = searchKey(search);
    const exact = [], partial = [], related = [];
    for (const { obj, terms, context } of catalogIndex) {
      if (filter === "Solar system" && !obj.body || categoryKinds[filter] && obj.kind !== categoryKinds[filter]) continue;
      if (!q || terms.includes(q)) exact.push(obj);
      else if (terms.some((term) => term.includes(q))) partial.push(obj);
      else if (context.some((term) => term.includes(q))) related.push(obj);
    }
    const matches = [...exact, ...partial, ...related];
    catalogPage = Sky.clamp(catalogPage, 0, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
    const start = catalogPage * pageSize, end = Math.min(start + pageSize, matches.length);
    $("catalogCount").textContent = matches.length > pageSize ? (start + 1) + "–" + end + " of " + matches.length :
      matches.length + (matches.length === 1 ? " object" : " objects");
    $("prevPage").hidden = $("nextPage").hidden = matches.length <= pageSize;
    $("prevPage").disabled = !start;
    $("nextPage").disabled = end === matches.length;
    $("panelBody").scrollTop = 0;
    for (const o of matches.slice(start, end)) {
      const b = btn("list-row", "", (e) => {
        closePanel(false);
        if (state.study) backToSky();
        detach();
        Sky.updatePositions(state);
        const p = Sky.positions.get(o.id);
        if (Sky.visibility(state, p)) {
          state.az = p.az;
          state.alt = p.alt;
          state.zoom = 1;
        }
        openObjectPopup(o, $("pin-" + o.id), {
          pinned: true,
          keyboard: e.detail === 0,
          anchor: { x: innerWidth / 2, y: innerHeight / 2 },
          opener: $("catalogBtn"),
        });
      });
      b.dataset.object = o.id;
      b.title = "Show details for " + o.name;
      b.append(objectThumbnail(o));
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
      results.append(para("No matching objects. Try Orion, Vega, or M42."));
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
      el.title = visibilityText(ATLAS_BY_ID.get(b.dataset.object));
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
      toggleRow("Constellation lines", "Connect the guide stars. Point at a line to identify its figure.", "lines"),
      toggleRow("Site landscapes", "Show the illustrated panorama for each preset observing site.", "terrain"),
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
        "Constellation figures come from D3-Celestial, stellar measurements from HYG, and deep-sky positions from OpenNGC and D3-Celestial. Research photographs are credited to their observing teams in CREDITS.md.",
      ),
      para(
        "Site panoramas are AI illustrations. Big Bend’s relief is guided by U.S. Geological Survey elevation data via Mapzen. Planet maps are by Solar System Scope.",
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
      if (s.view) {
        const thumbnail = new Image();
        thumbnail.src = "assets/terrain/" + s.id + "-preview.webp";
        thumbnail.alt = "";
        b.append(thumbnail);
      }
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
      para("Use negative values for south and west. Custom sites use a level horizon and UTC."),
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
    Object.assign(state, sites[0].view, { zoom: 1 });
    state.speed = 60;
    state.playing = true;
    selectObject(ATLAS[0]);
    Sky.invalidate();
    redraw();
  }
  const slider = $("zoomSlider");
  const touches = new Map();
  let mouseDrag = null, pinchDistance = 0, suppressedPin = null;
  function currentZoom() {
    return state.study ? ObjectStudy.zoomValue : state.zoom;
  }
  function zoomLimits() {
    return state.study ? [0.65, 6] : [0.7, 40];
  }
  function syncZoomControls() {
    const value = currentZoom(), [min, max] = zoomLimits();
    const fraction = Math.log(value / min) / Math.log(max / min);
    const position = String(Math.round(fraction * 1000));
    const text = (value === 0.65 ? "0.65" : value.toFixed(1)) + "×";
    if (slider.value !== position || slider.getAttribute("aria-valuetext") !== text) {
      slider.value = position;
      slider.style.setProperty("--fill", fraction * 100 + "%");
      slider.setAttribute("aria-valuetext", text);
    }
    if ($("zoomReset").textContent !== text) $("zoomReset").textContent = text;
    $("zoomOut").disabled = value <= min + 0.001;
    $("zoomIn").disabled = value >= max - 0.001;
  }
  function setZoom(requested, anchor) {
    const [min, max] = zoomLimits();
    const value = Sky.clamp(requested, min, max);
    if (value === currentZoom()) return;
    if (state.study) ObjectStudy.zoom(value);
    else if (anchor && !state.tracking) {
      Sky.setCamera(state);
      const before = Sky.vectorHoriz(Sky.ray(anchor.x, anchor.y));
      state.zoom = value;
      Sky.setCamera(state);
      const after = Sky.vectorHoriz(Sky.ray(anchor.x, anchor.y));
      state.az = Sky.wrap(state.az + (((before.az - after.az + 540) % 360) - 180));
      state.alt = Sky.clamp(state.alt + before.alt - after.alt, -8, 89.8);
    } else state.zoom = value;
    syncZoomControls();
    requestView();
  }
  function zoom(factor, anchor) {
    setZoom(currentZoom() * factor, anchor);
  }
  function resetZoom() {
    if (state.study) ObjectStudy.reset();
    else state.zoom = 1;
    syncZoomControls();
    requestView();
  }
  function setSliderFraction(fraction) {
    const [min, max] = zoomLimits();
    setZoom(min * Math.pow(max / min, Sky.clamp(fraction, 0, 1)));
  }
  slider.addEventListener("input", () => setSliderFraction(slider.valueAsNumber / 1000));
  function slideAt(x) {
    const rect = slider.getBoundingClientRect();
    // The center of the 14-pixel thumb travels between these two endpoints.
    setSliderFraction((x - rect.left - 7) / Math.max(1, rect.width - 14));
  }
  function gestureStart(target, x, y) {
    const surface = target.closest?.("#skyInput, .pin, #study, #zoomSlider");
    if (!surface || target.closest(".study-copy")) return null;
    if (panel) closePanel(false);
    if (surface === slider) {
      if (!livelyHost) slider.focus({ preventScroll: true });
      slideAt(x);
    }
    const mode = surface === slider ? "zoom" : state.study ? "study" : "sky";
    const figure = surface === $("skyInput") ? Sky.constellationAt(state, x, y) : null;
    return { mode, x, y, startX: x, startY: y, moved: false, pin: target.closest(".pin"), figure };
  }
  function pinFigure(g) {
    if (g.figure && !g.moved && !state.quiet && !state.study && !panel)
      openObjectPopup(g.figure, $("pin-" + g.figure.id), {
        pinned: true, fromLine: true, anchor: { x: g.startX, y: g.startY }, opener: $("skyInput"),
      });
  }
  let hoveredFigure = null;
  $("skyInput").addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || e.buttons || mouseDrag || touches.size || panel || popup?.pinned) return;
    const figure = Sky.constellationAt(state, e.clientX, e.clientY);
    if (figure) {
      openObjectPopup(figure, $("pin-" + figure.id), {
        fromLine: true, anchor: { x: e.clientX, y: e.clientY }, opener: $("skyInput"),
      });
    } else if (hoveredFigure && popup?.fromLine) dismissPreviewSoon();
    hoveredFigure = figure;
  });
  $("skyInput").addEventListener("pointerleave", () => {
    if (hoveredFigure && popup?.fromLine) dismissPreviewSoon();
    hoveredFigure = null;
  });
  function gestureMove(g, x, y) {
    if (g.mode === "zoom") {
      slideAt(x);
      return;
    }
    if (!g.moved) {
      if (Math.hypot(x - g.startX, y - g.startY) < 3) return;
      g.moved = true;
      if (g.mode === "sky") {
        closeObjectPopup(false);
        detach();
      }
    }
    const dx = x - g.x, dy = y - g.y;
    g.x = x;
    g.y = y;
    if (g.mode === "study") ObjectStudy.drag(dx, dy);
    else {
      Sky.setCamera(state);
      const deg = 180 / Math.PI / Sky.getFocal();
      state.az = Sky.wrap(state.az - dx * deg / Math.max(0.24, Math.cos(state.alt * Sky.RAD)));
      state.alt = Sky.clamp(state.alt + dy * deg, -8, 89.8);
    }
    requestView();
  }
  function endGestures() {
    mouseDrag = null;
    touches.clear();
    pinchDistance = 0;
    suppressedPin = null;
  }
  // Lively forwards separate mouse-down/up messages. Its mouse-move messages omit
  // the held left-button flag, and the desktop WebView may decline pointer capture.
  window.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.sourceCapabilities?.firesTouchEvents) return;
    suppressedPin = null;
    mouseDrag = gestureStart(e.target, e.clientX, e.clientY);
    if (mouseDrag) {
      activity();
      e.preventDefault();
    }
  }, true);
  window.addEventListener("mousemove", (e) => {
    if (!mouseDrag || e.sourceCapabilities?.firesTouchEvents) return;
    if (!livelyHost && !(e.buttons & 1)) {
      mouseDrag = null;
      return;
    }
    gestureMove(mouseDrag, e.clientX, e.clientY);
  }, true);
  window.addEventListener("mouseup", (e) => {
    if (e.button !== 0 || !mouseDrag || e.sourceCapabilities?.firesTouchEvents) return;
    gestureMove(mouseDrag, e.clientX, e.clientY);
    suppressedPin = mouseDrag.moved ? mouseDrag.pin : null;
    const { pin, moved, startX, startY } = mouseDrag;
    pinFigure(mouseDrag);
    mouseDrag = null;
    // A fast-moving label can leave a stationary pointer between press and release.
    if (pin && !moved && !pin.contains(e.target) && !state.quiet && !state.study && !panel) {
      const obj = ATLAS_BY_ID.get(pin.id.slice(4));
      openObjectPopup(obj, pin, { pinned: true, anchor: { x: startX, y: startY } });
    }
  }, true);
  document.documentElement.addEventListener("mouseleave", () => { mouseDrag = null; });
  window.addEventListener("blur", () => {
    // A desktop WebView can lose focus to Explorer immediately after mouse-down.
    if (!livelyHost) endGestures();
  });

  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.button !== 0) return;
    const g = gestureStart(e.target, e.clientX, e.clientY);
    if (!g) return;
    suppressedPin = null;
    touches.set(e.pointerId, g);
    try { e.target.setPointerCapture(e.pointerId); } catch {}
    if (touches.size === 2) {
      const [a, b] = touches.values();
      if (a.mode === b.mode && a.mode !== "zoom") {
        pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
        a.moved = b.moved = true;
        if (a.mode === "sky") detach();
      }
    }
    if (g.mode === "zoom") e.preventDefault();
  }, true);
  window.addEventListener("pointermove", (e) => {
    const g = touches.get(e.pointerId);
    if (!g) return;
    if (touches.size === 2 && pinchDistance > 0) {
      g.x = e.clientX;
      g.y = e.clientY;
      const [a, b] = touches.values(), d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 2) {
        zoom(d / pinchDistance, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        pinchDistance = d;
      }
    } else gestureMove(g, e.clientX, e.clientY);
  }, true);
  function releaseTouch(e) {
    const g = touches.get(e.pointerId);
    if (!g) return;
    if (g.moved && g.pin) suppressedPin = g.pin;
    if (e.type === "pointerup") pinFigure(g);
    touches.delete(e.pointerId);
    pinchDistance = 0;
  }
  window.addEventListener("pointerup", releaseTouch, true);
  window.addEventListener("pointercancel", releaseTouch, true);
  window.addEventListener("lostpointercapture", releaseTouch, true);
  function suppressDraggedPin(e) {
    if (e.detail && suppressedPin?.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  window.addEventListener("click", suppressDraggedPin, true);
  document.addEventListener("wheel", (e) => {
    if (!e.target.closest?.("#skyInput,.pin,#study,.zoom") || e.target.closest(".study-copy")) return;
    e.preventDefault();
    activity();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const delta = Sky.clamp(e.deltaY * unit, -450, 450);
    zoom(Math.exp(-delta * 0.00165), e.target.closest(".zoom") ? null : { x: e.clientX, y: e.clientY });
  }, { passive: false });

  Sky.makeMarkers(
    (obj, pin, keyboard) => {
      if (panel) closePanel(false);
      openObjectPopup(obj, pin, { pinned: true, keyboard });
    },
    previewSkyObject,
    (pin) => { if (popup?.pin === pin) dismissPreviewSoon(); },
  );
  $("closeObject").onclick = () => closeObjectPopup();
  $("catalogBtn").onclick = () => openPanel("catalog", $("catalogBtn"));
  $("settingsBtn").onclick = () => openPanel("settings", $("settingsBtn"));
  $("siteBtn").onclick = () => openPanel("site", $("siteBtn"));
  $("timeBtn").onclick = () => openPanel("time", $("timeBtn"));
  $("speedBtn").onclick = () => openPanel("time", $("speedBtn"));
  $("playBtn").onclick = togglePlay;
  $("zoomIn").onclick = () => zoom(1.45);
  $("zoomOut").onclick = () => zoom(1 / 1.45);
  $("zoomReset").onclick = resetZoom;
  $("closerBtn").onclick = () => openStudy(popup?.object || state.selected);
  $("findBtn").onclick = () => {
    pinObjectPopup();
    if (state.tracking) {
      detach();
      redraw();
    } else locate();
  };
  $("backSky").onclick = backToSky;
  $("transitBtn").onclick = () => {
    pinObjectPopup();
    atHighest();
  };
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
    if (popup && !e.target.closest("#feature,.pin")) closeObjectPopup(false);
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
      else if (popup) closeObjectPopup();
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
    if (!livelyHost && (!height || innerHeight < height - 1)) return 0;
    // In an embedded player the screen and the wallpaper viewport can use different DPI units.
    const scale = livelyHost && height > 1 ? innerHeight / height : 1;
    // A host can report a logical 48-pixel taskbar even when rendering in physical pixels.
    const desktopMinimum = Math.min(96, innerHeight / 16);
    const reserved = height - availHeight;
    if (availHeight > 0 && reserved > 1) {
      // An embedded window can report a small offset from the desktop origin.
      // Only treat the taskbar as top-docked when the full reserved strip is accounted for.
      const origin = Number.isFinite(screen.top) ? screen.top : window.screenY;
      if (availTop !== 0 && Math.abs(availTop - origin - reserved) <= 1) return 0;
      if (!livelyHost) return reserved;
      return Math.max(desktopMinimum, Math.max(48, reserved) * scale) + 8;
    } else if (availHeight > 0 && availWidth > 0 && availWidth < width - 1) {
      return 0;
    }
    // A full or missing work area is common in wallpaper hosts. Reserve room even
    // when the host also omits Windows scaling or reports a window smaller than the screen.
    return livelyHost ? Math.max(64 * scale, desktopMinimum) + 8 : 0;
  }
  function checkDesktopWorkArea() {
    if (livelyHost && state.taskbarClearance === "auto" &&
        performance.now() - lastWorkAreaCheck > 2000) {
      updateTaskbarInset();
    }
  }
  function updateTaskbarInset() {
    lastWorkAreaCheck = performance.now();
    const value = state.taskbarClearance === "auto" ? detectTaskbarHeight() : state.taskbarClearance;
    const pixels = Math.ceil(value) + "px";
    const style = document.documentElement.style;
    if (style.getPropertyValue("--taskbar-height") !== pixels) {
      style.setProperty("--taskbar-height", pixels);
      if (popup) popup.bounds = null;
      redraw();
    }
  }
  function resize() {
    if (popup) popup.bounds = null;
    updateTaskbarInset();
    Sky.size();
    redraw();
  }
  window.addEventListener("resize", resize);
  $("groundWindow").addEventListener("error", redraw);
  window.screen.addEventListener?.("change", updateTaskbarInset);
  window.addEventListener("focus", updateTaskbarInset);
  document.fonts?.ready.then(resize);
  document.addEventListener("visibilitychange", () => {
    lastTick = 0;
    if (document.hidden) {
      endGestures();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    } else {
      updateTaskbarInset();
      redraw();
      activity();
    }
  });
  window.livelyWallpaperPlaybackChanged = (data) => {
    let paused;
    try {
      const value = typeof data === "string" ? JSON.parse(data) : data;
      paused = Boolean(value?.IsPaused ?? value?.isPaused ?? value === true);
    } catch {
      return;
    }
    if (nativePaused === paused) return;
    nativePaused = paused;
    lastTick = 0;
    if (nativePaused) {
      endGestures();
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      updateTaskbarInset();
      redraw();
    }
  };
  window.livelyPropertyListener = (key, value) => {
    if (!livelyHost) {
      livelyHost = true;
      $("wheelHint").hidden = true;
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
        fps = [15, 30, 60][Number(value)] || 60;
        break;
      default:
        return;
    }
    if (!state.labels) closeObjectPopup(false);
    if (panel === "settings") settingsPanel();
    activity();
    redraw();
  };
  $("wheelHint").hidden = livelyHost;
  selectObject(ATLAS[0]);
  updateTaskbarInset();
  Sky.size();
  Sky.updatePositions(state);
  updateHUD();
  redraw();
  activity();
})();
