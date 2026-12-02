// /advent/ski: standalone ski game page. Outside the site shell on purpose (no
// navigation, wallet or site award). Engine/renderer/input live in js/advent-ski/.
import { SkiGame } from "../advent-ski/engine.js";
import { SkiRenderer } from "../advent-ski/renderer.js";
import { createInput, STRAIGHT_ZONE, DIAGONAL_ZONE } from "../advent-ski/input.js";
import { loadSprites, sizesOf } from "../advent-ski/sprites.js";
import { SPRITE_FILES } from "../advent-ski/sprite-files.js";
import { mountBoards, fmt } from "../advent-ski/boards.js";

const ALERT_MS = 1400;
const LONG_ALERT_MS = 2600;
const EXIT_URL = "/advent";
// Same test the CSS uses to hide key hints on touch screens
const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export class AdventSkiPage {
  constructor() {
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.year = this.data.year;
    const $ = (id) => document.getElementById(id);
    this.el = {
      stage: $("skiStage"),
      canvas: $("skiCanvas"),
      distance: $("skiDistance"),
      style: $("skiStyle"),
      best: $("skiBest"),
      alert: $("skiAlert"),
      jump: $("skiJump"),
      title: $("skiTitle"),
      start: $("skiStart"),
      paused: $("skiPaused"),
      resume: $("skiResume"),
      over: $("skiOver"),
      overTitle: $("skiOverTitle"),
      overScore: $("skiOverScore"),
      overDistance: $("skiOverDistance"),
      overStyle: $("skiOverStyle"),
      overBest: $("skiOverBest"),
      overStatus: $("skiOverStatus"),
      board: $("skiBoard"),
      again: $("skiAgain"),
      exit: $("skiExit"),
      help: $("skiHelp"),
      helpDialog: $("skiHelpDialog"),
      exitDialog: $("skiExitDialog"),
      leave: $("skiLeave"),
      zones: $("skiZones"),
    };
    this.game = null;
    this.renderer = null;
    this.pauseReason = null; // away | help | exit | key
    this.runRequest = null;
    this.leaving = false;
    this.hud = {};
    this.alertTimer = null;
    this.raf = 0;
    this.last = 0;
    this.cleanups = [];
    // Nothing to start until the sprites (and any PNG swaps) are loaded
    this.el.start.disabled = true;
  }

  async init() {
    const sprites = await loadSprites(SPRITE_FILES);
    this.game = new SkiGame({ sizes: sizesOf(sprites) });
    this.renderer = new SkiRenderer(this.el.canvas, sprites);
    this.bindLayout();
    this.bindInput();
    this.bindChrome();
    this.boards = mountBoards(this.el.board, this.data);
    this.cleanups.push(() => this.boards.cleanup());
    this.renderBest();
    this.last = performance.now();
    const frame = (now) => {
      this.raf = requestAnimationFrame(frame);
      this.tick(now);
    };
    this.raf = requestAnimationFrame(frame);
    this.cleanups.push(() => cancelAnimationFrame(this.raf));
    this.el.start.disabled = false;
    this.el.start.focus({ preventScroll: true });
  }

  cleanup() {
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    clearTimeout(this.alertTimer);
  }

  get inRun() {
    return this.game.phase === "running" || this.game.phase === "eaten";
  }

  // ── Loop ──────────────────────────────────────────────────────────────────

  tick(now) {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    if (!this.pauseReason) this.game.step(dt);
    this.renderer.render(this.game);
    for (const event of this.game.drainEvents()) this.onGameEvent(event);
    this.updateHud();
  }

  onGameEvent(event) {
    switch (event.type) {
      case "takeoff":
        if (event.chain) this.flash(`Back-to-back! ×${event.chain + 1}`);
        break;
      case "land": {
        const spinName = (n) => (n === 1 ? "360" : `${n * 360}`);
        const flipName = (n) => (n === 1 ? "flip" : n === 2 ? "double flip" : `${n}× flip`);
        const moves = [
          event.spins ? spinName(event.spins) : "",
          event.flips ? flipName(event.flips) : "",
          event.hold ? `hold ${event.hold.toFixed(1)}s` : "",
        ].filter(Boolean);
        this.flash(
          moves.length ? `+${event.points} style! (${moves.join(" + ")})` : `+${event.points} style`
        );
        break;
      }
      case "crash":
        this.flash(
          event.kind === "landing"
            ? "Wipeout! Land facing downhill and upright. Steer to get up."
            : "Ouch! Steer to get up."
        );
        break;
      case "yeti":
        this.flash("Is that… the Yeti? Don't get too close.", LONG_ALERT_MS, true);
        break;
      case "yeti-chase":
        this.flash("He's after you! Ski straight and don't crash!", LONG_ALERT_MS, true);
        break;
      case "yeti-escaped":
        this.flash("You lost him… for now.", LONG_ALERT_MS);
        break;
      case "caught":
        this.flash("Gotcha!", LONG_ALERT_MS, true);
        break;
      case "over":
        this.finish(event.reason);
        break;
    }
  }

  updateHud() {
    const values = {
      distance: `${fmt(this.game.distance)} m`,
      style: fmt(this.game.style),
    };
    if (values.distance !== this.hud.distance) this.el.distance.textContent = values.distance;
    if (values.style !== this.hud.style) this.el.style.textContent = values.style;
    this.hud = values;
  }

  renderBest() {
    const best = this.data.me && this.data.me.best;
    this.el.best.textContent = best ? fmt(best.score) : this.data.signed_in ? "—" : "sign in";
  }

  flash(text, ms = ALERT_MS, urgent = false) {
    clearTimeout(this.alertTimer);
    this.el.alert.textContent = text;
    this.el.alert.classList.toggle("is-urgent", urgent);
    this.el.alert.hidden = false;
    this.alertTimer = setTimeout(() => {
      this.el.alert.hidden = true;
    }, ms);
  }

  // Touch screens get a short look at the steering zones as each run starts (CSS plays the
  // fade; the zone widths come from input.js so they match the real steering).
  showZones() {
    if (!matchMedia(TOUCH_QUERY).matches) return;
    const zones = this.el.zones;
    zones.hidden = true;
    // Re-showing restarts the CSS animation from display: none
    requestAnimationFrame(() => {
      zones.hidden = false;
    });
  }

  // ── Run lifecycle ─────────────────────────────────────────────────────────

  start() {
    this.el.title.hidden = true;
    this.el.over.hidden = true;
    this.el.alert.hidden = true;
    if (this.game.phase !== "ready") this.game.reset();
    this.game.start();
    this.showZones();
    this.runRequest = this.data.signed_in
      ? api("POST", `/api/advent/${this.year}/ski/runs`)
          .then((r) => r.runId)
          .catch((err) => {
            console.warn("Couldn't start a scored run:", err);
            return null;
          })
      : Promise.resolve(null);
    this.el.stage.focus({ preventScroll: true });
  }

  async finish(reason) {
    const g = this.game;
    const score = g.score;
    const distance = Math.floor(g.distance);
    const style = g.style;
    this.el.overTitle.textContent = reason === "yeti" ? "Caught by the Yeti!" : "Run over";
    this.el.overScore.textContent = fmt(score);
    this.el.overDistance.textContent = `${fmt(distance)} m`;
    this.el.overStyle.textContent = fmt(style);
    this.el.overBest.hidden = true;
    this.el.over.querySelector(".ski-card").classList.remove("is-best");
    this.boards.update(this.data);
    this.boards.setActive("score");
    this.el.over.hidden = false;
    this.el.again.focus({ preventScroll: true });

    if (!this.data.signed_in) {
      this.setStatus("Sign in on the calendar to save your scores.", "signin");
      return;
    }
    this.setStatus("Saving your run…");
    const runId = await this.runRequest;
    if (!runId) {
      this.setStatus("Couldn't save this run (no connection when it started).", "error");
      return;
    }
    try {
      const res = await api("POST", `/api/advent/${this.year}/ski/runs/${runId}/finish`, {
        distance,
        style,
      });
      // A newer run may have started while this one was saving
      if (this.game.phase !== "over") return;
      this.data = { ...this.data, me: res.me, boards: res.boards };
      this.renderBest();
      this.boards.update(this.data);
      const won = res.result.new_bests || [];
      const label = { score: "overall", distance: "distance", style: "style" };
      if (won.length) {
        this.el.overBest.textContent = `New best: ${won.map((b) => label[b]).join(", ")}!`;
        this.el.overBest.hidden = false;
        this.el.over.querySelector(".ski-card").classList.add("is-best");
        this.boards.setActive(won[0]);
      }
      const ranks = res.me && res.me.ranks;
      this.setStatus(
        ranks
          ? `Saved. You're #${ranks.score} overall · #${ranks.distance} distance · #${ranks.style} style.`
          : "Saved."
      );
    } catch (err) {
      if (this.game.phase === "over") this.setStatus(err.message, "error");
    }
  }

  setStatus(text, kind = "") {
    const status = this.el.overStatus;
    status.replaceChildren();
    status.dataset.kind = kind;
    if (kind === "signin") {
      const link = document.createElement("a");
      link.href = EXIT_URL;
      link.textContent = "Sign in on the calendar";
      status.append(link, " to save your scores.");
    } else {
      status.textContent = text;
    }
  }

  // ── Pause ─────────────────────────────────────────────────────────────────

  pause(reason) {
    if (!this.inRun || this.pauseReason) return;
    this.pauseReason = reason;
    this.input.release();
    if (reason === "away" || reason === "key") this.el.paused.hidden = false;
  }

  resume() {
    if (!this.pauseReason) return;
    this.pauseReason = null;
    this.el.paused.hidden = true;
    this.last = performance.now();
    this.el.stage.focus({ preventScroll: true });
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  bindLayout() {
    const fit = () => {
      const rect = this.el.stage.getBoundingClientRect();
      const view = this.renderer.resize(rect.width, rect.height);
      this.game.setView(view.w, view.h);
      this.renderer.render(this.game);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(this.el.stage);
    window.addEventListener("resize", fit);
    this.cleanups.push(() => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    });
    fit();
  }

  bindInput() {
    const dialogOpen = () => this.el.helpDialog.open || this.el.exitDialog.open;
    this.input = createInput({
      stage: this.el.stage,
      canvas: this.el.canvas,
      buttons: { jump: this.el.jump },
      isEnabled: () => !dialogOpen() && this.game.phase !== "over",
      onAction: (action, value) => this.onAction(action, value),
    });
    this.cleanups.push(() => this.input.cleanup());
  }

  onAction(action, value) {
    const g = this.game;
    // Letting go never resumes, starts or steers anything
    if (action === "jump-release") {
      g.releaseJump();
      return;
    }
    if (action === "pause") {
      if (this.pauseReason) this.resume();
      else this.pause("key");
      return;
    }
    if (this.pauseReason) {
      this.resume();
      return;
    }
    if (g.phase === "ready") this.start();
    switch (action) {
      case "left":
        return g.steer(-1);
      case "right":
        return g.steer(1);
      case "straight":
        return g.down();
      case "up":
        return g.up();
      case "jump":
        return g.jump();
      case "flip-fwd":
        return g.flip(1);
      case "flip-back":
        return g.flip(-1);
      case "heading":
        return g.setHeading(value);
    }
  }

  bindChrome() {
    const { el } = this;
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      this.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    on(el.start, "click", () => this.start());
    on(el.again, "click", () => this.start());
    on(el.resume, "click", () => this.resume());
    on(el.paused, "pointerdown", (e) => {
      if (e.target === el.paused) this.resume();
    });

    el.zones.style.setProperty("--ski-zone-straight", STRAIGHT_ZONE);
    el.zones.style.setProperty("--ski-zone-diagonal", DIAGONAL_ZONE);
    on(el.zones, "animationend", () => {
      el.zones.hidden = true;
    });

    on(el.help, "click", () => {
      this.pause("help");
      el.helpDialog.showModal();
    });
    on(el.exit, "click", () => {
      if (!this.inRun) {
        this.leave();
        return;
      }
      this.pause("exit");
      el.exitDialog.showModal();
    });
    on(el.leave, "click", () => this.leave());

    // Closing a dialog (button, Escape or backdrop) picks the run back up
    for (const dialog of [el.helpDialog, el.exitDialog]) {
      on(dialog, "close", () => {
        if (this.pauseReason === "help" || this.pauseReason === "exit") this.resume();
        else el.stage.focus({ preventScroll: true });
      });
      on(dialog, "click", (e) => {
        if (e.target === dialog) dialog.close();
      });
      // Close explicitly: some browsers skip the built-in Escape while the game listens for keys
      on(dialog, "keydown", (e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        dialog.close();
      });
    }

    // Switching tabs, apps or taking a call shouldn't end a run
    on(document, "visibilitychange", () => {
      if (document.hidden) this.pause("away");
    });
    on(window, "blur", () => this.pause("away"));
    on(window, "pagehide", () => this.pause("away"));

    on(window, "beforeunload", (e) => {
      if (this.inRun && !this.leaving) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  leave() {
    this.leaving = true;
    window.location.assign(EXIT_URL);
  }
}
