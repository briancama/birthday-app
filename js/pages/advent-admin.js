import { BrispacePage } from "./brispace.js";
import { adventRequest, monthDay, localToday, escapeHtml } from "../components/advent-shared.js";
import { optionCardHtml } from "../components/advent-option-card.js";

// /advent/admin: edit each gate's headline and every track's options, with a live player preview.
// Form state lives in this.drafts (option key -> editable fields) until saved; nothing autosaves.

const KIND_TAGS = { kickoff: "Kickoff", rest: "Rest", finale: "Finale" };

const optionKey = (day, track, slot) => `${day}:${track}:${slot}`;

function parseKey(key) {
  const [day, track, slot] = key.split(":");
  return { day: Number(day), track, slot };
}

function equipmentList(text) {
  return String(text || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

// Form-shaped copy of an option (equipment as editable text)
function editable(o) {
  return {
    name: o.name || "",
    detail: o.detail || "",
    amounts: [0, 1, 2].map((i) => (o.amounts || [])[i] || ""),
    how_to: o.how_to || "",
    low_impact: o.low_impact || "",
    equipment_text: (o.equipment || []).join(", "),
    links: (o.links || []).map((link) => ({ label: link.label || "", url: link.url || "" })),
  };
}

// What the server would store for a form state; used for saving, previewing and dirty checks
function toBody(draft) {
  return {
    name: draft.name.trim(),
    detail: draft.detail.trim(),
    amounts: draft.amounts.map((a) => a.trim()),
    how_to: draft.how_to.trim(),
    low_impact: draft.low_impact.trim(),
    equipment: equipmentList(draft.equipment_text),
    links: draft.links
      .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
      .filter((link) => link.label || link.url),
  };
}

function sameContent(draft, option) {
  return JSON.stringify(toBody(draft)) === JSON.stringify(toBody(editable(option)));
}

function savedAt(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

class AdventAdminPage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.drafts = new Map();
    this.dayDrafts = new Map();
    this.status = new Map();
    this.openVariations = new Set();
    this.level = 1;
    this.track = Object.keys(this.data.labels.categories)[0];
    this.dayNumber = this.initialDay();
    this.busy = false;
  }

  initialDay() {
    const fromHash = Number((location.hash.match(/^#day-(\d+)$/) || [])[1]);
    if (this.data.days.some((d) => d.day === fromHash)) return fromHash;
    const today = localToday();
    const next = this.data.days.find((d) => d.date >= today);
    return (next || this.data.days[0]).day;
  }

  get day() {
    return this.data.days.find((d) => d.day === this.dayNumber);
  }

  // The forms are usable as soon as they render, so bind before BasePage's slower setup
  // (auth, achievements, service worker), which only reaches onReady() once it finishes.
  async init() {
    this.bindEvents();
    await super.init();
  }

  bindEvents() {
    const root = document.getElementById("adventAdminBody");
    const handlers = {
      click: (e) => this.handleClick(e),
      input: (e) => this.handleInput(e),
      change: (e) => this.handleChange(e),
      submit: (e) => this.handleSubmit(e),
    };
    for (const [type, fn] of Object.entries(handlers)) root.addEventListener(type, fn);
    const onBeforeUnload = (e) => {
      if (!this.hasUnsaved()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    this.eventCleanup.push(() => {
      for (const [type, fn] of Object.entries(handlers)) root.removeEventListener(type, fn);
      window.removeEventListener("beforeunload", onBeforeUnload);
    });
  }

  // ── State ──────────────────────────────────────────────────────────────────

  findOption(key) {
    const { day, track, slot } = parseKey(key);
    const d = this.data.days.find((x) => x.day === day);
    return d?.tracks[track]?.find((o) => o.slot === slot) || null;
  }

  replaceOption(key, option) {
    const { day, track, slot } = parseKey(key);
    const list = this.data.days.find((x) => x.day === day).tracks[track];
    list[list.findIndex((o) => o.slot === slot)] = option;
  }

  isOptionDirty(key) {
    const draft = this.drafts.get(key);
    return !!draft && !sameContent(draft, this.findOption(key));
  }

  isDayCopyDirty(day) {
    const draft = this.dayDrafts.get(day);
    if (!draft) return false;
    const d = this.data.days.find((x) => x.day === day);
    return draft.title.trim() !== (d.title || "") || draft.subtitle.trim() !== (d.subtitle || "");
  }

  isDayDirty(day) {
    return (
      this.isDayCopyDirty(day) ||
      [...this.drafts.keys()].some((k) => k.startsWith(`${day}:`) && this.isOptionDirty(k))
    );
  }

  hasUnsaved() {
    return this.data.days.some((d) => this.isDayDirty(d.day));
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    document.getElementById("adventAdminBody").innerHTML =
      `${this.renderSeason()}${this.renderDayStrip()}${this.renderDay()}`;
    this.refreshChrome();
  }

  // Season panel: wrap-up preview, and the Close action once the run has ended everywhere.
  // Closing awards the ski podium + We Escaped the Yeti, re-checks everyone's achievements
  // and flips /advent to the results screen.
  renderSeason() {
    const s = this.data.season;
    const status = this.status.get("season");
    let state;
    if (s.is_closed) state = "Closed. Players see the wrap-up on /advent.";
    else if (s.has_ended) state = "The run has ended. Close it to award the final achievements.";
    else
      state = `The run is still going (ends ${escapeHtml(monthDay(s.ends_on))}). Close unlocks after that.`;
    return `
      <section class="advent-panel advent-admin__season" aria-labelledby="adventSeasonHeading">
        <h2 id="adventSeasonHeading">Season ${escapeHtml(s.year)}</h2>
        <p>${state}</p>
        <div class="advent-admin__actions">
          <p class="advent-admin__status" role="status" data-status data-error="${!!status?.error}">${escapeHtml(status?.text || "")}</p>
          <a class="advent-link" href="/advent?preview=results" target="_blank" rel="noopener">Preview results</a>
          ${
            s.is_closed
              ? ""
              : `<button type="button" class="advent-button" data-action="close-season" ${s.has_ended && !this.busy ? "" : "disabled"}>Close the season</button>`
          }
        </div>
      </section>`;
  }

  renderDayStrip() {
    const today = localToday();
    const items = this.data.days
      .map((d) => {
        const dirty = this.isDayDirty(d.day);
        const tag = KIND_TAGS[d.kind];
        return `
          <li>
            <button type="button" class="advent-admin__day" data-action="pick-day" data-day="${d.day}"
              aria-current="${d.day === this.dayNumber}" data-today="${d.date === today}" data-dirty="${dirty}">
              <span class="advent-admin__day-num">${d.day}</span>
              ${tag ? `<span class="advent-admin__day-tag">${tag}</span>` : ""}
              ${d.date === today ? `<span class="visually-hidden">, today</span>` : ""}
              ${dirty ? `<span class="visually-hidden">, unsaved changes</span>` : ""}
            </button>
          </li>`;
      })
      .join("");
    return `<nav class="advent-admin__days" aria-label="December days"><ol>${items}</ol></nav>`;
  }

  renderDay() {
    const d = this.day;
    const L = this.data.limits;
    const defaults = this.data.day_copy_defaults[d.kind] || {};
    const copy = this.dayDrafts.get(d.day) || { title: d.title || "", subtitle: d.subtitle || "" };
    return `
      <section class="advent-admin__day-panel" aria-labelledby="adventAdminDayHeading">
        <header class="advent-admin__day-head">
          <h2 id="adventAdminDayHeading" class="advent-admin__day-heading">
            ${escapeHtml(monthDay(d.date))}
            <span class="advent-admin__kind">${escapeHtml(KIND_TAGS[d.kind] || "Regular")}</span>
          </h2>
          <a class="advent-link" href="/advent/day/${d.day}?preview=1&track=${encodeURIComponent(this.track)}" target="_blank" rel="noopener">Preview gate</a>
        </header>
        <form class="advent-admin__form advent-admin__copy" data-form="day">
          <h3>Headline</h3>
          <label>Title
            <input name="title" maxlength="${L.title}" value="${escapeHtml(copy.title)}"
              placeholder="${escapeHtml(defaults.title || `Gate ${d.day}`)}" />
          </label>
          <label>Subtitle
            <input name="subtitle" maxlength="${L.subtitle}" value="${escapeHtml(copy.subtitle)}"
              placeholder="${escapeHtml(defaults.subtitle || "")}" />
          </label>
          <p class="advent-admin__hint">Leave blank to use the default shown in grey.</p>
          <div class="advent-admin__actions">
            <p class="advent-admin__status" role="status" data-status></p>
            <button type="button" class="advent-link" data-action="discard-day" hidden>Discard</button>
            <button type="submit" class="advent-button">Save headline</button>
          </div>
        </form>
        ${
          d.kind === "rest"
            ? `<p class="advent-panel">Rest days have no exercises. Players check in to "warm up by the fire".</p>`
            : this.renderTracks(d)
        }
      </section>`;
  }

  renderTracks(d) {
    const { categories, levels } = this.data.labels;
    const tabs = Object.entries(categories)
      .map(
        ([key, c]) => `
          <button type="button" class="advent-admin__tab" data-action="pick-track" data-track="${key}"
            aria-pressed="${key === this.track}" data-dirty="false">
            ${escapeHtml(c.label)} · ${escapeHtml(c.kind)}
          </button>`
      )
      .join("");
    const levelPicker = [1, 2, 3]
      .map(
        (n) => `
          <label class="advent-stamp">
            <input type="radio" name="preview-level" value="${n}" ${n === this.level ? "checked" : ""} />
            <span>${escapeHtml(levels[n].label)}</span>
          </label>`
      )
      .join("");
    const options = d.tracks[this.track] || [];
    const editors = options.length
      ? options.map((o) => this.renderEditor(d, o)).join("")
      : `<p class="advent-panel">Nothing is scheduled for this track today.</p>`;
    return `
      <div class="advent-admin__tabs" role="group" aria-label="Track">${tabs}</div>
      <fieldset class="advent-levels advent-admin__levels">
        <legend>Preview level</legend>
        ${levelPicker}
      </fieldset>
      <div class="advent-admin__editors" data-count="${options.length}">${editors}</div>`;
  }

  renderEditor(d, o) {
    const key = optionKey(d.day, this.track, o.slot);
    const draft = this.drafts.get(key) || editable(o);
    const L = this.data.limits;
    const { levels } = this.data.labels;
    const id = (field) => `f-${key.replace(/:/g, "-")}-${field}`;
    const amounts = [1, 2, 3]
      .map(
        (n, i) => `
          <label>${escapeHtml(levels[n].label)}
            <input name="amount" required maxlength="${L.amount}" value="${escapeHtml(draft.amounts[i])}" />
          </label>`
      )
      .join("");
    const links = draft.links
      .map(
        (link, i) => `
          <div class="advent-admin__link" data-link-row>
            <label>Label
              <input name="link_label" maxlength="${L.linkLabel}" value="${escapeHtml(link.label)}" />
            </label>
            <label>URL
              <input name="link_url" type="url" inputmode="url" maxlength="${L.url}"
                value="${escapeHtml(link.url)}" placeholder="https://" />
            </label>
            <button type="button" class="advent-link" data-action="remove-link" data-index="${i}">Remove</button>
          </div>`
      )
      .join("");
    return `
      <article class="advent-admin__editor" data-option="${key}">
        <form class="advent-admin__form" data-form="option" data-key="${key}">
          <h3>Option ${o.slot.toUpperCase()}</h3>
          <label>Name
            <input name="name" required maxlength="${L.name}" value="${escapeHtml(draft.name)}" />
          </label>
          <label>Short description
            <textarea name="detail" rows="2" maxlength="${L.detail}">${escapeHtml(draft.detail)}</textarea>
          </label>
          <fieldset class="advent-admin__amounts">
            <legend>Amount per level</legend>
            ${amounts}
          </fieldset>
          <label>How-to
            <textarea name="how_to" rows="3" maxlength="${L.howTo}">${escapeHtml(draft.how_to)}</textarea>
          </label>
          <label for="${id("variations")}">Variations</label>
          <textarea id="${id("variations")}" name="low_impact" rows="3" maxlength="${L.lowImpact}"
            placeholder="Easier: do them against a wall.&#10;Harder: add a 2-second pause at the bottom."
            aria-describedby="${id("variations-hint")}">${escapeHtml(draft.low_impact)}</textarea>
          <p class="advent-admin__hint" id="${id("variations-hint")}">Ways to make it easier or harder. Players tap "Variations" to see it; line breaks are kept.</p>
          <label for="${id("equipment")}">Equipment</label>
          <input id="${id("equipment")}" name="equipment" value="${escapeHtml(draft.equipment_text)}"
            placeholder="Chair, Water bottles" aria-describedby="${id("equipment-hint")}" />
          <p class="advent-admin__hint" id="${id("equipment-hint")}">Comma-separated. Leave blank for none.</p>
          <fieldset class="advent-admin__links">
            <legend>Tutorial links</legend>
            ${links}
            <button type="button" class="advent-link" data-action="add-link"
              ${draft.links.length >= L.links ? "hidden" : ""}>Add link</button>
          </fieldset>
          <div class="advent-admin__actions">
            <p class="advent-admin__status" role="status" data-status></p>
            <button type="button" class="advent-link" data-action="discard" hidden>Discard</button>
            <button type="button" class="advent-link" data-action="reset" hidden>Reset to library</button>
            <button type="submit" class="advent-button">Save</button>
          </div>
        </form>
        <div class="advent-admin__preview">
          <p class="advent-admin__preview-label">Player preview</p>
          <div data-preview="${key}">${this.previewHtml(key, draft)}</div>
        </div>
      </article>`;
  }

  previewHtml(key, draft) {
    return optionCardHtml(
      { ...toBody(draft), key },
      { level: this.level, showVariations: this.openVariations.has(key), preview: true }
    );
  }

  updatePreview(key) {
    const target = document.querySelector(`[data-preview="${CSS.escape(key)}"]`);
    if (target)
      target.innerHTML = this.previewHtml(
        key,
        this.drafts.get(key) || editable(this.findOption(key))
      );
  }

  // Status text, dirty markers and button states, without rebuilding the forms being typed in
  refreshChrome() {
    const strip = document.querySelector(".advent-admin__days");
    if (strip) strip.outerHTML = this.renderDayStrip();

    const seasonStatus = document.querySelector(".advent-admin__season [data-status]");
    if (seasonStatus) {
      const status = this.status.get("season");
      seasonStatus.textContent = status?.text || "";
      seasonStatus.dataset.error = String(!!status?.error);
      const closeBtn = document.querySelector('[data-action="close-season"]');
      if (closeBtn) closeBtn.disabled = this.busy || !this.data.season.has_ended;
    }

    document.querySelectorAll('[data-action="pick-track"]').forEach((btn) => {
      const prefix = `${this.dayNumber}:${btn.dataset.track}:`;
      btn.dataset.dirty = String(
        [...this.drafts.keys()].some((k) => k.startsWith(prefix) && this.isOptionDirty(k))
      );
    });

    const dayForm = document.querySelector('form[data-form="day"]');
    if (dayForm) {
      const dirty = this.isDayCopyDirty(this.dayNumber);
      const status = this.status.get(`day:${this.dayNumber}`);
      this.setChrome(dayForm, {
        text: status?.text || (dirty ? "Unsaved changes" : ""),
        error: !!status?.error,
        canSave: dirty,
        show: { "discard-day": dirty },
      });
    }

    document.querySelectorAll('form[data-form="option"]').forEach((form) => {
      const key = form.dataset.key;
      const option = this.findOption(key);
      const dirty = this.isOptionDirty(key);
      const status = this.status.get(key);
      const idle = option.saved
        ? `Saved ${savedAt(option.updated_at)}`
        : "Library default (not edited yet)";
      this.setChrome(form, {
        text: status?.text || (dirty ? "Unsaved changes" : idle),
        error: !!status?.error,
        canSave: dirty,
        show: { discard: dirty, reset: !dirty && option.saved },
      });
    });
  }

  setChrome(form, { text, error, canSave, show }) {
    const status = form.querySelector("[data-status]");
    status.textContent = text;
    status.dataset.error = String(error);
    form.querySelector('[type="submit"]').disabled = !canSave || this.busy;
    for (const [action, visible] of Object.entries(show)) {
      form.querySelector(`[data-action="${action}"]`).hidden = !visible || this.busy;
    }
  }

  // Full re-render, then put focus back on a matching element
  rerender(focusSelector) {
    this.render();
    if (focusSelector) document.querySelector(focusSelector)?.focus();
  }

  // ── Events ─────────────────────────────────────────────────────────────────

  readForm(form) {
    return {
      name: form.elements.name.value,
      detail: form.elements.detail.value,
      amounts: [...form.querySelectorAll('[name="amount"]')].map((input) => input.value),
      how_to: form.elements.how_to.value,
      low_impact: form.elements.low_impact.value,
      equipment_text: form.elements.equipment.value,
      links: [...form.querySelectorAll("[data-link-row]")].map((row) => ({
        label: row.querySelector('[name="link_label"]').value,
        url: row.querySelector('[name="link_url"]').value,
      })),
    };
  }

  handleInput(e) {
    const form = e.target.closest("form[data-form]");
    if (!form) return;
    if (form.dataset.form === "day") {
      this.dayDrafts.set(this.dayNumber, {
        title: form.elements.title.value,
        subtitle: form.elements.subtitle.value,
      });
      this.status.delete(`day:${this.dayNumber}`);
    } else {
      const key = form.dataset.key;
      this.drafts.set(key, this.readForm(form));
      this.status.delete(key);
      this.updatePreview(key);
    }
    this.refreshChrome();
  }

  handleChange(e) {
    if (e.target.name !== "preview-level") return;
    this.level = Number(e.target.value);
    document
      .querySelectorAll("[data-preview]")
      .forEach((el) => this.updatePreview(el.dataset.preview));
  }

  handleClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const form = btn.closest("form[data-form]");
    const key = form?.dataset.key;
    switch (btn.dataset.action) {
      case "pick-day":
        this.dayNumber = Number(btn.dataset.day);
        history.replaceState(null, "", `#day-${this.dayNumber}`);
        this.rerender(`[data-action="pick-day"][data-day="${this.dayNumber}"]`);
        break;
      case "pick-track":
        this.track = btn.dataset.track;
        this.rerender(`[data-action="pick-track"][data-track="${this.track}"]`);
        break;
      case "add-link": {
        const draft = this.readForm(form);
        draft.links.push({ label: "", url: "" });
        this.drafts.set(key, draft);
        this.rerender(
          `[data-key="${CSS.escape(key)}"] [data-link-row]:last-of-type [name="link_label"]`
        );
        break;
      }
      case "remove-link": {
        const draft = this.readForm(form);
        draft.links.splice(Number(btn.dataset.index), 1);
        this.drafts.set(key, draft);
        this.rerender(`[data-key="${CSS.escape(key)}"] [data-action="add-link"]`);
        break;
      }
      case "discard":
        this.drafts.delete(key);
        this.status.delete(key);
        this.rerender(`[data-key="${CSS.escape(key)}"] [name="name"]`);
        break;
      case "discard-day":
        this.dayDrafts.delete(this.dayNumber);
        this.status.delete(`day:${this.dayNumber}`);
        this.rerender('form[data-form="day"] [name="title"]');
        break;
      case "reset":
        this.resetOption(key);
        break;
      case "close-season":
        this.closeSeason();
        break;
      case "variations": {
        const previewKey = btn.dataset.key;
        if (this.openVariations.has(previewKey)) this.openVariations.delete(previewKey);
        else this.openVariations.add(previewKey);
        this.updatePreview(previewKey);
        break;
      }
    }
  }

  handleSubmit(e) {
    e.preventDefault();
    const form = e.target;
    if (form.dataset.form === "day") this.saveDayCopy(form);
    else if (form.dataset.form === "option") this.saveOption(form);
  }

  // ── Saving ─────────────────────────────────────────────────────────────────

  async run(statusKey, pendingText, task) {
    if (this.busy) return;
    this.busy = true;
    this.status.set(statusKey, { text: pendingText });
    this.refreshChrome();
    try {
      this.status.set(statusKey, { text: await task() });
    } catch (err) {
      this.status.set(statusKey, { text: err.message, error: true });
    } finally {
      this.busy = false;
      this.refreshChrome();
    }
  }

  saveOption(form) {
    const key = form.dataset.key;
    const draft = this.readForm(form);
    const { day, track, slot } = parseKey(key);
    return this.run(key, "Saving...", async () => {
      const { option } = await adventRequest(
        this.year,
        "PUT",
        `/admin/days/${day}/${track}/${slot}`,
        toBody(draft)
      );
      this.replaceOption(key, option);
      this.drafts.delete(key);
      // Show the server's cleaned-up copy (trimmed text, default link labels)
      this.rerender();
      return "Saved. Players see it now.";
    });
  }

  saveDayCopy(form) {
    const day = this.dayNumber;
    const statusKey = `day:${day}`;
    const body = { title: form.elements.title.value, subtitle: form.elements.subtitle.value };
    return this.run(statusKey, "Saving...", async () => {
      const { day: saved } = await adventRequest(this.year, "PUT", `/admin/days/${day}`, body);
      Object.assign(
        this.data.days.find((d) => d.day === day),
        { title: saved.title, subtitle: saved.subtitle }
      );
      this.dayDrafts.delete(day);
      this.rerender();
      return "Saved. Players see it now.";
    });
  }

  resetOption(key) {
    const { day, track, slot } = parseKey(key);
    const trackLabel = this.data.labels.categories[track].label;
    const ok = window.confirm(
      `Reset ${trackLabel} option ${slot.toUpperCase()} on December ${day} to the original library exercise? Your edited copy for it will be deleted.`
    );
    if (!ok) return;
    return this.run(key, "Resetting...", async () => {
      const { option } = await adventRequest(
        this.year,
        "DELETE",
        `/admin/days/${day}/${track}/${slot}`
      );
      this.replaceOption(key, option);
      this.drafts.delete(key);
      this.rerender();
      return "Reset to the library exercise.";
    });
  }
  closeSeason() {
    const ok = window.confirm(
      `Close ${this.data.season.year}? This awards the Yeti, Set, Ski podium and "We Escaped the Yeti" (if the crew made it), re-checks everyone's achievements with a push notification, and shows the results screen on /advent. It can't be undone.`
    );
    if (!ok) return;
    return this.run("season", "Closing...", async () => {
      const result = await adventRequest(this.year, "POST", "/close");
      this.data.season.is_closed = true;
      this.data.season.is_open = false;
      this.rerender();
      const who = result.escaped ? "The crew escaped the Yeti." : "The Yeti caught up this year.";
      return `Closed. ${result.awarded} new achievement${result.awarded === 1 ? "" : "s"} across ${result.players} players. ${who}`;
    });
  }
}

export { AdventAdminPage };
