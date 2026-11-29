#!/usr/bin/env node
// Slices the SkiFree sheets in images/advent/ into one transparent PNG per sprite (images/advent/sprites/).
// Sprites are found as clusters of non-background pixels; only background white connected to the sprite's
// bounding box edge turns transparent, so white inside outlined sprites (yeti, snow) stays white.
// Usage: node scripts/slice-advent-sprites.js   (then open /images/advent/sprites/contact.html to review)
const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");

const SRC = path.join(__dirname, "..", "images", "advent");
const OUT = path.join(SRC, "sprites");
// creditFrom: first sprite id number that's part of the sheet's "ripped by" text (everything after is text)
const SHEETS = [
  {
    file: "PC _ Computer - SkiFree - Miscellaneous - Characters.png",
    prefix: "char",
    creditFrom: 80,
  },
  { file: "PC _ Computer - SkiFree - Miscellaneous - Objects.png", prefix: "obj", creditFrom: 33 },
];
// Divider line colors on the sheets
const SEPARATORS = new Set(["a8e61d", "2f3699"]);
// Parts closer than this many pixels are treated as one sprite (skis, scarves, etc.)
const MERGE_GAP = 2;
// Sprite ids from contact.html -> file name. Unnamed sprites keep their numbered file.
const NAMES = {
  "char-02": "skier",
  "char-05": "skier-left",
  "char-06": "skier-arms-up",
  "char-08": "skier-side",
  "char-07": "skier-crash",
  "char-35": "skier-other",
  "char-16": "yeti",
  "char-17": "yeti-cheer",
  "char-24": "yeti-run-1",
  "char-25": "yeti-run-2",
  "obj-01": "lift-tower",
  "obj-04": "tree",
  "obj-02": "tree-2",
  "obj-17": "tree-big",
  "obj-21": "tree-dead",
  "obj-11": "rock",
  "obj-12": "stump",
  "obj-08": "mogul",
  "obj-09": "mogul-small",
  "obj-25": "start",
  "obj-26": "finish",
};
// Yeti-only frames: his fur is gray, so any pure white is background trapped inside the outline
// (hand loop, between the legs). Frames with a skier in them keep their white.
const WHITE_IS_BACKGROUND = new Set([
  "char-16",
  "char-17",
  "char-22",
  "char-23",
  "char-24",
  "char-25",
]);

// Animation strips: frames packed left to right in equal cells, bottom-centered (for steps() animations)
const STRIPS = {
  "dog-walk": ["char-28", "char-29"],
  "dog-woof": ["char-26", "char-27"],
  "yeti-run": ["char-24", "char-25"],
  "yeti-chase": ["char-22", "char-17", "char-16", "char-23"],
  "skier-xc": ["char-09", "char-12", "char-13"],
  // Crew stats meter stages (see METER_STAGES in js/constants/advent.js)
  "meter-teeth": ["char-24", "char-25"],
  "meter-eat-1": ["char-18"],
  "meter-eat-2": ["char-19"],
  "meter-eat-3": ["char-20"],
  "meter-eat-4": ["char-21"],
  "meter-stab": ["char-78"],
  "meter-jump": ["char-03", "char-10"],
};

