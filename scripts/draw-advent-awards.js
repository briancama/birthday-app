#!/usr/bin/env node
// Draws the Yeti, Set, Go achievement badges (images/advent/awards/*.svg) from character grids,
// the same way js/advent-ski/sprites.js draws its built-in sprites. Each badge is a 20×20 pixel
// picture inside a 2px Windows-95 bevel frame (24×24 total), saved as a crisp-edged SVG so it
// scales cleanly anywhere the achievement shows (Account Center, profiles, results page).
//
//   node scripts/draw-advent-awards.js
//
// Grid letters map to PALETTE; "." is the background (sky over snow, or plain paper).
// Paths are listed in ACHIEVEMENTS (js/constants/advent.js); keep the file names in sync.

const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "..", "images", "advent", "awards");
const SIZE = 20;
const FRAME = 2;

const PALETTE = {
  w: "#ffffff",
  s: "#e8f0f8", // snow
  c: "#9fd0ff", // sky
  k: "#101418", // ink
  g: "#8a949e", // grey
  G: "#4a545e", // dark grey
  b: "#0033cc", // logo blue
  B: "#3366ff",
  D: "#001a80",
  r: "#e0352b", // red
  R: "#8c1c14",
  n: "#6bb713", // green
  N: "#3a6b00",
  y: "#ffcc00", // gold
  Y: "#c08a00",
  o: "#ff8c1a", // orange
  S: "#c8ced6", // silver
  Z: "#c47a3a", // bronze
  z: "#7a4517",
};

// Bevel: light top-left, dark bottom-right, like a 95-era button
const FRAME_COLORS = { light: "#ffffff", mid: "#c0c0c0", dark: "#808080", darker: "#101418" };

const slope = (rows) => ({ bg: "slope", rows });
const paper = (rows) => ({ bg: "paper", rows });

const MEDAL = [
  "......rr....bb......",
  "......rr....bb......",
  ".......rr..bb.......",
  ".......rr..bb.......",
  "........rrbb........",
  "........rrbb........",
  ".......YYYYYY.......",
  ".....YYyyyyyyYY.....",
  "....YyyyyyyyyyyY....",
  "...YyyyyyyyyyyyyY...",
  "...YyyyyywwyyyyyY...",
  "..YyyyyywwwwyyyyyY..",
  "..YyyyywwwwwwyyyyY..",
  "..YyyyyywwwwyyyyyY..",
  "...YyyyyywwyyyyyY...",
  "...YyyyyyyyyyyyyY...",
  "....YyyyyyyyyyyY....",
  ".....YYyyyyyyYY.....",
  ".......YYYYYY.......",
  "....................",
];

const remap = (rows, map) => rows.map((row) => row.replace(/./g, (ch) => map[ch] || ch));

// Same medal, with a tiny gate (red + blue flags on poles) in place of the diamond
const GATE_MEDAL = MEDAL.map(
  (row, y) =>
    ({
      9: "...YyykrryybbkyyY...",
      10: "...YyykrryybbkyyY...",
      11: "..YyyykyyyyyykyyyY..",
      12: "..YyyykyyyyyykyyyY..",
      13: "..YyyykyyyyyykyyyY..",
    })[y] || row
);

