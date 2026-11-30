// Original pixel sprites for the ski game, drawn from character grids.
// Each frame's size is measured from its grid, so the engine (hitboxes) and the
// renderer (drawImage at native size) always agree. No anti-aliasing, no scaling art.

const PALETTE = {
  K: "#1b2330", // outline / boots / claws
  S: "#f3c39a", // skin
  H: "#d7263d", // beanie
  W: "#ffffff", // pompom
  V: "#6fd3ff", // goggles
  G: "#2e9e44", // jacket
  g: "#1d6b2c", // jacket shade
  N: "#23395b", // pants
  O: "#ff8c1a", // skis
  P: "#7a8491", // poles
  // Snow monster
  F: "#eef5fb", // fur
  f: "#bcd3e6", // fur shade
  L: "#6b86a6", // fur outline
  B: "#2b4c7e", // face
  Y: "#ffd000", // eyes
  h: "#d9c9a3", // horns
  M: "#8c1c14", // mouth
  Z: "#ffffff", // teeth
  // Scenery
  E: "#2f7d32", // pine
  e: "#1b5e20", // pine shade
  C: "#ffffff", // snow on branches
  U: "#7b4a26", // bark
  u: "#c8955a", // cut wood
  D: "#6b4a2b", // dead branches
  R: "#8d939a", // rock
  r: "#5f666e", // rock shade
  Q: "#c3c8cd", // rock highlight
  m: "#b8c6d4", // mogul
  n: "#dfe7ef", // mogul highlight
  1: "#e53935",
  2: "#fb8c00",
  3: "#fdd835",
  4: "#43a047",
  5: "#1e88e5",
  6: "#8e24aa",
};