const hex = (d, i) =>
  [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");

function slice({ file, prefix, creditFrom }) {
  const png = PNG.sync.read(fs.readFileSync(path.join(SRC, file)));
  const { width: w, height: h, data } = png;
  const isBg = (x, y) => {
    const k = hex(data, (y * w + x) * 4);
    return k === "ffffff" || SEPARATORS.has(k);
  };

  // 8-connected components of sprite pixels
  const label = new Int32Array(w * h).fill(-1);
  const boxes = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (label[y * w + x] !== -1 || isBg(x, y)) continue;
      const box = { x0: x, y0: y, x1: x, y1: y };
      const stack = [[x, y]];
      label[y * w + x] = boxes.length;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        box.x0 = Math.min(box.x0, cx);
        box.y0 = Math.min(box.y0, cy);
        box.x1 = Math.max(box.x1, cx);
        box.y1 = Math.max(box.y1, cy);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            if (label[ny * w + nx] !== -1 || isBg(nx, ny)) continue;
            label[ny * w + nx] = boxes.length;
            stack.push([nx, ny]);
          }
        }
      }
      boxes.push(box);
    }
  }

  // Merge nearby boxes until stable
  let merged = boxes.map((b) => ({ ...b }));
  for (let changed = true; changed; ) {
    changed = false;
    outer: for (let i = 0; i < merged.length; i++) {
      for (let j = i + 1; j < merged.length; j++) {
        const a = merged[i];
        const b = merged[j];
        if (
          a.x0 - MERGE_GAP <= b.x1 &&
          b.x0 - MERGE_GAP <= a.x1 &&
          a.y0 - MERGE_GAP <= b.y1 &&
          b.y0 - MERGE_GAP <= a.y1
        ) {
          merged[i] = {
            x0: Math.min(a.x0, b.x0),
            y0: Math.min(a.y0, b.y0),
            x1: Math.max(a.x1, b.x1),
            y1: Math.max(a.y1, b.y1),
          };
          merged.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  merged = merged
    .filter((b) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) >= 9)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);

  return merged.slice(0, creditFrom - 1).map((b, n) => {
    const id = `${prefix}-${String(n + 1).padStart(2, "0")}`;
    const bw = b.x1 - b.x0 + 1;
    const bh = b.y1 - b.y0 + 1;
    const out = new PNG({ width: bw, height: bh });
    const clear = new Uint8Array(bw * bh);
    const clearWhite = WHITE_IS_BACKGROUND.has(id);
    // Flood background in from the box edges
    const stack = [];
    for (let x = 0; x < bw; x++) stack.push([x, 0], [x, bh - 1]);
    for (let y = 0; y < bh; y++) stack.push([0, y], [bw - 1, y]);
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || y < 0 || x >= bw || y >= bh || clear[y * bw + x]) continue;
      if (!isBg(b.x0 + x, b.y0 + y)) continue;
      clear[y * bw + x] = 1;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const si = ((b.y0 + y) * w + (b.x0 + x)) * 4;
        const oi = (y * bw + x) * 4;
        const sep = SEPARATORS.has(hex(data, si));
        out.data[oi] = data[si];
        out.data[oi + 1] = data[si + 1];
        out.data[oi + 2] = data[si + 2];
        out.data[oi + 3] =
          clear[y * bw + x] || sep || (clearWhite && hex(data, si) === "ffffff") ? 0 : 255;
      }
    }
    const name = NAMES[id] || id;
    fs.writeFileSync(path.join(OUT, `${name}.png`), PNG.sync.write(out));
    return { id, name, w: bw, h: bh, png: out };
  });
}

function writeStrip(name, frames) {
  const cw = Math.max(...frames.map((f) => f.w));
  const ch = Math.max(...frames.map((f) => f.h));
  const strip = new PNG({ width: cw * frames.length, height: ch });
  frames.forEach((f, i) =>
    PNG.bitblt(f.png, strip, 0, 0, f.w, f.h, i * cw + Math.floor((cw - f.w) / 2), ch - f.h)
  );
  fs.writeFileSync(path.join(OUT, `${name}.png`), PNG.sync.write(strip));
  return {
    id: `strip: ${frames.map((f) => f.id).join(" + ")}`,
    name,
    w: cw * frames.length,
    h: ch,
  };
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sliced = SHEETS.flatMap(slice);
const byId = Object.fromEntries(sliced.map((s) => [s.id, s]));
const strips = Object.entries(STRIPS).map(([name, ids]) =>
  writeStrip(
    name,
    ids.map((id) => byId[id])
  )
);
const sprites = [...sliced, ...strips];

const cells = sprites
  .map(
    (s) => `<figure><img src="${s.name}.png" width="${s.w * 3}" height="${s.h * 3}" alt="" />
    <figcaption>${s.id}${s.name !== s.id ? ` = ${s.name}` : ""}<br />${s.w}×${s.h}</figcaption></figure>`
  )
  .join("\n");
fs.writeFileSync(
  path.join(OUT, "contact.html"),
  `<!doctype html><meta charset="utf-8"><title>Advent sprites</title>
<style>
  body { font: 12px monospace; display: flex; flex-wrap: wrap; gap: 12px; padding: 12px;
    background: repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px; }
  figure { margin: 0; padding: 6px; background: rgba(255,255,255,.7); text-align: center; }
  img { display: block; margin: 0 auto 4px; image-rendering: pixelated; }
</style>
${cells}`
);
console.log(`Wrote ${sprites.length} sprites to ${path.relative(process.cwd(), OUT)}/`);