const BADGES = {
  "signed-up": {
    title: "Yeti, Set, Go: signed up",
    ...slope([
      "....................",
      "....................",
      ".....kk.............",
      ".....kknnnnn........",
      ".....kknnnnnnnn.....",
      ".....kknnnnnnnnnnn..",
      ".....kkNnnnnnnnnn...",
      ".....kkNNnnnnnn.....",
      ".....kkNNNnnn.......",
      ".....kkNNN..........",
      ".....kk.............",
      ".....kk.............",
      ".....kk.............",
      ".....kk.............",
      ".....kk.............",
      ".....kk.............",
      "....gkkg............",
      "....................",
      "....................",
      "....................",
    ]),
  },
  halfway: {
    title: "Halfway Down: 12 gates cleared",
    ...slope([
      "....................",
      "....................",
      "..kk............kk..",
      "..kkrrrr....bbbbkk..",
      "..kkrrrr....bbbbkk..",
      "..kkRrrr....Dbbbkk..",
      "..kkRRrr....DDbbkk..",
      "..kk............kk..",
      "..kk.....gg.....kk..",
      "..kk............kk..",
      "..kk.....gg.....kk..",
      "..kk............kk..",
      "..kk.....gg.....kk..",
      "..kk............kk..",
      "..kk.....gg.....kk..",
      "..kk............kk..",
      ".gkkg..........gkkg.",
      "....................",
      "....................",
      "....................",
    ]),
  },
  "full-run": {
    title: "Full Run: all 24 gates cleared",
    ...slope([
      "....................",
      ".kk..............kk.",
      ".kkkkkkkkkkkkkkkkkk.",
      ".kkwwkkwwkkwwkkwwkk.",
      ".kkwwkkwwkkwwkkwwkk.",
      ".kkkkwwkkwwkkwwkkkk.",
      ".kkkkwwkkwwkkwwkkkk.",
      ".kkwwkkwwkkwwkkwwkk.",
      ".kkwwkkwwkkwwkkwwkk.",
      ".kk..............kk.",
      ".kk..............kk.",
      ".kk..............kk.",
      ".kk..............kk.",
      ".kk..............kk.",
      ".kk......gg......kk.",
      ".kk.....gg.......kk.",
      "gkkg....gg......gkkg",
      ".........gg.........",
      "..........gg........",
      "....................",
    ]),
  },
  "fresh-tracks": {
    title: "Fresh Tracks: 12 gates cleared on time",
    ...slope([
      "....................",
      "....................",
      ".......yyyy.........",
      ".....yyyyyyyy.......",
      "....yyyyyyyyyy......",
      "....yyyyooyyyy......",
      "....yyyyooyyyy......",
      "....yyyyyyyyyy......",
      ".....yyyyyyyy.......",
      ".......yyyy.........",
      "....................",
      "....................",
      "....................",
      "....................",
      "......gg....gg......",
      ".....gg....gg.......",
      ".....gg....gg.......",
      "......gg....gg......",
      ".......gg....gg.....",
      ".......gg....gg.....",
    ]),
  },
  "all-tracks": {
    title: "Santa, Reindeer & Elf: all three tracks",
    ...slope([
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
      "..y.y...y.y...y.y...",
      "...y.....y.....y....",
      ".rryrr.nnynn.bbybb..",
      ".yyyyy.yyyyy.yyyyy..",
      ".rryrr.nnynn.bbybb..",
      ".rryrr.nnynn.bbybb..",
      ".rryrr.nnynn.bbybb..",
      ".rryrr.nnynn.bbybb..",
      ".rryrr.nnynn.bbybb..",
      ".RRRRR.NNNNN.DDDDD..",
      "....................",
      "....................",
    ]),
  },
  "inner-yeti": {
    title: "Inner Yeti: every meditation finished",
    ...paper([
      ".........bb.........",
      ".......b.bb.b.......",
      "........bbbb........",
      "...B.....bb.....B...",
      "....B....bb....B....",
      ".....B...bb...B.....",
      "......B..bb..B......",
      ".b.....B.bb.B.....b.",
      "..b......bb......b..",
      ".bbbbbbbbwwbbbbbbbb.",
      ".bbbbbbbbwwbbbbbbbb.",
      "..b......bb......b..",
      ".b.....B.bb.B.....b.",
      "......B..bb..B......",
      ".....B...bb...B.....",
      "....B....bb....B....",
      "...B.....bb.....B...",
      "........bbbb........",
      ".......b.bb.b.......",
      ".........bb.........",
    ]),
  },
  "yeti-spotter": {
    title: "Yeti Spotter: caught the Yeti 24 times",
    ...slope([
      "....................",
      "....................",
      "......gggggggg......",
      "....ggwwwwwwwwgg....",
      "...gwwwwwwwwwwwwg...",
      "..gwwwwwwwwwwwwwwg..",
      "..gwwwkkwwwwkkwwwg..",
      "..gwwwkkwwwwkkwwwg..",
      "..gwwwwwwwwwwwwwwg..",
      "..gwwwwwwggwwwwwwg..",
      "..gwwwwwwwwwwwwwwg..",
      "..gwwwrrrrrrrrrwwg..",
      "..gwwwrwrwrwrwrwwg..",
      "..gwwwrrrrrrrrrwwg..",
      "...gwwwwwwwwwwwwg...",
      "....ggwwwwwwwwgg....",
      "......gggggggg......",
      "....................",
      "....................",
      "....................",
    ]),
  },
  escaped: {
    title: "We Escaped the Yeti: crew goal reached",
    ...slope([
      "....................",
      "....................",
      "........k.......yyy.",
      "........krrr...yyyyy",
      "........krrr...yyyyy",
      "........k.......yyy.",
      ".......www..........",
      "......wwwww.........",
      ".....wwwwwww........",
      "....wwwwGwwww.......",
      "...gggwwwwwggg......",
      "..ggggggwwwggggg....",
      ".gggggggggggggggg...",
      "ggggggggggggggggggg.",
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
      "....................",
    ]),
  },
  "ski-gold": { title: "Yeti, Set, Ski: 1st place", ...slope(MEDAL) },
  "ski-silver": { title: "Yeti, Set, Ski: 2nd place", ...slope(remap(MEDAL, { y: "S", Y: "g" })) },
  "ski-bronze": { title: "Yeti, Set, Ski: 3rd place", ...slope(remap(MEDAL, { y: "Z", Y: "z" })) },
  "gates-gold": { title: "Most Gates: 1st place", ...slope(GATE_MEDAL) },
  "gates-silver": {
    title: "Most Gates: 2nd place",
    ...slope(remap(GATE_MEDAL, { y: "S", Y: "g" })),
  },
  "gates-bronze": {
    title: "Most Gates: 3rd place",
    ...slope(remap(GATE_MEDAL, { y: "Z", Y: "z" })),
  },
};

