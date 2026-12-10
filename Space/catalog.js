"use strict";

// J2000 positions are in degrees. Solar-system positions come from the ephemeris.
const ATLAS = (() => {
  const objects = [];
  function galaxy(id, name, code, ra, dec, distance, region, intro, note, detail, plate, caption) {
    objects.push({
      id,
      name,
      code,
      ra,
      dec,
      distance,
      region,
      intro,
      note,
      detail,
      plate,
      caption,
      kind: "Galaxy",
      tint: "#ead3a0",
      facts: [
        ["Structure", "Spiral galaxy"],
        ["Constellation", region],
      ],
    });
  }
  galaxy(
    "milkyway",
    "The Milky Way",
    "Galactic center",
    266.41683,
    -29.00781,
    "≈26,000 light-years",
    "Sagittarius",
    "The pale river of light overhead is our home galaxy, seen edge-on from within its disk.",
    "Look for the dark lanes",
    "Thick clouds of interstellar dust hide the stars behind them. Infrared light passes through much of that dust, revealing a crowded field of stars toward the galactic center.",
    "center",
    "Galactic bulge in near-infrared light · ESO / VVV Survey / D. Minniti",
  );
  objects[0].facts[0][1] = "Barred spiral";
  galaxy(
    "andromeda",
    "Andromeda Galaxy",
    "M31",
    10.6847,
    41.2688,
    "≈2.5 million light-years",
    "Andromeda",
    "The light from our nearest large spiral neighbor began its journey some 2.5 million years ago.",
    "Follow the rings",
    "In this infrared image, dust warmed by young stars traces arcs around an older central population. From a dark site, the bright core looks like a small, soft patch to the unaided eye.",
    "m31",
    "Infrared mosaic · NASA / JPL-Caltech / UCLA · WISE",
  );
  galaxy(
    "triangulum",
    "Triangulum Galaxy",
    "M33",
    23.4621,
    30.6599,
    "≈3 million light-years",
    "Triangulum",
    "A nearby spiral seen at a gentle tilt, Triangulum gives us a clear view into its stellar nurseries.",
    "Find the pink knots",
    "Hot young stars light up pockets of hydrogen along the spiral arms. Their pink glow marks places where new generations of stars are forming.",
    "m33",
    "Visible-light image · ESO · VLT Survey Telescope",
  );
  galaxy(
    "whirlpool",
    "Whirlpool Galaxy",
    "M51",
    202.4696,
    47.1952,
    "≈25 million light-years",
    "Canes Venatici",
    "Two sweeping spiral arms curl toward a smaller companion, whose gravity has helped shape this galaxy.",
    "Read the arms",
    "Dark dust lanes run alongside pink star-forming regions and blue clusters of young stars. The yellow light in the core comes mainly from older stars.",
    "m51",
    "Visible-light image · NASA / ESA / S. Beckwith / Hubble Heritage Team",
  );

  function planet(id, name, code, radius, year, intro, heading, detail) {
    objects.push({
      id,
      name,
      body: name,
      code,
      kind: "Planet",
      region: "Solar system",
      tint: "#b7d8da",
      intro,
      note: heading,
      detail,
      plate: id,
      caption: "Rotatable globe · Solar System Scope surface map",
      facts: [
        ["Mean radius", radius],
        ["Year length", year],
      ],
    });
  }
  planet(
    "mercury",
    "Mercury",
    "Rocky planet",
    "2,440 km",
    "88 Earth days",
    "Craters cover the smallest planet. From Earth, it always appears close to the Sun.",
    "Read the scars",
    "With little atmosphere or weather to soften an impact scar, Mercury keeps a long record of collisions on its surface.",
  );
  planet(
    "venus",
    "Venus",
    "Rocky planet",
    "6,052 km",
    "225 Earth days",
    "A bright blanket of clouds reflects sunlight from the world next door.",
    "Beneath the clouds",
    "The clouds conceal a rocky surface baked by a powerful greenhouse effect. From Earth, Venus goes through phases as it moves around the Sun.",
  );
  planet(
    "mars",
    "Mars",
    "Rocky planet",
    "3,390 km",
    "687 Earth days",
    "Iron oxides tint the dust on Mars, giving the planet its familiar copper-red glow.",
    "Look past the rust",
    "Dark volcanic terrain interrupts the brighter dust. Polar ice, immense volcanoes and ancient river channels preserve the history of a changing world.",
  );
  planet(
    "jupiter",
    "Jupiter",
    "Gas giant",
    "69,911 km",
    "11.9 Earth years",
    "Alternating belts and zones wrap around a giant that spins in about ten hours.",
    "Follow the cloud bands",
    "Neighboring bands carry winds in different directions. Long-lived storms can form between them, including the Great Red Spot.",
  );
  planet(
    "saturn",
    "Saturn",
    "Gas giant",
    "58,232 km",
    "29.5 Earth years",
    "A vast disk of orbiting ice particles gives Saturn its unmistakable silhouette.",
    "Look for the gap",
    "The broad dark lane between the bright main rings is the Cassini Division. From Earth, the tilt of the rings changes as Saturn travels around the Sun.",
  );
  planet(
    "uranus",
    "Uranus",
    "Ice giant",
    "25,362 km",
    "84 Earth years",
    "Methane absorbs red sunlight in the atmosphere of this blue-green ice giant.",
    "A world on its side",
    "Uranus rotates with its axis tilted about 98 degrees. Each pole can face the Sun for years at a time during the planet’s long orbit.",
  );
  planet(
    "neptune",
    "Neptune",
    "Ice giant",
    "24,622 km",
    "165 Earth years",
    "Far beyond Saturn, strong winds drive clouds through Neptune’s cold atmosphere.",
    "A planet predicted",
    "Astronomers used irregularities in the motion of Uranus to predict where to look for Neptune. A telescope finally revealed it in 1846.",
  );
  objects.push({
    id: "moon",
    name: "The Moon",
    body: "Moon",
    code: "Natural satellite",
    kind: "Moon",
    region: "Solar system",
    tint: "#d8d8ce",
    intro: "The Moon keeps nearly the same face toward Earth as it completes each orbit.",
    note: "Find the dark plains",
    detail:
      "The smooth, dark maria are ancient lava plains. Brighter highlands are older and more densely cratered. The Moon’s changing phase follows the angle between Earth, Moon and Sun.",
    plate: "moon",
    caption: "Rotatable globe · Solar System Scope surface map",
    facts: [
      ["Mean radius", "1,737 km"],
      ["Sidereal orbit", "27.3 Earth days"],
    ],
  });
  objects.push({
    id: "sun",
    name: "The Sun",
    body: "Sun",
    code: "G2 V",
    kind: "Star",
    region: "Solar system",
    tint: "#ffda89",
    intro:
      "Our nearest star powers the daylight sky. Its light takes about eight minutes to reach Earth.",
    note: "Inside our nearest star",
    detail:
      "Hydrogen nuclei fuse into helium in the core. The energy eventually escapes through the photosphere, the layer we see as the Sun’s visible surface.",
    plate: "sun",
    caption: "Colorized surface model · Solar System Scope",
    facts: [
      ["Spectral type", "G2 V"],
      ["Surface temperature", "≈5,770 K"],
    ],
  });

  function star(
    id,
    name,
    code,
    ra,
    dec,
    distance,
    region,
    spectral,
    temp,
    tint,
    intro,
    note,
    detail,
  ) {
    objects.push({
      id,
      name,
      code,
      ra,
      dec,
      distance,
      region,
      tint,
      intro,
      note,
      detail,
      kind: "Star",
      plate: id,
      caption: "Stellar illustration · approximate color and surface pattern",
      facts: [
        ["Spectral type", spectral],
        ["Surface temperature", temp],
      ],
    });
  }
  star(
    "antares",
    "Antares",
    "α Scorpii",
    247.3519,
    -26.432,
    "≈550 light-years",
    "Scorpius",
    "M-type supergiant",
    "≈3,600 K",
    "#ff9768",
    "The warm orange heart of Scorpius is a red supergiant approaching the end of its life.",
    "See temperature in color",
    "Antares looks redder than the hot blue stars around it. Its outer layers are much cooler than the Sun’s, yet its enormous size makes it highly luminous.",
  );
  star(
    "altair",
    "Altair",
    "α Aquilae",
    297.6958,
    8.8683,
    "≈17 light-years",
    "Aquila",
    "A7 V",
    "≈7,600 K",
    "#dedfff",
    "A nearby, fast-spinning star marks the southern corner of the Summer Triangle.",
    "A star flattened by spin",
    "Altair turns so quickly that its equator bulges outward. Interferometers can measure that flattened shape across the tiny disk seen from Earth.",
  );
  star(
    "vega",
    "Vega",
    "α Lyrae",
    279.2347,
    38.7837,
    "≈25 light-years",
    "Lyra",
    "A0 V",
    "≈9,600 K",
    "#c5d8ff",
    "Blue-white Vega shines at one corner of the Summer Triangle, with Deneb and Altair.",
    "Looking down the pole",
    "Vega is a rapid rotator viewed nearly pole-on. A disk of dusty debris around it gives off extra light at infrared wavelengths.",
  );
  star(
    "deneb",
    "Deneb",
    "α Cygni",
    310.358,
    45.2803,
    "≈2,600 light-years",
    "Cygnus",
    "A-type supergiant",
    "≈8,500 K",
    "#d1e1ff",
    "Deneb marks the tail of Cygnus the Swan, shining across the bright lane of the northern Milky Way.",
    "Compare the triangle",
    "Deneb looks almost as bright as its Summer Triangle neighbors from Earth, despite being much farther away. Its enormous luminosity makes up the difference.",
  );
  star(
    "sirius",
    "Sirius",
    "α Canis Majoris",
    101.2872,
    -16.7161,
    "8.6 light-years",
    "Canis Major",
    "A1 V · primary",
    "≈9,900 K",
    "#d3e5ff",
    "The brightest star in Earth’s night sky is a nearby binary system.",
    "Meet its companion",
    "Most of the visible light is from Sirius A. Sirius B, its much fainter companion, is a white dwarf roughly the size of Earth.",
  );
  star(
    "betelgeuse",
    "Betelgeuse",
    "α Orionis",
    88.7929,
    7.4071,
    "≈500–700 light-years",
    "Orion",
    "M-type supergiant",
    "≈3,600 K",
    "#ff996b",
    "A red supergiant marks Orion’s shoulder. Its brightness changes as its outer layers pulse and shed material.",
    "A mottled surface",
    "Vast convective cells carry heat to the surface. Gas and dust around the star can dim its light, adding to the changes caused by pulsation.",
  );
  star(
    "arcturus",
    "Arcturus",
    "α Boötis",
    213.9153,
    19.1824,
    "≈37 light-years",
    "Boötes",
    "K-type giant",
    "≈4,300 K",
    "#ffc196",
    "Arcturus is a nearby orange giant that has expanded after using up hydrogen in its core.",
    "Follow the arc",
    "The curve of the Big Dipper’s handle points toward Arcturus. Its orange light stands out against the blue-white stars of the spring and summer sky.",
  );
  star(
    "polaris",
    "Polaris",
    "α Ursae Minoris",
    37.9546,
    89.2641,
    "≈450 light-years",
    "Ursa Minor",
    "F-type supergiant",
    "≈6,000 K",
    "#ffefc7",
    "Close to the north celestial pole, Polaris stays nearly still as the northern sky wheels around it.",
    "Find your latitude",
    "In the Northern Hemisphere, the height of Polaris above a level horizon is close to your latitude. Polaris itself slowly changes brightness as it pulsates.",
  );
  star(
    "fomalhaut",
    "Fomalhaut",
    "α Piscis Austrini",
    344.4127,
    -29.6222,
    "≈25 light-years",
    "Piscis Austrinus",
    "A3 V",
    "≈8,600 K",
    "#dbe6ff",
    "This bright star stands alone in a relatively sparse region of the autumn sky.",
    "A dusty ring",
    "Fomalhaut is surrounded by debris belts. Dust made in collisions among small bodies can reveal the architecture of young planetary systems.",
  );
  for (const obj of objects) {
    if (obj.kind === "Galaxy") obj.studyType = "photo";
  }
  for (const target of DEEP_SKY) {
    objects.push({
      ...target, studyType: "photo", plate: target.id,
      tint: target.kind === "Galaxy" ? "#e8cf9b" : target.kind === "Nebula" ? "#d0b6df" : "#a9d2de",
      facts: [["Structure", target.subtype], ["Constellation", target.region]],
    });
  }

  const figures = new Map(SKY_FIGURES.map((figure) => [figure.abbr, figure]));
  const stars = new Map(objects.filter((o) => o.kind === "Star").map((o) => [o.id, o]));
  const spectralColors = { O: "#b4caff", B: "#c5d8ff", A: "#e3eaff", F: "#fff4df", G: "#ffe7b9", K: "#ffca9a", M: "#ffab85" };
  const spectra = {
    O: "Very hot O stars emit much of their energy in ultraviolet light.",
    B: "Hot B stars look blue-white. Their spectra often show absorption lines from helium.",
    A: "The spectra of white A stars have particularly strong hydrogen absorption lines.",
    F: "F stars have warmer surfaces than the Sun. Their spectra show both hydrogen and metal lines.",
    G: "G stars belong to the same broad temperature class as the Sun.",
    K: "K stars have cooler surfaces than the Sun, giving their light an orange cast.",
    M: "Cool M stars radiate much of their energy in the infrared. Molecules leave distinctive bands in their spectra.",
  };
  const distanceFormat = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });
  for (const source of SKY_STARS) {
    const figure = figures.get(source.con);
    const bayer = source.bayer && source.bayer + " " + figure.genitive;
    const flamsteed = source.flam && source.flam + " " + figure.genitive;
    const hip = source.hip && "HIP " + source.hip;
    const hd = source.hd && "HD " + source.hd;
    const name = source.name || bayer || flamsteed || hip || hd || source.gl || "HYG " + source.id.slice(4);
    let star = stars.get(source.id);
    if (!star) {
      const code = [bayer, flamsteed, hip, hd].find((v) => v && v !== name) || figure.name;
      star = {
        id: source.id, kind: "Star", name, code, ra: source.ra, dec: source.dec,
        region: figure.name, tint: spectralColors[source.spectral?.[0]] || "#e9e6dd",
        distance: source.pc ? "≈" + distanceFormat.format(source.pc * 3.26156) + " light-years" : "Uncertain",
        intro: name + " shines at apparent magnitude " + source.mag + " in " + figure.name + ".",
        note: "Reading the starlight",
        detail: source.spectral
          ? "The recorded spectral class is " + source.spectral + ". " + (spectra[source.spectral[0]] || "Astronomers use absorption lines to learn about the star’s atmosphere.")
          : "The apparent magnitude measures how bright this star looks from Earth. A difference of five magnitudes corresponds to a hundredfold difference in received light.",
        caption: "Stellar illustration · approximate color and surface pattern",
        facts: [["Constellation", figure.name], ["Visual magnitude", String(source.mag)]],
      };
      if (source.spectral) star.facts.push(["Spectral class", source.spectral]);
      objects.push(star);
      stars.set(star.id, star);
    }
    star.magnitude = source.mag;
    if (Number.isFinite(source.bv)) star.facts.push(["B−V color index", source.bv.toFixed(2)]);
    star.aliases = [bayer, flamsteed, hip, hd, source.gl, source.bayer && source.bayer + " " + source.con,
      source.flam && source.flam + " " + source.con].filter(Boolean).join(" | ");
  }
  const figureAliases = {
    UMa: "Big Dipper | Plough", UMi: "Little Dipper", Ori: "Orion's Belt",
    Cyg: "Northern Cross", Sgr: "Teapot", Tau: "Bull",
  };
  const observingNotes = {
    Ori: ["Follow the belt", "Alnitak, Alnilam, and Mintaka form the hunter’s belt. Look just south of them for the sword, where the Orion Nebula appears as a luminous patch."],
    UMa: ["Use the Dipper as a pointer", "Find the bowl of the Big Dipper. A line from Merak through Dubhe leads toward Polaris in neighboring Ursa Minor."],
    UMi: ["Find the pole", "Polaris marks the end of the Little Dipper’s handle. Watch the other stars wheel around it as Earth turns."],
    Cyg: ["Trace the Northern Cross", "Start at Deneb and follow the long axis of the cross toward Albireo at the swan’s beak. Deneb also forms a corner of the Summer Triangle."],
    Aql: ["Pick out the Summer Triangle", "Altair marks the eagle and forms a corner of the Summer Triangle. Its other two corners are Vega in Lyra and Deneb in Cygnus."],
    Lyr: ["From Vega to the Ring", "Vega is the brightest guide to this small constellation. Look between the stars Sheliak and Sulafat for the Ring Nebula, M57."],
    Sgr: ["Trace the Teapot", "Look for the handle, lid, and spout of the Teapot. The bright Milky Way beyond the spout lies in the direction of our galaxy’s center."],
    Sco: ["Follow the scorpion", "The reddish star Antares marks the scorpion’s heart. Follow the curved chain of stars away from it toward the hooked tail."],
    Cas: ["Trace the W", "Five bright stars form a zigzag. As the northern sky turns, the same figure can look like a W on one side of the pole and an M on the other."],
    Ser: ["Two parts of one constellation", "Ophiuchus separates the head and tail of Serpens. The finder chart shows both parts, with the head to the west and the tail to the east."],
  };
  const photographs = objects.filter((o) => o.studyType === "photo");
  for (const figure of SKY_FIGURES) {
    const guides = figure.nodes.map((n) => stars.get(n[2])).sort((a, b) => a.magnitude - b.magnitude);
    const names = guides.slice(0, 3).map((o) => o.name).join(", ");
    const nearby = photographs.filter((o) => o.region === figure.name).slice(0, 3).map((o) => o.name);
    objects.push({
      id: "con-" + figure.abbr.toLowerCase(), name: figure.name, code: figure.abbr, kind: "Constellation",
      figure, studyType: "chart", ra: figure.ra, dec: figure.dec, region: figure.name,
      tint: "#acd6d8", aliases: [figure.meaning, figure.genitive, figureAliases[figure.abbr]].filter(Boolean).join(" | "),
      intro: figure.name + " (" + figure.meaning + ") spans about " + Math.round(figure.span) + "° between the outermost of its " + guides.length + " charted guide stars.",
      note: observingNotes[figure.abbr]?.[0] || "Find your bearings",
      detail: observingNotes[figure.abbr]?.[1] || "Start with " + guides[0].name + ", the brightest guide star in this drawing. " +
        (nearby.length ? "This part of the sky also contains " + nearby.join(", ") + "." :
          "Each point marks a separate star. Their apparent pattern depends on our viewing direction from Earth."),
      facts: [["Bright guide stars", names], ["IAU abbreviation", figure.abbr]],
      caption: "Constellation finder chart · north up, east left · J2000",
    });
  }
  return objects;
})();
const ATLAS_BY_ID = new Map(ATLAS.map((object) => [object.id, object]));
