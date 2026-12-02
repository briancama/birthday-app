// Draws the engine's state onto a canvas: whole-number pixel scaling, sprites at
// native size via drawImage, sorted by ground position so nearer things overlap.
import { RULES } from "./engine.js";

const SNOW = "#fbfdff";
const SHADOW = "rgba(27, 35, 48, 0.18)";
// Narrow screens (phones) show at least about this many game px across
const MIN_VIEW_W = 300;

export class SkiRenderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.sprites = sprites;
    this.px = 2;
    this.view = { w: 240, h: 320 };
  }

  // Big screens keep a whole-number CSS zoom (2× or more); narrow screens zoom out until
  // about MIN_VIEW_W game px fit across. Crispness only needs whole *device* pixels per game
  // pixel, so the zoom is rounded there (a 3× phone can use 1.33×, a 2× phone 1.5×).
  resize(cssWidth, cssHeight, dpr = window.devicePixelRatio || 1) {
    const fit = Math.max(2, Math.floor(Math.min(cssWidth / 240, cssHeight / 260)));
    const zoom = Math.min(fit, cssWidth / MIN_VIEW_W);
    this.px = Math.max(1, Math.round(zoom * dpr));
    this.canvas.width = Math.max(1, Math.round(cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * dpr));
    this.ctx.imageSmoothingEnabled = false;
    this.view = { w: this.canvas.width / this.px, h: this.canvas.height / this.px };
    return this.view;
  }

  render(game) {
    const { ctx, view, sprites } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = SNOW;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.px, 0, 0, this.px, 0, 0);

    const cam = game.camera;
    const ox = Math.round(view.w / 2 - cam.x);
    const oy = Math.round(-cam.y);
    const minX = cam.x - view.w / 2 - 40;
    const maxX = cam.x + view.w / 2 + 40;
    const minY = cam.y - 8;
    const maxY = cam.y + view.h + 72;

    const items = [];
    for (const o of game.obstacles) {
      if (o.x < minX || o.x > maxX || o.y < minY || o.y > maxY) continue;
      items.push({ name: o.kind, x: o.x, y: o.y, z: 0 });
    }
    const skierName = game.skierFrame();
    if (skierName) {
      const s = game.skier;
      const z = s.z * RULES.AIR_DRAW_SCALE;
      items.push({ name: skierName, x: s.x, y: s.y, z, shadow: s.z > 0.5 });
    }
    const yetiName = game.yetiFrame();
    if (yetiName) items.push({ name: yetiName, x: game.yeti.x, y: game.yeti.y + 0.5, z: 0 });

    items.sort((a, b) => a.y - b.y);
    for (const item of items) {
      const sprite = sprites[item.name];
      if (!sprite) continue;
      const x = Math.round(item.x + ox);
      const y = Math.round(item.y + oy);
      // Built-in art only: PNGs bring their own look
      if (item.shadow && !sprite.fromFile) {
        ctx.fillStyle = SHADOW;
        ctx.fillRect(x - 5, y - 1, 10, 2);
      }
      ctx.drawImage(
        sprite.image,
        x - Math.floor(sprite.w / 2),
        y - Math.round(item.z) - sprite.h,
        sprite.w,
        sprite.h
      );
    }
  }
}