function backgroundAt(bg, y) {
  if (bg === "paper") return PALETTE.w;
  return y >= 14 ? PALETTE.s : PALETTE.c;
}

function rect(x, y, w, h, fill) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

function frame() {
  const t = SIZE + FRAME * 2;
  return [
    rect(0, 0, t, t, FRAME_COLORS.mid),
    rect(0, 0, t - 1, 1, FRAME_COLORS.light),
    rect(0, 0, 1, t - 1, FRAME_COLORS.light),
    rect(0, t - 1, t, 1, FRAME_COLORS.darker),
    rect(t - 1, 0, 1, t, FRAME_COLORS.darker),
    rect(1, t - 2, t - 2, 1, FRAME_COLORS.dark),
    rect(t - 2, 1, 1, t - 2, FRAME_COLORS.dark),
  ].join("");
}

// Horizontal runs of one color become a single rect
function picture({ bg, rows }) {
  if (rows.length !== SIZE || rows.some((r) => r.length !== SIZE)) {
    throw new Error(`Grid must be ${SIZE}×${SIZE}`);
  }
  const out = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < SIZE) {
      const ch = row[x];
      let end = x;
      while (end < SIZE && row[end] === ch) end++;
      const fill = ch === "." ? backgroundAt(bg, y) : PALETTE[ch];
      if (!fill) throw new Error(`Unknown palette letter "${ch}"`);
      out.push(rect(x + FRAME, y + FRAME, end - x, 1, fill));
      x = end;
    }
  });
  return out.join("");
}

function svg(name, badge) {
  const t = SIZE + FRAME * 2;
  const title = badge.title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${t * 4}" height="${t * 4}" shape-rendering="crispEdges">` +
    `<title>${title}</title>${frame()}${picture(badge)}</svg>\n`
  );
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [name, badge] of Object.entries(BADGES)) {
  fs.writeFileSync(path.join(OUT_DIR, `${name}.svg`), svg(name, badge));
  console.log(`wrote ${name}.svg`);
}
