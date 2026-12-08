import { adventRequest, localToday } from "../components/advent-shared.js";
import { SnowScene } from "../components/advent-snow-scene.js";

// A failed finish save retries on later playback, no sooner than this
const RETRY_MS = 15000;
// While playing, the exit link and controls fade after this long without input
const IDLE_MS = 3500;

function clockTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Standalone rest-day meditation (no site shell, like the ski game): the snow scene runs behind
// the instructions; Begin starts the audio. body[data-state] = intro | playing | paused | ended.
class AdventMeditatePage {
  constructor() {
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.meditation = this.data.day.meditation;
    this.finishedAt = this.data.finished_at;
    this.saving = false;
    this.retryAt = 0;
    this.saveError = null;
    this.idleTimer = 0;
    this.cleanups = [];
    const $ = (id) => document.getElementById(id);
    this.els = {
      begin: $("meditateBegin"),
      note: $("meditateNote"),
      intro: $("meditateIntro"),
      end: $("meditateEnd"),
      stamp: $("meditateStamp"),
      endNote: $("meditateEndNote"),
      again: $("meditateAgain"),
      controls: $("meditateControls"),
      toggle: $("meditateToggle"),
      seek: $("meditateSeek"),
      time: $("meditateTime"),
    };
  }

  init() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.scene = new SnowScene(document.getElementById("meditateScene"), {
      seed: this.data.day.day,
      reducedMotion: reduced,
    });
    this.scene.start();
    this.cleanups.push(() => this.scene.destroy());

    const audio = (this.audio = new Audio());
    audio.preload = "metadata";
    audio.src = this.meditation.src;

    const on = (target, type, fn) => {
      target.addEventListener(type, fn);
      this.cleanups.push(() => target.removeEventListener(type, fn));
    };
    const sync = () => {
      this.checkFinished();
      this.sync();
    };
    ["timeupdate", "seeked", "loadedmetadata", "play", "pause"].forEach((t) => on(audio, t, sync));
    on(audio, "ended", () => {
      this.checkFinished();
      this.setState("ended");
    });
    on(audio, "error", () => this.showMissing());
    on(this.els.begin, "click", () => this.play());
    on(this.els.again, "click", () => {
      audio.currentTime = 0;
      this.play();
    });
    on(this.els.toggle, "click", () => (audio.paused ? this.play() : audio.pause()));
    on(this.els.seek, "input", () => {
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = (Number(this.els.seek.value) / 1000) * audio.duration;
      }
      sync();
    });
    ["pointermove", "pointerdown", "keydown"].forEach((t) => on(document, t, () => this.wake()));
    this.cleanups.push(() => {
      clearTimeout(this.idleTimer);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    });

    if ("mediaSession" in navigator && typeof MediaMetadata === "function") {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.meditation.title,
        artist: "Guided meditation",
      });
    }
    this.sync();
  }

  cleanup() {
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
  }

  setState(state) {
    document.body.dataset.state = state;
    this.els.intro.hidden = state !== "intro";
    this.els.end.hidden = state !== "ended";
    this.els.controls.hidden = state === "intro" || state === "ended";
    if (state === "ended") {
      this.syncEnd();
      this.els.end.querySelector(".meditate-button")?.focus({ preventScroll: true });
    }
    this.wake();
  }

  // End card: the stamp once saved, or why it isn't yet
  syncEnd() {
    this.els.stamp.hidden = !this.finished;
    this.els.endNote.textContent =
      !this.finished && this.saveError ? `${this.saveError} It wasn't saved.` : "";
  }

  play() {
    this.audio.play().then(
      () => {
        if (document.body.dataset.state !== "playing") this.setState("playing");
        this.els.toggle.focus({ preventScroll: true });
      },
      (err) => {
        if (err.name !== "AbortError") this.showMissing();
      }
    );
  }

  showMissing() {
    this.audio.pause();
    this.setState("intro");
    this.els.begin.disabled = true;
    this.els.note.textContent = "This recording isn't up yet. Check back soon.";
  }

  // Shows the exit + controls again, then fades them while playing
  wake() {
    document.body.removeAttribute("data-idle");
    clearTimeout(this.idleTimer);
    if (document.body.dataset.state !== "playing") return;
    this.idleTimer = setTimeout(() => document.body.setAttribute("data-idle", ""), IDLE_MS);
  }

  sync() {
    const { audio, els } = this;
    const known = Number.isFinite(audio.duration) && audio.duration > 0;
    const duration = known ? audio.duration : this.meditation.minutes * 60;
    const state = document.body.dataset.state;
    if (state === "playing" && audio.paused && !audio.ended) this.setState("paused");
    else if (state === "paused" && !audio.paused) this.setState("playing");
    els.toggle.textContent = audio.paused ? "Play" : "Pause";
    els.toggle.setAttribute("aria-label", audio.paused ? "Play" : "Pause");
    els.seek.disabled = !known;
    if (!els.seek.matches(":active")) {
      els.seek.value = String(Math.round((audio.currentTime / duration) * 1000) || 0);
    }
    els.seek.style.setProperty("--meditate-seek-fill", `${Number(els.seek.value) / 10}%`);
    els.time.textContent = `${clockTime(audio.currentTime)} / ${clockTime(duration)}`;
  }

  get finished() {
    return !!this.finishedAt;
  }

  // Finished once the playhead reaches the finish share (played or seeked there)
  checkFinished() {
    const { audio } = this;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    if (audio.currentTime >= audio.duration * (this.meditation.finish_share || 0.8)) {
      this.saveFinished();
    }
  }

  // Saves once. Previews and closed seasons only mark it locally.
  async saveFinished() {
    if (this.finished || this.saving || Date.now() < this.retryAt) return;
    if (this.data.preview || !this.data.season.is_open) {
      this.finishedAt = new Date().toISOString();
      return;
    }
    this.saving = true;
    try {
      const result = await adventRequest(
        this.year,
        "PUT",
        `/checkins/${this.data.day.day}/meditation`,
        { localDate: localToday() }
      );
      this.finishedAt = result.meditation_finished_at || new Date().toISOString();
      this.saveError = null;
    } catch (err) {
      this.retryAt = Date.now() + RETRY_MS;
      this.saveError = err.message;
      console.warn("Advent meditation save failed:", err.message);
    } finally {
      this.saving = false;
      if (document.body.dataset.state === "ended") this.syncEnd();
    }
  }
}

export { AdventMeditatePage };
