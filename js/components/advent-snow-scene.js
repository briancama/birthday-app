// Looping pixel-art winter night for the rest-day meditation: banded sky, moon, twinkling stars,
// four drifting mountain ridges, a cabin with a lit window and chimney smoke, and three depths
// of falling snow. Drawn at low resolution and scaled up (image-rendering: pixelated) so it reads
// retro, not realistic. Ridges are periodic over the loop width, so the drift never seams.

const PALETTE = {
  sky: ["#0a1033", "#0f1844", "#152054", "#1c2a66", "#253578", "#304189", "#3f4f98", "#5560a6", "#6f70b0"],
  star: "#e8ecff",
  moon: "#f4f1dc",
  moonShade: "#ddd7b6",
  halo: "rgba(244, 241, 220, 0.07)",
  ridges: [
    { fill: "#8a92c8", snow: "#d3d8f2" },
    { fill: "#626ca6", snow: "#c8cfee" },
    { fill: "#3d4685", snow: "#dce2f7" },
    { fill: "#252d5e", snow: "#eaeefc" },
  ],
  tree: "#141c3b",
  treeSnow: "#d8e0f8",
  ground: "#e4eafb",
  groundShade: "#b8c3e8",
  cabin: "#3a2838",
  cabinDark: "#2a1c29",
  roof: "#f1f4ff",
  window: "#ffcc4d",
  windowGlow: "rgba(255, 204, 77, 0.16)",
  smoke: "#c9cfe6",
  flake: "#ffffff",
};

// Back to front. base/amp are fractions of the canvas height; cap = how high (0..1) snow starts;
// speed = drift in low-res px per second; trees = pines per px of loop width.
const RIDGES = [
  { base: 0.56, amp: 0.2, speed: 0.5, cap: 0.55, trees: 0 },
  { base: 0.64, amp: 0.16, speed: 1.1, cap: 0.6, trees: 0 },
  { base: 0.73, amp: 0.11, speed: 2, cap: 0.72, trees: 0.05 },
  { base: 0.82, amp: 0.07, speed: 3.2, cap: 1.1, trees: 0.09 },
];
const GROUND_Y = 0.9;
// Snowflakes per low-res pixel of area, per depth (far, mid, near)
const FLAKES = [
  { density: 0.0011, size: 1, fall: [5, 9], sway: 1.5, alpha: 0.5 },
  { density: 0.0007, size: 1, fall: [10, 16], sway: 2.5, alpha: 0.85 },
  { density: 0.00028, size: 2, fall: [18, 28], sway: 4, alpha: 1 },
];
// Target low-res height: smaller = chunkier pixels
const TARGET_HEIGHT = 210;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Triangle wave in [0, 1], peaking at t = 0.5 (pointy SkiFree-ish peaks)
function tri(t) {
  return 1 - 2 * Math.abs(t - Math.floor(t) - 0.5);
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function fillCircle(g, cx, cy, r, color) {
  g.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    g.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
  }
}

function drawPine(g, x, baseY, size) {
  for (let row = 0; row < size; row++) {
    const half = Math.floor(row * 0.55 + 0.5);
    g.fillStyle = row < 2 ? PALETTE.treeSnow : PALETTE.tree;
    g.fillRect(x - half, baseY - size + row, half * 2 + 1, 1);
  }
  g.fillStyle = PALETTE.tree;
  g.fillRect(x, baseY, 1, 1);
}

class SnowScene {
  constructor(canvas, { seed = 1, reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.seed = seed;
    this.reducedMotion = reducedMotion;
    this.raf = 0;
    this.last = 0;
    this.time = 0;
    this.tick = (now) => this.frame(now);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement || canvas);
    this.resize();
  }

