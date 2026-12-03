// Ski game engine: physics, world generation and the Yeti. No DOM, no timers.
// The page calls step(dt) from requestAnimationFrame and reads state to draw.
// Coordinates are logical pixels; +y is downhill. Positions are bottom-center (feet).

export const RULES = {
  MAX_DT: 0.05,
  PX_PER_M: 8,
  // Top speed 300 px/s = 37.5 m/s; ramp air adds AIR_SPEED_BOOST on top
  // (server allows up to 45 m/s average, see sql/2026_11_29_advent_ski.sql)
  MAX_SPEED: 300,
  ACCEL: 210,
  DECEL: 360,
  // Gentler slowdown when only bleeding off extra air speed (heading ≤ diagonal)
  SOFT_DECEL: 140,
  // By |heading|: 0 downhill, 1 diagonal, 2 hard turn, 3 stopped sideways
  HEADING_SPEED: [1, 0.85, 0.55, 0],
  HEADING_ANGLE: [0, Math.PI / 6, Math.PI / 3, Math.PI / 2],
  WALK_STEP: 6,
  // Air: floaty hang time, drawn at AIR_DRAW_SCALE of the physical height so it
  // doesn't look like a moon jump. Clearance checks use the physical height.
  GRAVITY: 520,
  HOP_VZ: 150,
  MOGUL_VZ: 175,
  RAMP_VZ: 300,
  RAMP_SPEED_LIFT: 0.1,
  AIR_SPEED_BOOST: { hop: 1, mogul: 1.05, ramp: 1.15 },
  // Ramp chain: after a clean ramp landing you keep the extra speed for CHAIN_WINDOW s.
  // Hit another ramp inside it and you launch CHAIN_LIFT higher per link (up to CHAIN_MAX)
  // and faster (capped at AIR_SPEED_CAP × MAX_SPEED). Crashes, wipeouts and a lapsed window
  // end the chain; moguls and hops in between don't.
  CHAIN_WINDOW: 0.5,
  CHAIN_LIFT: 0.15,
  CHAIN_MAX: 3,
  AIR_SPEED_CAP: 1.35,
  AIR_DRAW_SCALE: 0.5,
  MOGUL_MIN_SPEED: 60,
  // Moves in ramp/mogul air are stepped by hand, one frame per press:
  //   ←/→ turn a quarter (front → side → back → other side → front = one 360)
  //   ↑ (or swipe up) steps a flip forward (upright → flip → tuck → upright), ↓ backward
  //   Space / Jump held = skier-hold pose, scoring HOLD_POINTS per second held
  // Each step needs STEP time before the next; quicker presses wait in a small queue.
  // You can't start a flip mid-spin or a spin mid-flip, no moves while holding, and you
  // must land front + upright with the hold released.
  SPIN_STEP: 0.14,
  FLIP_STEP: 0.18,
  HOLD_POINTS: 80,
  // Enough to mash out a single 360 (1 + 3) or flip; doubles need rhythm
  QUEUE_MAX: 3,
  // Frames by quarter-turn position (1-3; 0 = facing downhill). Turning left counts up.
  SPIN_FRAMES: [null, "right", "back", "left"],
  // Frames by flip position (1-2; 0 = upright)
  FLIP_FRAMES: [null, "flip", "tuck"],
  // The nth full rotation of a kind in one jump scores n × base (720 = 100 + 200).
  // Spins pay more: a 360 is 4 presses, a flip is 3.
  SPIN_POINTS: 100,
  FLIP_POINTS: 75,
  RAMP_POINTS: 25,
  MOGUL_POINTS: 5,
  // Crash: skier-ouch shows this long, then the downed frame holds until the player moves
  OUCH_TIME: 0.6,
  // Collision boxes: 65% of sprite width, a shallow footprint at the base
  HITBOX: 0.65,
  HITBOX_DEPTH: 10,
  SKIER_HITBOX: 0.6,
  SKIER_DEPTH: 6,
  // Height (px, physical) needed to fly over each obstacle.
  // Peaks: hop ≈ 22, mogul ≈ 29, ramp ≈ 105
  CLEARANCE: { rock: 8, stump: 8, "tree-dead": 26, pine: 32, "pine-1": 40, "pine-big": 55 },
  CELL: 64,
  CELL_PAD: 12,
  START_CLEAR: { x: 120, y: 200 },
  // Obstacles (things to avoid) thicken with distance: per-cell density eases from
  // START to MAX over RAMP_M meters (progress^EASE keeps the opening wide open).
  // At most 1 per cell until MAX_TWO_AT of the way there.
  OBSTACLE_DENSITY_START: 0.1,
  OBSTACLE_DENSITY_MAX: 0.72,
  OBSTACLE_RAMP_M: 6000,
  OBSTACLE_EASE: 1.6,
  OBSTACLE_MAX_TWO_AT: 0.35,
  WEIGHTS: { pine: 24, "pine-1": 12, rock: 16, stump: 12, "tree-dead": 10, "pine-big": 10 },
  // Helpers (ramps, moguls) stay steady, thinning by at most HELPER_FADE at full
  // obstacle density. A helper cell has no obstacles. The cells straight below a helper
  // stay clear too, so jumps land on open snow: a ramp flies ~3 cells (slow) to ~7 (top
  // speed), a mogul hop ~1–3.
  RAMP_CHANCE: 0.035,
  MOGUL_CHANCE: 0.06,
  MOGUL_GROUP: [1, 3],
  HELPER_FADE: 0.25,
  LANDING_CLEAR: { ramp: 8, mogul: 3 },
  // Yeti: from 2,000 m he's standing just below the bottom of the screen, off to one side,
  // so he scrolls into view already waiting. Ski into him and he gets you; once you're past
  // him he reacts (YETI_REACT) and chases. He gives up after YETI_GIVE_UP s and turns up
  // again YETI_AGAIN_M later, YETI_SPEED_STEP faster each time.
  YETI_AT_M: 2000,
  YETI_AGAIN_M: 1000,
  YETI_BELOW: 56, // px below the bottom edge (his feet), enough to hide the whole sprite
  YETI_CLEAR: { x: 24, y: 20 }, // no obstacles this close to where he stands
  YETI_SIDE: [36, 90], // px left/right of the skier's line
  YETI_REACT: 0.5,
  YETI_BUMP: { x: 12, y: 8, z: 40 }, // running into him (z = height that clears him)
  // Speed: the skier's top speed on his first visit, then a flat +4% of it per visit
  // (300, 312, 324 … px/s). Skiing straight at top speed you can't outrun visit 2+
  // without ramps or a good line.
  YETI_SPEED: 1,
  YETI_SPEED_STEP: 0.03,
  YETI_GIVE_UP: 14,
  YETI_CATCH: 10,
  YETI_FRAME: 0.14,
  YETI_RUN_FRAMES: ["monster-run-1", "monster-run-2", "monster-run-3"],
  // Eating: grab, chew-1 → chew-3 once each, then cleaning his teeth (chew-4/5 back and forth)
  EAT_GRAB: 0.5,
  EAT_CHEW_STEP: 0.25,
  EAT_CHEW_FRAMES: ["monster-chew-1", "monster-chew-2", "monster-chew-3"],
  EAT_CLEAN: 1.6,
  EAT_CLEAN_STEP: 0.2,
  EAT_CLEAN_FRAMES: ["monster-chew-4", "monster-chew-5"],
};

