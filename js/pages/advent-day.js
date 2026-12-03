import { BrispacePage } from "./brispace.js";
import {
  adventRequest,
  monthDay,
  sampleNames,
  localToday,
  escapeHtml,
  onStaleReturn,
} from "../components/advent-shared.js";
import { optionCardHtml } from "../components/advent-option-card.js";

const LEFT_ON_SLOPE = "Not cleared yet. Go back for it any time before Christmas Eve.";
// Shake + lid pop before the cards rise in
const SHAKE_MS = 360;
const UNWRAP_MS = 900;
// Admin preview: which state of the gate to show (nothing is saved)
const PREVIEW_STATES = [
  ["wrapped", "Wrapped"],
  ["open", "Open"],
  ["done", "Picked"],
  ["locked", "Too early"],
];
const WRITE_ACTIONS = new Set(["check-in", "own", "rest"]);

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

class AdventDayPage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.level = this.data.me?.level || 1;
    // Which track's options are showing (view only; picking from any track counts)
    this.track = this.defaultTrack();
    // Option keys whose Variations text is open (view only, never saved)
    this.openVariations = new Set();
    this.syncFromDone();
    this.busy = false;
    this.opening = false;
    this.timers = [];
    this.revealNext = false;
    this.stampKey = null;
    this.previewState = "wrapped";
    // render() runs before init() finishes; listen right away so early taps count
    this.previewBar = document.getElementById("adventPreviewBar");
    this.onPreviewClick = (e) => {
      const btn = e.target.closest("[data-preview-state]");
      if (!btn) return;
      this.previewState = btn.dataset.previewState;
      this.previewDone = null;
      this.render();
    };
    this.gift = document.getElementById("adventDayGift");
    this.onGiftClick = () => this.unwrap();
    this.body = document.getElementById("adventDayBody");
    this.onBodyClick = (e) => this.handleClick(e);
    this.onBodyChange = (e) => this.handleChange(e);
    this.previewBar?.addEventListener("click", this.onPreviewClick);
    this.gift.addEventListener("click", this.onGiftClick);
    this.body.addEventListener("click", this.onBodyClick);
    this.body.addEventListener("change", this.onBodyChange);
  }

  async onReady() {
    const stopStaleWatch = onStaleReturn(() => this.refresh());
    this.eventCleanup.push(() => {
      this.previewBar?.removeEventListener("click", this.onPreviewClick);
      this.gift.removeEventListener("click", this.onGiftClick);
      this.body.removeEventListener("click", this.onBodyClick);
      this.body.removeEventListener("change", this.onBodyChange);
      this.timers.forEach(clearTimeout);
      stopStaleWatch();
    });
    await super.onReady();
  }

  async refresh() {
    try {
      const query = this.data.preview ? this.previewQuery(this.data.preview.track) : "";
      const res = await fetch(
        `/api/advent/${encodeURIComponent(this.year)}/day/${this.data.day.day}${query}`
      );
      if (!res.ok) throw new Error("Couldn't refresh this gate");
      this.data = await res.json();
      this.syncFromDone();
    } catch (err) {
      console.warn("Advent refresh failed:", err.message);
    }
    this.render();
  }

  // The level control starts from the saved pick so the picked card matches it
  syncFromDone() {
    const done = this.data.me?.done;
    if (done?.kind !== "exercise") return;
    this.level = done.level;
    this.track = this.defaultTrack();
  }

  // The track holding today's pick, else the preview / signed-up track, else the first one
  defaultTrack() {
    const tracks = this.data.tracks || {};
    const pick = this.data.me?.done?.exercise_key;
    const picked = pick && Object.keys(tracks).find((t) => tracks[t].some((o) => o.key === pick));
    return (
      picked ||
      this.data.preview?.track ||
      this.data.me?.category ||
      Object.keys(this.data.labels.categories)[0]
    );
  }

  // Options for the track being viewed
  get options() {
    return this.data.tracks?.[this.track] || this.data.options || [];
  }

  get me() {
    return this.data.me;
  }

  get door() {
    return this.data.day;
  }

  // Unwrapping is remembered per player per day on this device
  get unwrapKey() {
    return `advent-unwrapped:${this.year}:${this.userId || "guest"}:${this.door.day}`;
  }

  hasUnwrapped() {
    try {
      return localStorage.getItem(this.unwrapKey) === "1";
    } catch {
      return true;
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    const today = localToday();
    const door = this.door;
    const preview = this.data.preview;
    let done = this.me?.done || null;
    let locked = door.date > today;
    let wrapped;
    if (preview) {
      locked = this.previewState === "locked";
      done = this.previewState === "done" ? done || (this.previewDone ||= this.sampleDone()) : null;
      wrapped = this.previewState === "wrapped";
    } else {
      wrapped =
        this.data.signed_in && this.data.season.is_open && !locked && !done && !this.hasUnwrapped();
    }
    const leftOnSlope = !preview && !done && !locked && door.date < today;
    this.renderPreviewBar();

    // Title/subtitle come from the payload: edited copy or the default for the day's kind
    document.getElementById("adventDayDate").textContent =
      `${monthDay(door.date)} · ${door.day} of ${this.data.days.length}`;
    document.getElementById("adventDayTitle").textContent = door.title || `Gate ${door.day}`;
    document.getElementById("adventDaySub").textContent = done
      ? "Nice work."
      : leftOnSlope
        ? LEFT_ON_SLOPE
        : door.subtitle || "";
    if (!this.opening) {
      this.gift.dataset.state = locked ? "locked" : wrapped ? "wrapped" : "opened";
    }
    this.gift.disabled = !wrapped;
    this.gift.closest(".advent-day__head").toggleAttribute("data-unwrap", wrapped);

    let html;
    if (!this.data.signed_in) {
      html = `<p class="advent-panel">Sign in to clear this gate.</p>`;
    } else if (locked) {
      html = `<p class="advent-panel">Too early. This gate opens ${monthDay(door.date)}.</p>`;
    } else if (wrapped) {
      html = this.renderUnwrap();
    } else if (done) {
      html = this.renderDone(done);
    } else if (!this.data.season.is_open) {
      html = `<p class="advent-panel">${escapeHtml(this.data.season.year)} is over. Thanks for playing.</p>`;
    } else if (door.kind === "rest") {
      html = this.renderRest();
    } else {
      html = this.renderPicker();
    }
    if (this.data.signed_in && !locked && !wrapped && door.kind === "rest") {
      html += this.renderWrapped(today);
    }
    html += this.renderPresence(locked);
    // One-shot animation flags: the next render won't replay them
    this.body.toggleAttribute("data-reveal", this.revealNext);
    this.revealNext = false;
    this.body.innerHTML = html;
    this.stampKey = null;
  }

  // ── Admin preview ──────────────────────────────────────────────────────────

  previewQuery(track) {
    return `?preview=1${track ? `&track=${encodeURIComponent(track)}` : ""}`;
  }

  // A stand-in check-in so the Cleared state can be styled on any day
  sampleDone() {
    if (this.door.kind === "rest") return { kind: "rest" };
    const o = this.options[0];
    if (!o) return { kind: "own" };
    return {
      kind: "exercise",
      exercise_key: o.key,
      level: this.level,
      low_impact: false,
      exercise_name: o.name,
      amount: (o.amounts || [])[this.level - 1] || null,
    };
  }

  renderPreviewBar() {
    const bar = document.getElementById("adventPreviewBar");
    const preview = this.data.preview;
    if (!bar) return;
    bar.hidden = !preview;
    if (!preview) return;
    const current = this.door.day;
    const days = this.data.days
      .map(
        (d) =>
          `<li><a href="/advent/day/${d.day}${this.previewQuery(preview.track)}"${
            d.day === current ? ' aria-current="page"' : ""
          } data-kind="${escapeHtml(d.kind)}">${d.day}</a></li>`
      )
      .join("");
    const tracks = Object.entries(this.data.labels.categories)
      .map(
        ([key, c]) =>
          `<a class="advent-preview__chip" href="/advent/day/${current}${this.previewQuery(key)}"${
            key === preview.track ? ' aria-current="true"' : ""
          }>${escapeHtml(c.label)}</a>`
      )
      .join("");
    const states = PREVIEW_STATES.map(
      ([key, label]) =>
        `<button type="button" class="advent-preview__chip" data-preview-state="${key}" aria-pressed="${
          key === this.previewState
        }">${label}</button>`
    ).join("");
    bar.innerHTML = `
      <p class="advent-preview__label">Admin preview · check-ins are off</p>
      <ol class="advent-preview__days">${days}</ol>
      <div class="advent-preview__row">
        <div class="advent-preview__group" aria-label="Track">${tracks}</div>
        <div class="advent-preview__group" aria-label="Gate state">${states}</div>
      </div>`;
  }

  renderUnwrap() {
    return `
      <section class="advent-panel advent-unwrap">
        <p>Today's gift is waiting.</p>
        <button type="button" class="advent-button" data-action="unwrap">Open it</button>
      </section>`;
  }

  // No send-off card: the stamp is the confirmation. Exercise/own keep the cards switchable;
  // rest stamps the fireplace panel. Once the season closes only the pick is shown.
  renderDone(done) {
    const open = this.data.season.is_open;
    let main;
    if (done.kind === "rest") {
      main = `
        <section class="advent-panel advent-panel--rest advent-panel--done"${this.stampAttr("rest")}>
          <p class="advent-pick-stamp">Warmed by the fire</p>
          <p>No exercise today. You checked in, and that clears the gate.</p>
        </section>`;
    } else {
      main = this.renderPicker(done, { closed: !open });
    }
    return `
      ${main}
      <div class="advent-day__next">
        <a class="advent-button" href="/advent">Back to the calendar</a>
        <p class="advent-ski-earned">
          Go for the high score in <a class="advent-link" href="/advent/ski">Yeti, Set, Ski</a>
        </p>
      </div>`;
  }

  // Marks the element that was just picked so its stamp animates once
  stampAttr(key) {
    return this.stampKey === key ? " data-stamp-now" : "";
  }

  renderRest() {
    return `
      <section class="advent-panel advent-panel--rest">
        <p>No exercise today. Check in to warm up by the fire, and it counts as clearing the gate.</p>
        <button type="button" class="advent-button" data-action="rest">Warm up by the fire</button>
      </section>`;
  }

  renderWrapped(today) {
    if (!this.me) return "";
    const opened = new Set(this.me.opened_days);
    const wrapped = this.data.days.filter(
      (d) => d.date <= today && d.day !== this.door.day && !opened.has(d.day)
    );
    if (!wrapped.length) {
      return `<section class="advent-panel"><h2>Gates you missed</h2><p>None. You're all caught up.</p></section>`;
    }
    const items = wrapped
      .map(
        (d) =>
          `<li><a href="/advent/day/${d.day}">${monthDay(d.date)}${d.date === today ? " (today)" : ""}</a></li>`
      )
      .join("");
    return `
      <section class="advent-panel">
        <h2>Gates you missed</h2>
        <p>Open any of these before Christmas Eve and they count.</p>
        <ul class="advent-wrapped">${items}</ul>
      </section>`;
  }

  // done = the saved pick (or null): its card is stamped, the others offer a switch.
  // closed (season over): just the pick, nothing to switch.
  renderPicker(done = null, { closed = false } = {}) {
    const { labels } = this.data;
    const options = closed
      ? Object.values(this.data.tracks || {})
          .flat()
          .filter((o) => done?.kind === "exercise" && o.key === done.exercise_key)
      : this.options;
    // Track tabs: browse any track's options; the signed-up one is marked "yours"
    const trackKeys = Object.keys(this.data.tracks || {});
    const tracks =
      closed || trackKeys.length < 2
        ? ""
        : `
        <fieldset class="advent-levels advent-tracks-pick">
          <legend>Track</legend>
          ${trackKeys
            .map(
              (key) => `
            <label class="advent-stamp">
              <input type="radio" name="track" value="${escapeHtml(key)}" ${key === this.track ? "checked" : ""} />
              <span>${escapeHtml(labels.categories[key]?.label || key)}${
                key === this.me?.category ? '<small class="advent-stamp__note">active</small>' : ""
              }</span>
            </label>`
            )
            .join("")}
        </fieldset>`;
    const sameLevels = closed || options.every((o) => o.same_all_levels);
    const levels = sameLevels
      ? ""
      : `
        <fieldset class="advent-levels">
          <legend>Level</legend>
          ${[1, 2, 3]
            .map(
              (n) => `
            <label class="advent-stamp">
              <input type="radio" name="level" value="${n}" ${n === this.level ? "checked" : ""} />
              <span>${escapeHtml(labels.levels[n].label)}</span>
            </label>`
            )
            .join("")}
        </fieldset>`;
    const cards = options.map((o) => this.renderOption(o, done)).join("");
    let own = "";
    if (done?.kind === "own") {
      own = `<p class="advent-own advent-own--picked"${this.stampAttr("own")}><span class="advent-pick-stamp">Doing my own thing</span></p>`;
    } else if (!closed) {
      own = `<button type="button" class="advent-link advent-own" data-action="own">Did something else today</button>`;
    }
    return `
      ${tracks}
      ${levels}
      ${cards ? `<div class="advent-options" data-count="${options.length}">${cards}</div>` : ""}
      ${own}`;
  }

  renderOption(o, done) {
    let mode = "pick";
    // Opened with nothing picked yet: cards read as fresh picks
    if (done && done.kind !== "open") {
      mode = "switch";
      if (done.kind === "exercise" && done.exercise_key === o.key) {
        mode = this.level !== done.level ? "update" : "picked";
      }
    }
    return optionCardHtml(o, {
      level: this.level,
      showVariations: this.openVariations.has(o.key),
      mode,
      stampNow: o.key === this.stampKey,
    });
  }

  renderPresence(locked) {
    const names = this.data.presence || [];
    if (locked || !names.length) return "";
    return `<p class="advent-presence">Cleared this gate: ${escapeHtml(sampleNames(names))}</p>`;
  }

  // ── Actions ────────────────────────────────────────────────────────────────

  handleChange(e) {
    if (e.target.name === "track") {
      this.track = e.target.value;
      this.render();
      return;
    }
    if (e.target.name !== "level") return;
    this.level = Number(e.target.value);
    this.render();
  }

  handleClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn || this.busy) return;
    const action = btn.dataset.action;
    if (this.data.preview && WRITE_ACTIONS.has(action)) {
      this.showErrorToast("Preview only: check-ins are off.");
      return;
    }
    if (action === "unwrap") {
      this.unwrap();
    } else if (action === "variations") {
      const key = btn.dataset.key;
      if (this.openVariations.has(key)) this.openVariations.delete(key);
      else this.openVariations.add(key);
      this.render();
    } else if (action === "check-in") {
      this.checkIn(btn, {
        kind: "exercise",
        exerciseKey: btn.dataset.key,
        level: this.level,
      });
    } else if (action === "own") {
      this.checkIn(btn, { kind: "own" });
    } else if (action === "rest") {
      this.checkIn(btn, { kind: "rest" });
    }
  }

  // Opening the gift is the check-in (rest days save as rest). The request runs alongside the
  // shake + lid pop; the cards rise in once both are done. Preview just flips to Open.
  unwrap() {
    if (this.opening || this.gift.disabled) return;
    const save = this.data.preview ? Promise.resolve(null) : this.saveOpen();
    const finish = async () => {
      const result = await save;
      this.opening = false;
      if (this.data.preview) this.previewState = "open";
      else {
        try {
          localStorage.setItem(this.unwrapKey, "1");
        } catch {
          // Private mode: they'll just unwrap again next visit
        }
      }
      if (result?.lit?.length) {
        this.showSuccessToast("Gate cleared. The crew just pulled further ahead of the Yeti!");
      }
      this.revealNext = true;
      if (this.door.kind === "rest") this.stampKey = "rest";
      if (result) await this.refresh();
      else this.render();
    };
    if (reducedMotion()) {
      finish();
      return;
    }
    this.opening = true;
    this.gift.disabled = true;
    this.gift.dataset.state = "shaking";
    this.timers.push(
      setTimeout(() => {
        this.gift.dataset.state = "opened";
      }, SHAKE_MS),
      setTimeout(finish, UNWRAP_MS)
    );
  }

  // Check in as opened; failures keep the gift open but tell the player
  async saveOpen() {
    try {
      return await adventRequest(this.year, "PUT", `/checkins/${this.door.day}`, {
        kind: "open",
        localDate: localToday(),
      });
    } catch (err) {
      this.showErrorToast(err.message);
      return null;
    }
  }

  async checkIn(btn, body) {
    this.busy = true;
    btn.disabled = true;
    try {
      const result = await adventRequest(this.year, "PUT", `/checkins/${this.door.day}`, {
        ...body,
        localDate: localToday(),
      });
      if (result.lit?.length) {
        this.showSuccessToast("Gate cleared. The crew just pulled further ahead of the Yeti!");
      }
      this.stampKey = body.kind === "exercise" ? body.exerciseKey : body.kind;
      await this.refresh();
    } catch (err) {
      btn.disabled = false;
      this.showErrorToast(err.message);
    } finally {
      this.busy = false;
    }
  }
}

export { AdventDayPage };