  start() {
    if (this.reducedMotion || this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver.disconnect();
  }

  // ── Layout (re-runs on resize) ─────────────────────────────────────────────

  resize() {
    const box = (this.canvas.parentElement || this.canvas).getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scale = Math.max(2, Math.round(box.height / TARGET_HEIGHT));
    const w = Math.ceil(box.width / scale);
    const h = Math.ceil(box.height / scale);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    // Whole-number scale keeps the pixels square; the stage clips the overhang
    this.canvas.style.width = `${w * scale}px`;
    this.canvas.style.height = `${h * scale}px`;
    this.ctx.imageSmoothingEnabled = false;
    this.build();
    this.draw();
  }

  build() {
    const { w, h } = this;
    const rand = mulberry32(this.seed * 7919);
    // Ridges repeat every loopW px; at least the canvas width so one copy plus a wrap covers it
    this.loopW = Math.max(w, 320);
    this.sky = this.buildSky(rand);
    this.ridges = RIDGES.map((r, i) => this.buildRidge(r, PALETTE.ridges[i], rand));
    this.ground = this.buildGround(rand);
    this.stars = Array.from({ length: Math.round(w * h * 0.0016) }, () => ({
      x: Math.floor(rand() * w),
      y: Math.floor(rand() * h * 0.5),
      phase: rand() * Math.PI * 2,
      speed: 0.4 + rand() * 1.4,
      big: rand() < 0.08,
    }));
    this.flakes = FLAKES.map((f) =>
      Array.from({ length: Math.max(8, Math.round(w * h * f.density)) }, () => ({
        x: rand() * w,
        y: rand() * h,
        fall: f.fall[0] + rand() * (f.fall[1] - f.fall[0]),
        phase: rand() * Math.PI * 2,
        freq: 0.3 + rand() * 0.6,
      }))
    );
    this.smoke = Array.from({ length: 7 }, (_, i) => ({ age: i / 7, drift: rand() }));
  }

  buildSky(rand) {
    const { w, h } = this;
    const c = makeCanvas(w, h);
    const g = c.getContext("2d");
    const bands = PALETTE.sky;
    const skyH = Math.ceil(h * 0.85);
    // Posterized bands with a dithered row at each seam
    for (let i = 0; i < bands.length; i++) {
      const y0 = Math.floor((i / bands.length) * skyH);
      const y1 = i === bands.length - 1 ? h : Math.floor(((i + 1) / bands.length) * skyH);
      g.fillStyle = bands[i];
      g.fillRect(0, y0, w, y1 - y0);
      if (i > 0) {
        g.fillStyle = bands[i - 1];
        for (let x = 0; x < w; x += 2) g.fillRect(x, y0, 1, 1);
      }
    }
    // Moon with two soft halo rings and a few craters
    const r = Math.max(5, Math.round(h * 0.055));
    const mx = Math.round(w * (0.68 + rand() * 0.14));
    const my = Math.round(h * 0.17);
    fillCircle(g, mx, my, Math.round(r * 2.6), PALETTE.halo);
    fillCircle(g, mx, my, Math.round(r * 1.7), PALETTE.halo);
    fillCircle(g, mx, my, r, PALETTE.moon);
    g.fillStyle = PALETTE.moonShade;
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * r * 0.6;
      const cr = Math.max(1, Math.round(r * (0.12 + rand() * 0.12)));
      g.fillRect(Math.round(mx + Math.cos(a) * d), Math.round(my + Math.sin(a) * d), cr, cr);
    }
    return c;
  }