// Heading 0 = straight downhill. Left frames: l1 diagonal, l2 hard, l3 stopped sideways.
const SKIER = {
  "skier-0": [
    "....KWK....",
    "...KHHHK...",
    "..KHHHHHK..",
    "..KVVVVVK..",
    "..KSSSSSK..",
    "...KSSSK...",
    "..KGGGGGK..",
    ".PGGgGgGGP.",
    ".PGGGGGGGP.",
    ".P.GGGGG.P.",
    ".P.NNNNN.P.",
    ".P.NN.NN.P.",
    ".P.NN.NN.P.",
    "...KK.KK...",
    "...OO.OO...",
    "...OO.OO...",
    "...OO.OO...",
    "...OO.OO...",
  ],
  "skier-l1": [
    "......KWK.....",
    ".....KHHHK....",
    "....KHHHHHK...",
    "....KVVVVSK...",
    "....KSSSSSK...",
    ".....KSSSK....",
    "....KGGGGGK...",
    "...PGGgGGGGP..",
    "...PGGGGGgG.P.",
    "..P.GGGGGG..P.",
    "..P.NNNNNN....",
    "..P.NNN.NN....",
    "...NNN..NN....",
    "..KK...KK.....",
    ".OO...OO......",
    ".OO..OO.......",
    "OO..OO........",
    "O...O.........",
  ],
  "skier-l2": [
    ".......KWK......",
    "......KHHHK.....",
    ".....KHHHHHK....",
    ".....KVVVSSK....",
    ".....KSSSSSK....",
    "......KSSSK.....",
    ".....KGGGGGK....",
    "....PGGgGGGGP...",
    "...P.GGGGGgG.P..",
    "..P..GGGGGG...P.",
    ".....NNNNNN.....",
    "....NNN..NNN....",
    "...KK.....KK....",
    "OOOOOOOOOO......",
    "...OOOOOOOOOO...",
  ],
  "skier-l3": [
    "......KWK.....",
    ".....KHHHK....",
    "....KHHHHHK...",
    "....KVVSSSK...",
    "....KSSSSSK...",
    ".....KSSSK....",
    "....KGGGGGK...",
    "...KGGgGGGK...",
    "..P.GGGGGG.P..",
    "..P.GGGGGG.P..",
    "..P.NNNNNN.P..",
    "..P.NN..NN.P..",
    "..P.NN..NN.P..",
    "....KK..KK....",
    "OOOOOOOOOOOOO.",
    "..............",
    "OOOOOOOOOOOOO.",
  ],
  "skier-air": [
    "P....KWK....P",
    ".P..KHHHK..P.",
    "..PKHHHHHKP..",
    "..GKVVVVVKG..",
    "..GKSSSSSKG..",
    "...GKSSSKG...",
    "....GGGGG....",
    "....GgGgG....",
    "....GGGGG....",
    "....NNNNN....",
    "...NN...NN...",
    "..NN.....NN..",
    ".KK.......KK.",
    "OO.........OO",
    "O...........O",
  ],
  "skier-trick-spread": [
    ".....KWK.....",
    "....KHHHK....",
    "...KHHHHHK...",
    "...KVVVVVK...",
    "...KSSSSSK...",
    "P...KSSSK...P",
    ".PGGGGGGGGGP.",
    "..G.GgGgG.G..",
    "....GGGGG....",
    "...NNNNNNN...",
    "..NN.....NN..",
    ".NN.......NN.",
    "KK.........KK",
    "OO.........OO",
    "OO.........OO",
    "OO.........OO",
  ],
  "skier-trick-tuck": [
    "...KWK...",
    "..KHHHK..",
    ".KHHHHHK.",
    ".KVVVVVK.",
    ".KSSSSSK.",
    "PGGGGGGGP",
    "PGgGGGgGP",
    ".GNNNNNG.",
    ".NNNNNNN.",
    "OOOOOOOOO",
    "OOOOOOOOO",
  ],
  "skier-ouch": [
    "..Y.....Y....Y..",
    ".YYY...YYY..YYY.",
    "..Y.....Y....Y..",
    "................",
    "....O.....O.....",
    ".....O...O......",
    "......O.O.......",
    ".......O........",
    "PKWK..O.O.......",
    ".KHHHKKGGGGGNNNK",
    ".KHVVSKGgGGGNNNK",
    ".KHSSSKGGGGGNNNK",
    "..KKK..KKKKKKKK.",
  ],
  "skier-crash": [
    "....O.....O.....",
    ".....O...O......",
    "......O.O.......",
    ".......O........",
    "......O.O.......",
    ".....O...O......",
    "....O.....O.....",
    "PKWK............",
    ".KHHHKKGGGGGNNNK",
    ".KHVVSKGgGGGNNNK",
    ".KHSSSKGGGGGNNNK",
    "..KKK..KKKKKKKK.",
  ],
};
// Upside-down flip is the downhill frame turned over
SKIER["skier-trick-flip"] = [...SKIER["skier-0"]].reverse();
// Held pose (Space/Jump held in the air); defaults to the spread pose until a PNG is set
SKIER["skier-hold"] = SKIER["skier-trick-spread"];
// 360 spin: side view (mirrored for the left), then the back
SKIER["skier-trick-right"] = [
  "...KWK......",
  "..KHHHK.....",
  "..KHHHHK....",
  "..KHSSVK....",
  "...KSSSK....",
  "....KSK.....",
  "...KGGGK....",
  "..PGGGGGP...",
  "..PGgGGG.P..",
  "...GGGGG..P.",
  "...NNNN.....",
  "...NN.NN....",
  "...KK..KK...",
  "OOOOOOOOOOO.",
];
SKIER["skier-trick-back"] = [
  "....KWK....",
  "...KHHHK...",
  "..KHHHHHK..",
  "..KVVVVVK..",
  "..KUUUUUK..",
  "...KUUUK...",
  "..KGGGGGK..",
  ".PGGGgGGGP.",
  ".PGGGgGGGP.",
  ".P.GGgGG.P.",
  ".P.NNNNN.P.",
  ".P.NN.NN.P.",
  "...KK.KK...",
  "...OO.OO...",
  "...OO.OO...",
];

const MONSTER_HEAD = [
  "...h..........h...",
  "..hh..........hh..",
  "..hLLLLLLLLLLLLh..",
  "..LFFFFFFFFFFFFL..",
  ".LFFBBBBBBBBBBFFL.",
];
const EYES_OPEN = [".LFBBYYBBBBYYBBFL.", ".LFBBYKBBBBKYBBFL."];
const EYES_HAPPY = [".LFBKKKBBBBKKKBFL.", ".LFBBBBBBBBBBBBFL."];
const ARMS_UP_HEAD = [
  "KK..............KK",
  "LFK..h......h..KFL",
  ".LFKhh......hhKFL.",
  "..LFLLLLLLLLLLFL..",
  "..LFFFFFFFFFFFFL..",
  ".LFFBBBBBBBBBBFFL.",
];
const ARMS_UP_BODY = [
  "..LFFFFFFFFFFFFL..",
  "..LFfFFFFFFFFfFL..",
  "..LFfFFFFFFFFfFL..",
  "..LFFFfFFFFfFFFL..",
  "...LFFFFFFFFFFL...",
  "....LFFL..LFFL....",
  "....LFFL..LFFL....",
  "...KKKK....KKKK...",
];
const CHEW_BODY = [
  "LFfFKKFFFFFFKKFfFL",
  "LFfFFKFFFFFFKFFfFL",
  "LFfFFFFFFFFFFFFfFL",
  ".LFFFFfFFFFfFFFFL.",
  "..LFFFFFFFFFFFFL..",
  "...LFFFFFFFFFFL...",
  "....LFFL..LFFL....",
  "....LFFL..LFFL....",
  "...KKKK....KKKK...",
];

