import { BrispacePage } from "./brispace.js";
import {
  adventRequest,
  monthDay,
  nameList,
  localToday,
  escapeHtml,
  onStaleReturn,
} from "../components/advent-shared.js";

const TITLES = {
  kickoff: ["Kickoff", "Day one. Everyone starts here."],
  regular: [null, "Pick one and get moving."],
  rest: ["Rest day", "Take a breather. It still counts."],
  finale: ["Christmas Eve finale", "24 of anything to finish the run."],
};
const LEFT_ON_SLOPE = "Not cleared yet. Go back for it any time before Christmas Eve.";

class AdventDayPage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.level = this.data.me?.level || 1;
    this.lowImpact = new Set();
    this.busy = false;
  }

  async onReady() {
    const body = document.getElementById("adventDayBody");
    const onClick = (e) => this.handleClick(e);
    const onChange = (e) => this.handleChange(e);
    body.addEventListener("click", onClick);
    body.addEventListener("change", onChange);
    const stopStaleWatch = onStaleReturn(() => this.refresh());
    this.eventCleanup.push(() => {
      body.removeEventListener("click", onClick);
      body.removeEventListener("change", onChange);
      stopStaleWatch();
    });
    await super.onReady();
  }

  async refresh() {
    try {
      const res = await fetch(
        `/api/advent/${encodeURIComponent(this.year)}/day/${this.data.day.day}`
      );
      if (!res.ok) throw new Error("Couldn't refresh this gate");
      this.data = await res.json();
    } catch (err) {
      console.warn("Advent refresh failed:", err.message);
    }
    this.render();
  }

  get me() {
    return this.data.me;
  }

  get door() {
    return this.data.day;
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    const today = localToday();
    const door = this.door;
    const done = this.me?.done || null;
    const locked = door.date > today;
    const leftOnSlope = !done && !locked && door.date < today;

    const [title, sub] = TITLES[door.kind];
    document.getElementById("adventDayDate").textContent =
      `${monthDay(door.date)} · ${door.day} of ${this.data.days.length}`;
    document.getElementById("adventDayTitle").textContent = title || `Gate ${door.day}`;
    document.getElementById("adventDaySub").textContent = done
      ? "Nice work."
      : leftOnSlope
        ? LEFT_ON_SLOPE
        : sub;
    document.getElementById("adventDayGift").dataset.state = done
      ? "opened"
      : locked
        ? "locked"
        : "wrapped";

    let html;
    if (!this.data.signed_in) {
      html = `<p class="advent-panel">Sign in to clear this gate.</p>`;
    } else if (locked) {
      html = `<p class="advent-panel">Too early. This gate opens ${monthDay(door.date)}.</p>`;
    } else if (done) {
      html = this.renderDone(done);
    } else if (!this.data.season.is_open) {
      html = `<p class="advent-panel">${escapeHtml(this.data.season.year)} is over. Thanks for playing.</p>`;
    } else if (door.kind === "rest") {
      html = this.renderRest();
    } else {
      html = this.renderPicker();
    }
    if (this.data.signed_in && !locked && door.kind === "rest") html += this.renderWrapped(today);
    html += this.renderPresence(locked);
    document.getElementById("adventDayBody").innerHTML = html;
  }

  renderDone(done) {
    const { labels } = this.data;
    let what;
    if (done.kind === "rest") what = "You warmed up by the fire.";
    else if (done.kind === "own") what = "You did your own thing. Counts the same.";
    else {
      const parts = [done.exercise_name, done.amount, labels.levels[done.level]?.label];
      if (done.low_impact) parts.push("low-impact");
      what = parts.filter(Boolean).map(escapeHtml).join(" · ");
    }
    const undo = this.data.season.is_open
      ? `<button type="button" class="advent-link" data-action="undo">Undo</button>`
      : "";
    return `
      <section class="advent-panel advent-panel--done">
        <h2>Gate cleared.</h2>
        <p>${what}</p>
        <div class="advent-panel__actions">
          <a class="advent-button" href="/advent">Back to the calendar</a>
          ${undo}
        </div>
      </section>
      <p class="advent-ski-earned">
        You've earned a run. <a class="advent-link" href="/advent/ski">Play Yeti, Set, Ski</a>
      </p>`;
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

  renderPicker() {
    const { options, labels } = this.data;
    const sameLevels = options.every((o) => o.same_all_levels);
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
    const cards = options.map((o) => this.renderOption(o)).join("");
    return `
      ${levels}
      <div class="advent-options" data-count="${options.length}">${cards}</div>
      <button type="button" class="advent-link advent-own" data-action="own">Did something else today</button>`;
  }

  renderOption(o) {
    const low = this.lowImpact.has(o.key);
    const chips = o.equipment.length
      ? `<ul class="advent-chips">${o.equipment.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>`
      : "";
    const howTo =
      o.how_to || o.low_impact
        ? `<details class="advent-howto">
            <summary>How to</summary>
            ${o.how_to ? `<p>${escapeHtml(o.how_to)}</p>` : ""}
            ${o.low_impact ? `<p><strong>Low-impact:</strong> ${escapeHtml(o.low_impact)}</p>` : ""}
          </details>`
        : "";
    const lowToggle = o.low_impact
      ? `<button type="button" class="advent-toggle" data-action="low-impact" data-key="${escapeHtml(o.key)}" aria-pressed="${low}">Low-impact</button>`
      : "";
    return `
      <article class="advent-option" data-low-impact="${low}">
        <h2 class="advent-option__name">${escapeHtml(o.name)}</h2>
        <p class="advent-option__amount">${escapeHtml(o.amounts[this.level - 1])}</p>
        ${o.detail ? `<p class="advent-option__detail">${escapeHtml(o.detail)}</p>` : ""}
        ${low ? `<p class="advent-option__low">${escapeHtml(o.low_impact)}</p>` : ""}
        ${chips}
        ${howTo}
        <div class="advent-option__actions">
          ${lowToggle}
          <button type="button" class="advent-button" data-action="check-in" data-key="${escapeHtml(o.key)}">Done!</button>
        </div>
      </article>`;
  }

  renderPresence(locked) {
    const names = this.data.presence || [];
    if (locked || !names.length) return "";
    return `<p class="advent-presence">Cleared this gate: ${escapeHtml(nameList(names))}</p>`;
  }

  // ── Actions ────────────────────────────────────────────────────────────────

  handleChange(e) {
    if (e.target.name !== "level") return;
    this.level = Number(e.target.value);
    this.render();
  }

  handleClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn || this.busy) return;
    const action = btn.dataset.action;
    if (action === "low-impact") {
      const key = btn.dataset.key;
      if (this.lowImpact.has(key)) this.lowImpact.delete(key);
      else this.lowImpact.add(key);
      this.render();
    } else if (action === "check-in") {
      this.checkIn(btn, {
        kind: "exercise",
        exerciseKey: btn.dataset.key,
        level: this.level,
        lowImpact: this.lowImpact.has(btn.dataset.key),
      });
    } else if (action === "own") {
      this.checkIn(btn, { kind: "own" });
    } else if (action === "rest") {
      this.checkIn(btn, { kind: "rest" });
    } else if (action === "undo") {
      this.undo(btn);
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
      this.showSuccessToast(
        result.lit?.length
          ? "Gate cleared. The crew just pulled further ahead of the Yeti!"
          : "Gate cleared."
      );
      await this.refresh();
    } catch (err) {
      btn.disabled = false;
      this.showErrorToast(err.message);
    } finally {
      this.busy = false;
    }
  }

  async undo(btn) {
    this.busy = true;
    btn.disabled = true;
    try {
      await adventRequest(this.year, "DELETE", `/checkins/${this.door.day}`);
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