  buildRidge(cfg, colors, rand) {
    const { h, loopW } = this;
    const c = makeCanvas(loopW, h);
    const g = c.getContext("2d");
    // Integer frequencies keep the ridge periodic over loopW
    const terms = Array.from({ length: 3 }, (_, i) => ({
      k: 2 + Math.floor(rand() * (3 + i * 3)),
      p: rand(),
      a: 1 / (i + 1),
    }));
    const total = terms.reduce((s, t) => s + t.a, 0);
    const heightAt = (x) =>
      terms.reduce((s, t) => s + t.a * tri((t.k * x) / loopW + t.p), 0) / total;
    const ys = new Array(loopW);
    for (let x = 0; x < loopW; x++) {
      const v = heightAt(x);
      const y = Math.round(h * cfg.base - h * cfg.amp * v);
      ys[x] = y;
      g.fillStyle = colors.fill;
      g.fillRect(x, y, 1, h - y);
      if (v > cfg.cap) {
        const depth = Math.round((v - cfg.cap) * h * cfg.amp * 1.4) + (rand() < 0.35 ? 1 : 0);
        g.fillStyle = colors.snow;
        g.fillRect(x, y, 1, depth);
      }
    }
    // Pines along the ridge, also drawn one loop over on each side so they wrap cleanly
    const count = Math.round(loopW * cfg.trees);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rand() * loopW);
      const size = 3 + Math.floor(rand() * (cfg.base > 0.78 ? 7 : 4));
      for (const ox of [x, x - loopW, x + loopW]) drawPine(g, ox, ys[x] + 1, size);
    }
    return { canvas: c, speed: cfg.speed };
  }

  buildGround(rand) {
    const { w, h } = this;
    const c = makeCanvas(w, h);
    const g = c.getContext("2d");
    const top = Math.round(h * GROUND_Y);
    const k = 1 + Math.floor(rand() * 2);
    const p = rand();
    const groundAt = (x) => top - Math.round(Math.sin(((x / w) * k + p) * Math.PI * 2) * h * 0.012);
    for (let x = 0; x < w; x++) {
      const y = groundAt(x);
      g.fillStyle = PALETTE.groundShade;
      g.fillRect(x, y, 1, 1);
      g.fillStyle = PALETTE.ground;
      g.fillRect(x, y + 1, 1, h - y);
    }
    // Cabin on the snowbank, left of center
    const cw = Math.max(14, Math.round(h * 0.09));
    const ch = Math.round(cw * 0.62);
    const cx = Math.round(w * 0.24);
    const floor = groundAt(cx + Math.round(cw / 2)) + 2;
    const wallTop = floor - ch;
    g.fillStyle = PALETTE.cabin;
    g.fillRect(cx, wallTop, cw, ch);
    g.fillStyle = PALETTE.cabinDark;
    for (let y = wallTop + 2; y < floor; y += 3) g.fillRect(cx, y, cw, 1);
    // Snowy roof: stepped triangle overhanging the walls
    const roofH = Math.round(cw * 0.45);
    for (let row = 0; row < roofH; row++) {
      const half = Math.round(((row + 1) / roofH) * (cw / 2 + 2));
      g.fillStyle = PALETTE.roof;
      g.fillRect(Math.round(cx + cw / 2 - half), wallTop - roofH + row, half * 2, 1);
    }
    const chimX = cx + Math.round(cw * 0.7);
    const chimTop = wallTop - roofH - 1;
    g.fillStyle = PALETTE.cabinDark;
    g.fillRect(chimX, chimTop, 2, roofH - 1);
    g.fillStyle = PALETTE.roof;
    g.fillRect(chimX - 1, chimTop, 4, 1);
    const door = {
      x: cx + Math.round(cw * 0.62),
      h: Math.round(ch * 0.6),
      w: Math.max(2, Math.round(cw * 0.18)),
    };
    g.fillStyle = PALETTE.cabinDark;
    g.fillRect(door.x, floor - door.h, door.w, door.h);
    // The window flickers, so it's drawn per frame
    this.cabin = {
      window: {
        x: cx + Math.round(cw * 0.16),
        y: wallTop + Math.round(ch * 0.22),
        size: Math.max(3, Math.round(cw * 0.24)),
      },
      chimney: { x: chimX, y: chimTop - 1 },
    };
    return c;
  }

  // ── Frame ─────────────────────────────────────────────────────────────────

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  }

  wind() {
    const t = this.time;
    return Math.sin(t * 0.07) * 3 + Math.sin(t * 0.023 + 1) * 2;
  }

  update(dt) {
    const { w, h } = this;
    const wind = this.wind();
    this.flakes.forEach((layer, i) => {
      const depth = FLAKES[i];
      for (const f of layer) {
        f.y += f.fall * dt;
        f.x += (wind * (0.5 + i * 0.4) + Math.cos(this.time * f.freq + f.phase) * depth.sway) * dt;
        if (f.y > h) {
          f.y -= h + 2;
          f.x = Math.random() * w;
        }
        if (f.x < -2) f.x += w + 4;
        else if (f.x > w + 2) f.x -= w + 4;
      }
    });
    for (const s of this.smoke) {
      s.age += dt / 9;
      if (s.age >= 1) {
        s.age -= 1;
        s.drift = Math.random();
      }
    }
  }

  draw() {
    if (!this.sky) return;
    const { ctx, w, time } = this;
    ctx.drawImage(this.sky, 0, 0);

    ctx.fillStyle = PALETTE.star;
    for (const s of this.stars) {
      const tw = this.reducedMotion ? 1 : Math.sin(time * s.speed + s.phase);
      if (tw < -0.35) continue;
      ctx.globalAlpha = tw > 0.6 ? 1 : 0.55;
      ctx.fillRect(s.x, s.y, 1, 1);
      if (s.big && tw > 0.6) {
        ctx.globalAlpha = 0.45;
        ctx.fillRect(s.x - 1, s.y, 3, 1);
        ctx.fillRect(s.x, s.y - 1, 1, 3);
      }
    }
    ctx.globalAlpha = 1;

    this.ridges.forEach((r, i) => {
      const off = Math.floor((time * r.speed) % this.loopW);
      ctx.drawImage(r.canvas, -off, 0);
      if (this.loopW - off < w) ctx.drawImage(r.canvas, this.loopW - off, 0);
      // Far snow falls behind the nearer ridges, mid snow behind the cabin
      if (i === 0) this.drawFlakes(0);
      if (i === 2) this.drawFlakes(1);
    });

    ctx.drawImage(this.ground, 0, 0);
    this.drawCabinLights();
    this.drawSmoke();
    this.drawFlakes(2);
  }

  drawFlakes(i) {
    const { ctx } = this;
    const depth = FLAKES[i];
    ctx.globalAlpha = depth.alpha;
    ctx.fillStyle = PALETTE.flake;
    for (const f of this.flakes[i]) {
      ctx.fillRect(Math.floor(f.x), Math.floor(f.y), depth.size, depth.size);
    }
    ctx.globalAlpha = 1;
  }

  drawCabinLights() {
    const { ctx, time } = this;
    const win = this.cabin.window;
    const flicker = this.reducedMotion
      ? 1
      : 0.82 + Math.sin(time * 2.3) * 0.08 + Math.sin(time * 7.1) * 0.05;
    ctx.fillStyle = PALETTE.windowGlow;
    ctx.fillRect(win.x - 2, win.y - 2, win.size + 4, win.size + 4);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = PALETTE.window;
    ctx.fillRect(win.x, win.y, win.size, win.size);
    ctx.globalAlpha = 1;
    if (win.size >= 4) {
      const mid = Math.floor(win.size / 2);
      ctx.fillStyle = PALETTE.cabinDark;
      ctx.fillRect(win.x + mid, win.y, 1, win.size);
      ctx.fillRect(win.x, win.y + mid, win.size, 1);
    }
  }

  drawSmoke() {
    const { ctx } = this;
    const { x, y } = this.cabin.chimney;
    const wind = this.wind();
    ctx.fillStyle = PALETTE.smoke;
    for (const s of this.smoke) {
      const rise = s.age * this.h * 0.18;
      const sx = x + Math.sin(s.age * 5 + s.drift * 6) * 2 + wind * s.age * 3;
      ctx.globalAlpha = 0.55 * (1 - s.age);
      const size = s.age > 0.5 ? 2 : 1;
      ctx.fillRect(Math.floor(sx), Math.floor(y - rise), size, size);
    }
    ctx.globalAlpha = 1;
  }
}

export { SnowScene };