// Skier sits this far down the screen; the camera follows the skier
export const SKIER_SCREEN_Y = 0.3;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function hashCell(seed, x, y) {
  let h = seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rand, weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let roll = rand() * total;
  for (const [key, weight] of Object.entries(weights)) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return Object.keys(weights)[0];
}

export class SkiGame {
  // sizes: { spriteName: [w, h] } from sprites.js
  constructor({ sizes, random = Math.random }) {
    this.sizes = sizes;
    this.random = random;
    this.view = { w: 240, h: 320 };
    this.reset();
  }

  setView(w, h) {
    this.view = { w, h };
    if (this.phase !== "over") this.fill();
  }

  reset() {
    this.phase = "ready"; // ready | running | eaten | over
    this.endReason = null; // yeti
    this.seed = (this.random() * 2 ** 32) >>> 0;
    this.skier = {
      x: 0,
      y: 0,
      z: 0,
      vz: 0,
      heading: 0,
      speed: 0,
      air: null, // hop | mogul | ramp
      airAngle: 0,
      spinQ: 0, // quarter turns this jump (+ left, − right)
      flipQ: 0, // flip steps this jump (+ forward, − backward)
      stepT: 0, // time until the next step can happen
      queued: [], // spin-left | spin-right | flip-fwd | flip-back, oldest first
      holding: false, // Space/Jump held in the air
      holdT: 0, // seconds held this jump
      chain: 0, // back-to-back ramp links so far
      chainT: 0, // time left to hit the next ramp and keep the chain
      crash: null, // hit | landing
      crashT: 0,
    };
    this.obstacles = [];
    this.cells = new Map();
    this.yeti = null;
    this.yetiCount = 0;
    this.nextYetiM = RULES.YETI_AT_M;
    this.distance = 0;
    this.style = 0;
    this.elapsed = 0;
    this.eatT = 0;
    this.events = [];
    this.fill();
  }

