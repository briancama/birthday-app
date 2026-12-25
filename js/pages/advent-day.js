import { BrispacePage } from "./brispace.js";
import {
  adventRequest,
  emitAchievements,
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
  ["done", "Checked off"],
  ["locked", "Too early"],
];
const WRITE_ACTIONS = new Set(["mark", "unmark", "rest"]);
// Item key for "Did something else today" (matches OWN_ITEM in routes/api-advent.js)
const OWN_ITEM = "own";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

class AdventDayPage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.level = this.data.me?.level || 1;
    // Which track's options are showing (view only; checking off from any track counts)
    this.track = this.defaultTrack();
    // Option keys whose Variations text is open (view only, never saved)
    this.openVariations = new Set();
    // Option keys whose How to is expanded, so re-renders don't collapse it
    this.openHowTo = new Set();
    this.syncFromDone();
    this.busy = false;
    // Check-off saves per item key: { want: item | null, sending } (see markItem)
    this.itemSaves = new Map();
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
    this.onBodyToggle = (e) => {
      if (!e.target.matches?.(".advent-howto")) return;
      const key = e.target.closest(".advent-option")?.dataset.key;
      if (!key) return;
      if (e.target.open) this.openHowTo.add(key);
      else this.openHowTo.delete(key);
    };
    this.previewBar?.addEventListener("click", this.onPreviewClick);
    this.gift.addEventListener("click", this.onGiftClick);
    this.body.addEventListener("click", this.onBodyClick);
    this.body.addEventListener("change", this.onBodyChange);
    this.body.addEventListener("toggle", this.onBodyToggle, true);
  }

  async onReady() {
    const stopStaleWatch = onStaleReturn(() => this.refresh());
    this.eventCleanup.push(() => {
      this.previewBar?.removeEventListener("click", this.onPreviewClick);
      this.gift.removeEventListener("click", this.onGiftClick);
      this.body.removeEventListener("click", this.onBodyClick);
      this.body.removeEventListener("change", this.onBodyChange);
      this.body.removeEventListener("toggle", this.onBodyToggle, true);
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
      // Level and track stay where the player left them (syncFromDone is first load only)
      this.data = await res.json();
      // Taps still saving win over the fetched data, so a refresh never undoes them
      this.itemSaves.forEach((entry, key) => this.applyItem(key, entry.want));
    } catch (err) {
      console.warn("Advent refresh failed:", err.message);
    }
    this.render();
  }

  get doneItems() {
    return this.me?.done?.items || [];
  }

  // First load: the level control starts from the latest checked-off exercise
  syncFromDone() {
    const last = this.doneItems.filter((i) => i.kind === "exercise").at(-1);
    if (!last) return;
    this.level = last.level;
    this.track = this.defaultTrack();
  }

  // The track holding the first checked-off exercise, else the preview / signed-up track,
  // else the first one
  defaultTrack() {
    const tracks = this.data.tracks || {};
    const first = this.doneItems.find((i) => i.kind === "exercise")?.exercise_key;
    const found =
      first && Object.keys(tracks).find((t) => tracks[t].some((o) => o.key === first));
    return (
      found ||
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
      html = `<p class="advent-panel">${escapeHtml(this.data.season.year)} is over. <a href="/advent">See how the crew did.</a></p>`;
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

  // A stand-in check-in so the checked-off state can be styled on any day
  sampleDone() {
    if (this.door.kind === "rest") return { kind: "rest", items: [] };
    const o = this.options[0];
    const item = o
      ? { item_key: o.key, kind: "exercise", exercise_key: o.key, level: this.level }
      : { item_key: OWN_ITEM, kind: "own" };
    return { kind: "open", items: [item] };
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
    const message = this.door.meditation
      ? "We're taking it slow today. A short guided meditation is waiting inside."
      : this.door.kind === "rest"
        ? "We're taking it slow today. Your gift is waiting."
        : "Today's gift is waiting.";
    return `
      <section class="advent-panel advent-unwrap">
        <p>${message}</p>
        <button type="button" class="advent-button" data-action="unwrap">Open it</button>
      </section>`;
  }

  // No send-off card: the stamps are the confirmation. An opened gate shows the check-off list;
  // rest shows the meditation card (or stamps the fireplace panel if the day has none). Once the
  // season closes only what was checked off shows.
  renderDone(done) {
    const open = this.data.season.is_open;
    let main;
    if (done.kind === "rest") {
      // The meditation card replaces the fireplace panel on rest days that have one
      main =
        this.renderMeditation() ||
        `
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
      </section>
      ${this.renderMeditation()}`;
  }

  // ── Rest-day meditation ────────────────────────────────────────────────────

  // A card that leads to the full-screen scene (/advent/day/:n/meditate), which has the
  // instructions and the player
  renderMeditation() {
    const m = this.door.meditation;
    if (!m) return "";
    const href = `/advent/day/${this.door.day}/meditate${this.data.preview ? "?preview=1" : ""}`;
    const finished = this.me?.done?.meditation_finished_at
      ? `<span class="advent-pick-stamp">Meditated</span>`
      : "";
    return `
      <section class="advent-panel advent-meditation" aria-labelledby="adventMeditationTitle">
        <p class="advent-meditation__kicker">Guided meditation &middot; about ${Number(m.minutes)} min</p>
        <h2 id="adventMeditationTitle">${escapeHtml(m.title)}</h2>
        <p>${escapeHtml(m.blurb)}</p>
        <div class="advent-panel__actions">
          <a class="advent-button" href="${href}">${finished ? "Listen again" : "Begin"}</a>
          ${finished}
        </div>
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

  // done = the opened gate with its checked-off items: those cards are stamped, the rest offer
  // "Did it". closed (season over): just the checked-off cards, no buttons.
  renderPicker(done = null, { closed = false } = {}) {
    const { labels } = this.data;
    const items = done?.items || [];
    const doneKeys = new Set(items.map((i) => i.item_key));
    const options = closed
      ? Object.values(this.data.tracks || {})
          .flat()
          .filter((o, i, all) => doneKeys.has(o.key) && all.findIndex((x) => x.key === o.key) === i)
      : this.options;
    // Track tabs: browse any track's options; notes mark the signed-up track and check-offs
    const trackKeys = Object.keys(this.data.tracks || {});
    const trackNote = (key) => {
      const count = this.data.tracks[key].filter((o) => doneKeys.has(o.key)).length;
      const notes = [key === this.me?.category ? "active" : "", count ? `${count} done` : ""];
      const text = notes.filter(Boolean).join(" · ");
      return text ? `<small class="advent-stamp__note">${text}</small>` : "";
    };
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
              <span>${escapeHtml(labels.categories[key]?.label || key)}${trackNote(key)}</span>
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
    const cards = options.map((o) => this.renderOption(o, items, closed)).join("");
    let own = "";
    if (doneKeys.has(OWN_ITEM)) {
      const undo = closed
        ? ""
        : ` <button type="button" class="advent-link" data-action="unmark" data-key="${OWN_ITEM}">Undo</button>`;
      own = `<p class="advent-own advent-own--picked"${this.stampAttr(OWN_ITEM)}><span class="advent-pick-stamp">Did my own thing</span>${undo}</p>`;
    } else if (!closed) {
      own = `<button type="button" class="advent-link advent-own" data-action="mark" data-key="${OWN_ITEM}">Did something else today</button>`;
    }
    return `
      ${tracks}
      ${levels}
      ${cards ? `<div class="advent-options" data-count="${options.length}">${cards}</div>` : ""}
      ${own}`;
  }

  renderOption(o, items, closed) {
    const item = items.find((i) => i.item_key === o.key);
    let mode = "todo";
    if (item) mode = closed || item.level === this.level ? "done" : "update";
    return optionCardHtml(o, {
      // Season over: each card shows the level it was done at
      level: closed && item ? item.level : this.level,
      showVariations: this.openVariations.has(o.key),
      showHowTo: this.openHowTo.has(o.key),
      mode,
      readOnly: closed,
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
    if (!btn) return;
    const action = btn.dataset.action;
    // Check-offs save in the background, so only the gate-level actions wait on `busy`
    if (this.busy && action !== "mark" && action !== "unmark" && action !== "variations") return;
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
    } else if (action === "mark") {
      const key = btn.dataset.key;
      this.markItem(
        key,
        key === OWN_ITEM
          ? { item_key: OWN_ITEM, kind: "own" }
          : { item_key: key, kind: "exercise", exercise_key: key, level: this.level }
      );
    } else if (action === "unmark") {
      this.markItem(btn.dataset.key, null);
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
      emitAchievements(result?.achievements);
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
      emitAchievements(result.achievements);
      this.stampKey = body.kind;
      await this.refresh();
    } catch (err) {
      btn.disabled = false;
      this.showErrorToast(err.message);
    } finally {
      this.busy = false;
    }
  }

  // Puts an item into (or, with null, takes it out of) the local check-off list. Marking on an
  // unopened gate opens it locally too, the same as the server does.
  applyItem(key, item) {
    const me = this.data.me;
    if (!me) return;
    if (!me.done) {
      if (!item) return;
      me.done = { kind: "open", is_backfill: this.door.date < localToday(), items: [] };
      if (!me.opened_days?.includes(this.door.day)) me.opened_days?.push(this.door.day);
    }
    const items = me.done.items.filter((i) => i.item_key !== key);
    if (item) {
      const prev = me.done.items.find((i) => i.item_key === key);
      items.push(prev ? { ...prev, ...item } : item);
    }
    me.done.items = items;
  }

  // Optimistic check-off: the card flips (and stamps) right away, then saves in the background.
  // Each item key has its own queue: taps on different cards all save in parallel, and repeated
  // taps on one card only send the latest state once the earlier request is done.
  // A failed save puts the server's state back and says so.
  markItem(key, item) {
    this.applyItem(key, item);
    this.stampKey = item ? key : null;
    this.render();
    let entry = this.itemSaves.get(key);
    if (!entry) this.itemSaves.set(key, (entry = { want: item, sending: false }));
    entry.want = item;
    if (!entry.sending) this.flushItem(key, entry);
  }

  async flushItem(key, entry) {
    entry.sending = true;
    try {
      let sent;
      do {
        sent = entry.want;
        const result = await adventRequest(
          this.year,
          sent ? "PUT" : "DELETE",
          `/checkins/${this.door.day}/items/${encodeURIComponent(key)}`,
          sent ? { level: sent.level, localDate: localToday() } : undefined
        );
        if (result.lit?.length) {
          this.showSuccessToast("Gate cleared. The crew just pulled further ahead of the Yeti!");
        }
        emitAchievements(result.achievements);
        // Quietly keep the server's copy (no re-render, so the stamp doesn't replay)
        if (sent && result.item && entry.want === sent) this.applyItem(key, result.item);
      } while (entry.want !== sent);
      this.itemSaves.delete(key);
    } catch (err) {
      this.itemSaves.delete(key);
      this.showErrorToast(`${err.message} That one wasn't saved.`);
      await this.refresh();
    }
  }
}

export { AdventDayPage };