const MONSTER = {
  "monster-run-1": [
    ...MONSTER_HEAD,
    ...EYES_OPEN,
    ".LFBBBBBBBBBBBBFL.",
    ".LFFBMZZZZZZMBFFL.",
    "LFFFFBBBBBBBBFFFFL",
    "LFfFFFFFFFFFFFFfFL",
    "KFfFFFFFFFFFFFFfFL",
    "KKLFFFfFFFFfFFFfFL",
    "...LFFFFFFFFFFFLKK",
    "...LFFFfFFfFFFL..K",
    "....LFFFFFFFFL....",
    "...LFFL..LFFL.....",
    "..LFFL....LFFL....",
    ".LFFL......LFL....",
    ".KKK.......KKK....",
  ],
  "monster-run-2": [
    ...MONSTER_HEAD,
    ...EYES_OPEN,
    ".LFBBBBBBBBBBBBFL.",
    ".LFFBMZZZZZZMBFFL.",
    "LFFFFBBBBBBBBFFFFL",
    "LFfFFFFFFFFFFFFfFL",
    "LFfFFFFFFFFFFFFfFK",
    "LFfFFFfFFFFfFFFLKK",
    "KKLFFFFFFFFFFFFL..",
    "K..LFFFfFFfFFFL...",
    "....LFFFFFFFFL....",
    ".....LFFL..LFFL...",
    "....LFFL....LFFL..",
    "....LFL......LFFL.",
    "....KKK.......KKK.",
  ],
  "monster-grab": [
    ...ARMS_UP_HEAD,
    ...EYES_OPEN,
    ".LFBMMMMMMMMMMBFL.",
    ".LFBMZMZMZMZMZBFL.",
    ".LFBMMMMMMMMMMBFL.",
    "..LFBBBBBBBBBBFL..",
    ...ARMS_UP_BODY,
  ],
  "monster-chew-1": [
    ...MONSTER_HEAD,
    ...EYES_HAPPY,
    ".LFBBBBBBBBBBBOOO.",
    ".LFFBBMMMMBBOOFFL.",
    "LFFFFBBBBBBBBFFFFL",
    ...CHEW_BODY,
  ],
  "monster-chew-2": [
    ...MONSTER_HEAD,
    ...EYES_HAPPY,
    ".LFBBBBMMMMBBBBFL.",
    ".LFFBBMZZZZMBBFFL.",
    "LFFFFBBMMMMBBFFFFL",
    ...CHEW_BODY,
  ],
  "monster-cheer": [
    ...ARMS_UP_HEAD,
    ...EYES_HAPPY,
    ".LFBMBBBBBBBBMBFL.",
    ".LFBBMZZZZZZMBBFL.",
    "..LFBBMMMMMMBBFL..",
    ...ARMS_UP_BODY,
  ],
};

// Pine of `tiers` stacked triangles; each tier is a little wider than the one above
function pine(tiers, tierRows, trunkWidth, trunkRows) {
  const maxHalf = 1 + (tiers - 1) * 2 + tierRows - 1;
  const width = maxHalf * 2;
  const rows = [];
  for (let t = 0; t < tiers; t++) {
    for (let r = 0; r < tierRows; r++) {
      const half = 1 + t * 2 + r;
      const start = maxHalf - half;
      const cells = Array.from({ length: width }, (_, x) => {
        if (x < start || x >= maxHalf + half) return ".";
        if (t === tiers - 1 && r === tierRows - 1) return "e";
        if (x >= maxHalf + half - 2) return "e";
        if (r === 0 && t > 0 && x < start + 3) return "C";
        return "E";
      });
      rows.push(cells.join(""));
    }
  }
  const pad = ".".repeat(maxHalf - trunkWidth / 2);
  for (let i = 0; i < trunkRows; i++) rows.push(pad + "U".repeat(trunkWidth) + pad);
  return rows;
}