  get camera() {
    return { x: this.skier.x, y: this.skier.y - this.view.h * SKIER_SCREEN_Y };
  }

  get score() {
    return Math.floor(this.distance) + this.style;
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  // ── Controls ──────────────────────────────────────────────────────────────

  start() {
    if (this.phase === "ready") this.phase = "running";
  }

  canControl() {
    return this.phase === "running" && !this.skier.crash;
  }

  // Can this airborne skier do tricks/spins? (Ramp or mogul air, not a flat hop)
  canTrick() {
    const s = this.skier;
    return this.canControl() && s.air && s.air !== "hop";
  }

  // Downed after a crash and past the ouch? Steering or ↓ gets back up.
  getUp() {
    const s = this.skier;
    if (this.phase !== "running" || !s.crash || s.crashT > 0) return false;
    s.crash = null;
    s.heading = 0;
    this.events.push({ type: "get-up" });
    return true;
  }

  // dir: -1 left, +1 right. Pushing further while stopped sideways walks that way.
  // In the air left/right never steer: ramp/mogul air turns a quarter that way, a hop ignores it.
  steer(dir) {
    if (this.getUp()) {
      this.skier.heading = dir;
      return;
    }
    if (!this.canControl()) return;
    const s = this.skier;
    if (s.air) {
      this.move(dir < 0 ? "spin-left" : "spin-right");
      return;
    }
    if (Math.abs(s.heading) === 3 && Math.sign(s.heading) === dir) {
      s.x += dir * RULES.WALK_STEP;
      return;
    }
    s.heading = clamp(s.heading + dir, -3, 3);
  }

  // Touch steering: in the air a tap left/right of the skier is one quarter turn
  setHeading(heading) {
    this.getUp();
    if (!this.canControl()) return;
    const s = this.skier;
    if (s.air) {
      if (heading !== 0) this.move(heading < 0 ? "spin-left" : "spin-right");
      return;
    }
    s.heading = clamp(Math.round(heading), -3, 3);
  }

  // Up: flip step in the air, otherwise turn sideways and stop
  up() {
    if (!this.canControl()) return;
    const s = this.skier;
    if (s.air) return this.move("flip-fwd");
    s.heading = s.heading > 0 ? 3 : -3;
  }

  // Down: flip step backward in the air, otherwise straight downhill
  down() {
    if (this.skier.air) {
      if (this.canControl()) this.move("flip-back");
      return;
    }
    this.setHeading(0);
  }

  // Jump: hop on the ground (clears rocks and stumps); in ramp/mogul air, start holding
  // the skier-hold pose until releaseJump(). Not mid-spin/flip; a fresh press is needed.
  jump() {
    if (!this.canControl()) return;
    const s = this.skier;
    if (!s.air) {
      this.takeoff("hop", RULES.HOP_VZ);
      return;
    }
    if (!this.canTrick() || s.holding || this.spinPos() !== 0 || this.flipPos() !== 0) return;
    s.holding = true;
    s.queued = [];
  }

  releaseJump() {
    this.skier.holding = false;
  }

  // Flip step from a swipe (touch) or ↑/↓; air only, so a stray swipe on the snow does nothing
  flip(dir) {
    if (this.skier.air && this.canControl()) this.move(dir > 0 ? "flip-fwd" : "flip-back");
  }

  // ── Simulation ────────────────────────────────────────────────────────────

  step(dt) {
    dt = Math.min(Math.max(dt, 0), RULES.MAX_DT);
    if (this.phase === "running") {
      this.elapsed += dt;
      this.updateSkier(dt);
      if (this.phase === "running") this.updateYeti(dt);
      this.fill();
      this.prune();
    } else if (this.phase === "eaten") {
      this.elapsed += dt;
      this.eatT += dt;
      if (this.eatT >= this.eatDuration()) {
        this.phase = "over";
        this.endReason = "yeti";
        this.events.push({ type: "over", reason: "yeti" });
      }
    }
  }

  updateSkier(dt) {
    const s = this.skier;
    if (s.crash) {
      // Ouch first, then sit in the snow until the player steers or heads downhill
      if (s.crashT > 0) s.crashT = Math.max(0, s.crashT - dt);
      return;
    }

    const turn = Math.abs(s.heading);
    if (s.air) {
      s.z += s.vz * dt;
      s.vz -= RULES.GRAVITY * dt;
      if (s.stepT > 0) s.stepT = Math.max(0, s.stepT - dt);
      if (s.holding) s.holdT += dt;
      if (s.stepT === 0 && s.queued.length) this.applyMove(s.queued.shift());
    } else {
      const top = RULES.MAX_SPEED * RULES.HEADING_SPEED[turn];
      const slow = turn <= 1 ? RULES.SOFT_DECEL : RULES.DECEL;
      // Inside a chain window, skiing straight-ish keeps the extra ramp speed
      if (s.chainT > 0) {
        s.chainT = Math.max(0, s.chainT - dt);
        if (s.chainT === 0) s.chain = 0;
      }
      const keepBoost = s.chainT > 0 && turn <= 1 && s.speed > top;
      if (!keepBoost) {
        s.speed =
          s.speed < top
            ? Math.min(top, s.speed + RULES.ACCEL * dt)
            : Math.max(top, s.speed - slow * dt);
      }
    }

    // In the air you keep the takeoff line; steering only sets up the landing
    const angle = s.air ? s.airAngle : Math.sign(s.heading) * RULES.HEADING_ANGLE[turn];
    s.x += Math.sin(angle) * s.speed * dt;
    s.y += Math.cos(angle) * s.speed * dt;
    this.distance = Math.max(this.distance, s.y / RULES.PX_PER_M);

    if (s.air && s.z <= 0) this.land();
    if (!s.crash) this.collide();
  }

  takeoff(kind, vz) {
    const s = this.skier;
    // Ramps and moguls launch you straight downhill, so you fly and land straight ahead
    if (kind !== "hop") s.heading = 0;
    // A ramp inside the chain window adds a link: higher launch, more speed
    let chained = false;
    if (kind === "ramp") {
      chained = s.chainT > 0;
      s.chain = chained ? Math.min(s.chain + 1, RULES.CHAIN_MAX) : 0;
      s.chainT = 0;
      vz *= 1 + RULES.CHAIN_LIFT * s.chain;
    }
    const turn = Math.abs(s.heading);
    s.air = kind;
    s.vz = vz;
    s.z = 0.01;
    s.speed = Math.min(
      s.speed * (RULES.AIR_SPEED_BOOST[kind] || 1),
      Math.max(s.speed, RULES.MAX_SPEED * RULES.AIR_SPEED_CAP)
    );
    s.airAngle = Math.sign(s.heading) * RULES.HEADING_ANGLE[turn];
    this.resetMoves();
    this.events.push({ type: "takeoff", kind, chain: chained ? s.chain : 0 });
  }

  endChain() {
    this.skier.chain = 0;
    this.skier.chainT = 0;
  }

  resetMoves() {
    const s = this.skier;
    s.spinQ = 0;
    s.flipQ = 0;
    s.stepT = 0;
    s.queued = [];
    s.holding = false;
    s.holdT = 0;
  }

  // Quarter-turn / flip position right now (0 = facing downhill / upright)
  spinPos() {
    return ((this.skier.spinQ % 4) + 4) % 4;
  }

  flipPos() {
    return ((this.skier.flipQ % 3) + 3) % 3;
  }

  // One step of a spin or flip. Ramp/mogul air only; queued if the last step is still showing.
  move(kind) {
    const s = this.skier;
    if (!this.canTrick() || s.holding) return;
    if (s.stepT > 0 || s.queued.length) {
      if (s.queued.length < RULES.QUEUE_MAX) s.queued.push(kind);
      return;
    }
    this.applyMove(kind);
  }

  applyMove(kind) {
    const s = this.skier;
    if (!this.canTrick()) return;
    if (kind.startsWith("spin")) {
      if (this.flipPos() !== 0) return; // finish the flip first
      s.spinQ += kind === "spin-left" ? 1 : -1;
      s.stepT = RULES.SPIN_STEP;
    } else {
      if (this.spinPos() !== 0) return; // finish the spin first
      s.flipQ += kind === "flip-fwd" ? 1 : -1;
      s.stepT = RULES.FLIP_STEP;
    }
  }

  // Clean landing: facing downhill, upright, hold released. Points for every full rotation
  // (the nth spin or flip in one jump is worth n × its base) plus time spent holding.
  land() {
    const s = this.skier;
    const kind = s.air;
    s.z = 0;
    s.vz = 0;
    s.air = null;
    if (kind === "hop") return;
    if (s.holding || this.spinPos() !== 0 || this.flipPos() !== 0) {
      this.crash("landing");
      return;
    }
    const spins = Math.abs(s.spinQ) / 4;
    const flips = Math.abs(s.flipQ) / 3;
    const hold = Math.round(s.holdT * 10) / 10;
    const ladder = (n, base) => (base * n * (n + 1)) / 2;
    const base = kind === "ramp" ? RULES.RAMP_POINTS : RULES.MOGUL_POINTS;
    const points =
      base +
      ladder(spins, RULES.SPIN_POINTS) +
      ladder(flips, RULES.FLIP_POINTS) +
      Math.floor(s.holdT * RULES.HOLD_POINTS);
    this.style += points;
    this.events.push({ type: "land", points, spins, flips, hold, kind });
    this.resetMoves();
    // A clean ramp landing opens the window for the next link
    if (kind === "ramp") s.chainT = RULES.CHAIN_WINDOW;
  }

  crash(kind) {
    const s = this.skier;
    s.crash = kind;
    s.crashT = RULES.OUCH_TIME;
    s.speed = 0;
    s.air = null;
    s.z = 0;
    s.vz = 0;
    this.resetMoves();
    this.endChain();
    this.events.push({ type: "crash", kind });
  }

  collide() {
    const s = this.skier;
    const [w] = this.sizes["skier-0"];
    const half = (w * RULES.SKIER_HITBOX) / 2;
    const box = { l: s.x - half, r: s.x + half, t: s.y - RULES.SKIER_DEPTH, b: s.y };
    for (const o of this.obstacles) {
      if (o.spent || o.y < box.t - 2 || o.box.t > box.b) continue;
      if (box.r < o.box.l || box.l > o.box.r || box.b < o.box.t || box.t > o.box.b) continue;
      if (o.kind === "ramp") {
        if (s.z <= 2) {
          o.spent = true;
          this.takeoff("ramp", RULES.RAMP_VZ + s.speed * RULES.RAMP_SPEED_LIFT);
        }
      } else if (o.kind === "mogul") {
        if (s.z <= 2 && s.speed > RULES.MOGUL_MIN_SPEED) {
          o.spent = true;
          this.takeoff("mogul", RULES.MOGUL_VZ);
        }
      } else if (s.z < RULES.CLEARANCE[o.kind]) {
        // Spent so the skier can get up and carry on past it
        o.spent = true;
        this.crash("hit");
        return;
      }
    }
  }

  // ── Yeti ──────────────────────────────────────────────────────────────────

  updateYeti(dt) {
    const s = this.skier;
    if (!this.yeti && this.distance >= this.nextYetiM) this.spawnYeti();
    const yeti = this.yeti;
    if (!yeti) return;
    yeti.frameT += dt;

    if (yeti.leaving) {
      if (yeti.y < this.camera.y - 64) this.yeti = null;
      return;
    }

    // Waiting off to the side: ski into him and he has you; get past him and he reacts
    if (yeti.waiting) {
      const bump = RULES.YETI_BUMP;
      if (Math.abs(s.x - yeti.x) < bump.x && Math.abs(s.y - yeti.y) < bump.y && s.z < bump.z) {
        this.caught();
        return;
      }
      if (s.y > yeti.y) {
        yeti.reactT += dt;
        if (yeti.reactT >= RULES.YETI_REACT) {
          yeti.waiting = false;
          yeti.frameT = 0;
          this.events.push({ type: "yeti-chase" });
        }
      }
      return;
    }

    yeti.t += dt;
    if (yeti.t > RULES.YETI_GIVE_UP) {
      yeti.leaving = true;
      this.nextYetiM = this.distance + RULES.YETI_AGAIN_M;
      this.events.push({ type: "yeti-escaped" });
      return;
    }
    const dx = s.x - yeti.x;
    const dy = s.y - yeti.y;
    const d = Math.hypot(dx, dy);
    if (d < RULES.YETI_CATCH) {
      this.caught();
      return;
    }
    const move = Math.min(d, yeti.speed * dt);
    yeti.x += (dx / d) * move;
    yeti.y += (dy / d) * move;
  }

  caught() {
    const s = this.skier;
    this.yeti.x = s.x;
    this.yeti.y = s.y;
    this.phase = "eaten";
    this.eatT = 0;
    this.events.push({ type: "caught" });
  }

  // Just below the bottom of the screen, off to a random side, on clear snow, so he scrolls
  // into view already standing there
  spawnYeti() {
    const s = this.skier;
    const [min, max] = RULES.YETI_SIDE;
    const reach = Math.min(max, this.view.w / 2 - 12);
    const offset = min + this.random() * Math.max(0, reach - min);
    const x = s.x + (this.random() < 0.5 ? -1 : 1) * offset;
    const y = this.camera.y + this.view.h + RULES.YETI_BELOW;
    this.obstacles = this.obstacles.filter((o) => !this.nearYeti(o.x, o.y, x, y));
    this.yeti = {
      x,
      y,
      speed: RULES.MAX_SPEED * (RULES.YETI_SPEED + this.yetiCount * RULES.YETI_SPEED_STEP),
      t: 0,
      frameT: 0,
      waiting: true,
      reactT: 0,
      leaving: false,
    };
    this.yetiCount += 1;
    this.events.push({ type: "yeti" });
  }

  eatDuration() {
    return RULES.EAT_GRAB + RULES.EAT_CHEW_STEP * RULES.EAT_CHEW_FRAMES.length + RULES.EAT_CLEAN;
  }

  // True when (x, y) is too close to where a waiting Yeti stands (or would stand)
  nearYeti(x, y, yx = this.yeti?.x, yy = this.yeti?.y) {
    if (yx === undefined) return false;
    return Math.abs(x - yx) < RULES.YETI_CLEAR.x && Math.abs(y - yy) < RULES.YETI_CLEAR.y;
  }

  // ── Frames (state → sprite name) ──────────────────────────────────────────

  skierFrame() {
    const s = this.skier;
    if (this.phase === "eaten" || this.endReason === "yeti") return null;
    if (s.crash) return s.crashT > 0 ? "skier-ouch" : "skier-crash";
    if (s.air) {
      if (s.holding) return "skier-hold";
      const spin = RULES.SPIN_FRAMES[this.spinPos()];
      if (spin) return `skier-trick-${spin}`;
      const flip = RULES.FLIP_FRAMES[this.flipPos()];
      if (flip) return `skier-trick-${flip}`;
      // Airborne poses only while in the air; turn frames are for the snow
      return "skier-air";
    }
    if (s.heading === 0) return "skier-0";
    return `skier-${s.heading < 0 ? "l" : "r"}${Math.abs(s.heading)}`;
  }

  yetiFrame() {
    if (!this.yeti) return null;
    if (this.phase === "eaten" || this.endReason === "yeti") {
      const t = this.eatT;
      if (t < RULES.EAT_GRAB) return "monster-grab";
      const chew = RULES.EAT_CHEW_FRAMES;
      const chewEnd = RULES.EAT_GRAB + RULES.EAT_CHEW_STEP * chew.length;
      if (t < chewEnd) return chew[Math.floor((t - RULES.EAT_GRAB) / RULES.EAT_CHEW_STEP)];
      const clean = RULES.EAT_CLEAN_FRAMES;
      return clean[Math.floor((t - chewEnd) / RULES.EAT_CLEAN_STEP) % clean.length];
    }
    const run = RULES.YETI_RUN_FRAMES;
    if (this.yeti.waiting || this.yeti.leaving) return run[0];
    return run[Math.floor(this.yeti.frameT / RULES.YETI_FRAME) % run.length];
  }

  // ── World generation ──────────────────────────────────────────────────────
  // The slope is split into cells; each cell's contents come from a hash of its
  // coordinates, so any cell that scrolls into view (even sideways) fills itself.

  fill() {
    const C = RULES.CELL;
    const cam = this.camera;
    const x0 = Math.floor((cam.x - this.view.w / 2 - C) / C);
    const x1 = Math.floor((cam.x + this.view.w / 2 + C) / C);
    const y0 = Math.floor((cam.y - C) / C);
    const y1 = Math.floor((cam.y + this.view.h + C) / C);
    for (let cy = y0; cy <= y1; cy++) {
      let row = this.cells.get(cy);
      if (!row) {
        row = new Set();
        this.cells.set(cy, row);
      }
      for (let cx = x0; cx <= x1; cx++) {
        if (row.has(cx)) continue;
        row.add(cx);
        this.fillCell(cx, cy);
      }
    }
  }

  prune() {
    const top = this.camera.y;
    this.obstacles = this.obstacles.filter((o) => o.y > top - RULES.CELL);
    const firstRow = Math.floor(top / RULES.CELL) - 2;
    for (const cy of this.cells.keys()) if (cy < firstRow) this.cells.delete(cy);
  }

  // 0 at the top of the slope, 1 once obstacles reach full density
  progressAt(top) {
    const p = clamp(top / RULES.PX_PER_M / RULES.OBSTACLE_RAMP_M, 0, 1);
    return p ** RULES.OBSTACLE_EASE;
  }

  // Ramp / mogul / nothing for a cell, from its own random stream so neighbours can ask
  helperAt(cx, cy) {
    const rand = mulberry32(hashCell(this.seed ^ 0x9e3779b9, cx, cy));
    const keep = 1 - RULES.HELPER_FADE * this.progressAt(cy * RULES.CELL);
    const roll = rand();
    if (roll < RULES.RAMP_CHANCE * keep) return "ramp";
    if (roll < (RULES.RAMP_CHANCE + RULES.MOGUL_CHANCE) * keep) return "mogul";
    return null;
  }

  // A cell within LANDING_CLEAR cells straight below a ramp (or mogul) gets no obstacles
  inLandingZone(cx, cy) {
    const reach = Math.max(RULES.LANDING_CLEAR.ramp, RULES.LANDING_CLEAR.mogul);
    for (let k = 1; k <= reach; k++) {
      const helper = this.helperAt(cx, cy - k);
      if (helper && k <= RULES.LANDING_CLEAR[helper]) return true;
    }
    return false;
  }

  fillCell(cx, cy) {
    const C = RULES.CELL;
    const pad = RULES.CELL_PAD;
    const left = cx * C;
    const top = cy * C;
    const { x: clearX, y: clearY } = RULES.START_CLEAR;
    if (top + C < -C || (top < clearY && left + C > -clearX && left < clearX)) return;

    const rand = mulberry32(hashCell(this.seed, cx, cy));
    const placed = [];
    const place = (kind, x, y) => {
      if (placed.some((p) => Math.abs(p.x - x) < 24 && Math.abs(p.y - y) < 18)) return;
      // Cells that fill in after the Yeti appears keep his spot clear too
      if (this.yeti?.waiting && this.nearYeti(x, y)) return;
      placed.push({ x, y });
      this.addObstacle(kind, x, y);
    };
    const spot = () => [left + pad + rand() * (C - 2 * pad), top + pad + rand() * (C - 2 * pad)];

    // Helpers own their cell
    const helper = this.helperAt(cx, cy);
    if (helper === "ramp") {
      place("ramp", ...spot());
      return;
    }
    if (helper === "mogul") {
      const [min, max] = RULES.MOGUL_GROUP;
      const count = min + Math.floor(rand() * (max - min + 1));
      for (let i = 0; i < count; i++) place("mogul", ...spot());
      return;
    }
    // Keep the landing below a ramp or mogul clear (jumps fly straight downhill)
    if (this.inLandingZone(cx, cy)) return;

    const progress = this.progressAt(top);
    const density =
      RULES.OBSTACLE_DENSITY_START +
      (RULES.OBSTACLE_DENSITY_MAX - RULES.OBSTACLE_DENSITY_START) * progress;
    const most = progress < RULES.OBSTACLE_MAX_TWO_AT ? 1 : 2;
    const count = clamp(Math.floor(density + rand()), 0, most);
    for (let i = 0; i < count; i++) place(pickWeighted(rand, RULES.WEIGHTS), ...spot());
  }

  addObstacle(kind, x, y) {
    const [w, h] = this.sizes[kind];
    const half = (w * RULES.HITBOX) / 2;
    const depth = Math.min(h * RULES.HITBOX, RULES.HITBOX_DEPTH);
    x = Math.round(x);
    y = Math.round(y);
    this.obstacles.push({
      kind,
      x,
      y,
      spent: false,
      box: { l: x - half, r: x + half, t: y - depth, b: y },
    });
  }
}