// Pixel grids stay one row per line
// prettier-ignore
const SCENERY = {
  pine: pine(3, 4, 2, 3),
  "pine-1": pine(4, 4, 2, 3),
  "pine-big": pine(5, 5, 4, 4),
  "tree-dead": [
    "...D.....D....",
    "...D..D..D....",
    "....D.D.D...D.",
    ".D...DDD...D..",
    "..D...DD..D...",
    "...DD.DD.D....",
    ".....DDDD.....",
    "......DD......",
    "..D...DD......",
    "...D..DD...D..",
    "....DDDD..D...",
    "......DDDD....",
    "......DD......",
    "......DD......",
    "......DD......",
    ".....DDDD.....",
  ],
  rock: [
    "....rRRRr.....",
    "..rRQQRRRRr...",
    ".rRQQRRRRRRr..",
    "rRRRRRRRRRRRr.",
    "rRRRRRRRRRRrrr",
    ".rrrrrrrrrrrr.",
  ],
  stump: [
    "..uuuuuu..",
    ".uUuuuuUu.",
    ".UUUUUUUU.",
    ".UUUUUUUU.",
    "UUUUUUUUUU",
    ".KKKKKKKK.",
  ],
  mogul: [
    ".....nnnnnnn......",
    "...nnmmmmmmmnn....",
    ".nnmmmmmmmmmmmnn..",
    "nmmmmmmmmmmmmmmmn.",
  ],
  ramp: [
    "..1111111111111111..",
    ".222222222222222222.",
    ".333333333333333333.",
    "44444444444444444444",
    "55555555555555555555",
    "66666666666666666666",
    "KKKKKKKKKKKKKKKKKKKK",
  ],
};

// Extra animation steps default to repeats until a PNG fills them in (sprite-files.js)
MONSTER["monster-run-3"] = MONSTER["monster-run-1"];
MONSTER["monster-chew-3"] = MONSTER["monster-chew-1"];
MONSTER["monster-chew-4"] = MONSTER["monster-chew-2"];
MONSTER["monster-chew-5"] = MONSTER["monster-chew-1"];

const GRIDS = { ...SKIER, ...MONSTER, ...SCENERY };
// Matching turn frames: a PNG for one side is flipped for the other (see loadSprites)
const MIRRORED = {
  "skier-r1": "skier-l1",
  "skier-r2": "skier-l2",
  "skier-r3": "skier-l3",
  "skier-trick-left": "skier-trick-right",
};

function gridSize(rows) {
  return [Math.max(...rows.map((row) => row.length)), rows.length];
}

function paint(rows, mirror) {
  const [w, h] = gridSize(rows);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = PALETTE[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(mirror ? w - 1 - x : x, y, 1, 1);
    }
  });
  return { image: canvas, w, h };
}

// { name: { image, w, h } } painted once at load
export function buildSprites() {
  const sprites = {};
  for (const [name, rows] of Object.entries(GRIDS)) sprites[name] = paint(rows, false);
  for (const [name, source] of Object.entries(MIRRORED)) {
    sprites[name] = paint(GRIDS[source], true);
  }
  return sprites;
}

// Every name a PNG can replace (see sprite-files.js)
export const SPRITE_NAMES = [...Object.keys(GRIDS), ...Object.keys(MIRRORED)];

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${src}`));
    img.src = src;
  });
}

function mirrorSprite({ image, w, h, fromFile }) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(image, 0, 0);
  return { image: canvas, w, h, fromFile };
}

// Built-in sprites with any PNGs from `files` swapped in. Sizes come from the PNG
// (times its optional scale), so hitboxes follow the new art. A replaced turn frame
// (left or right) is mirrored for the other side unless that side has its own PNG.
// A PNG that fails to load falls back to the built-in sprite with a console warning.
export async function loadSprites(files = {}) {
  const sprites = buildSprites();
  const replaced = new Set();
  await Promise.all(
    Object.entries(files).map(async ([name, entry]) => {
      if (!sprites[name]) {
        console.warn(`Ski sprite "${name}" isn't a sprite name; ignoring it.`);
        return;
      }
      const { src, scale = 1 } = typeof entry === "string" ? { src: entry } : entry || {};
      try {
        const img = await loadImage(src);
        sprites[name] = {
          image: img,
          w: Math.max(1, Math.round(img.naturalWidth * scale)),
          h: Math.max(1, Math.round(img.naturalHeight * scale)),
          fromFile: true,
        };
        replaced.add(name);
      } catch (err) {
        console.warn(`Ski sprite "${name}": ${err.message}; using the built-in one.`);
      }
    })
  );
  // Whichever turn side has a PNG is flipped for the other side, unless both have one
  for (const [a, b] of Object.entries(MIRRORED)) {
    if (replaced.has(b) && !replaced.has(a)) sprites[a] = mirrorSprite(sprites[b]);
    if (replaced.has(a) && !replaced.has(b)) sprites[b] = mirrorSprite(sprites[a]);
  }
  return sprites;
}

// { name: [w, h] } from loaded sprites, for the engine's hitboxes
export function sizesOf(sprites) {
  const sizes = {};
  for (const [name, sprite] of Object.entries(sprites)) sizes[name] = [sprite.w, sprite.h];
  return sizes;
}
