import { BrispacePage } from "./brispace.js";
import * as notificationService from "../services/notification-service.js";
import { adventRequest } from "../components/advent-shared.js";
import { EventBus } from "../events/event-bus.js";

const ACHIEVEMENT_TOAST_MS = 1800;

const REMINDER_HINT =
  "Optional. Get a notification at 9am Pacific on days you haven't cleared your gate yet.";
const IOS_HINT = "On iPhone, add this site to your Home Screen first, then open it from there.";

class AdventJoinPage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.form = document.getElementById("adventJoinForm");
    this.reminderOn = document.body.dataset.hasPush === "true";
    this.reminderMessage = null;
    this.step = this.form.elements.category.value ? 2 : 1;
    this.form.dataset.flow = "on";
  }

  async onReady() {
    const reminder = document.getElementById("adventReminderButton");
    const onChange = (e) => this.handleChange(e);
    const onClick = (e) => {
      if (e.target.closest('[data-action="edit-step"]')) this.goTo(1);
    };
    const onSubmit = (e) => this.handleSubmit(e);
    const onReminder = () => this.enableReminder(reminder);
    this.form.addEventListener("change", onChange);
    this.form.addEventListener("click", onClick);
    this.form.addEventListener("submit", onSubmit);
    reminder.addEventListener("click", onReminder);
    this.eventCleanup.push(() => {
      this.form.removeEventListener("change", onChange);
      this.form.removeEventListener("click", onClick);
      this.form.removeEventListener("submit", onSubmit);
      reminder.removeEventListener("click", onReminder);
    });
    await super.onReady();
  }

  handleChange(e) {
    if (e.target.name === "category") this.goTo(2);
    else this.render();
  }

  goTo(step) {
    this.step = step;
    this.render();
    const section = this.form.querySelector(`.advent-step[data-step="${step}"]`);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  render() {
    const categoryKey = this.form.elements.category.value;
    this.form.querySelectorAll(".advent-step").forEach((section) => {
      const n = Number(section.dataset.step);
      section.dataset.open = String(n === this.step);
      section.dataset.done = String(n < this.step);
    });

    const summary = this.form.querySelector("[data-step-summary]");
    const category = this.data.labels.categories[categoryKey];
    summary.hidden = !(category && this.step > 1);
    if (category) {
      summary.querySelector("[data-summary-text]").textContent =
        `${category.label} · ${category.kind}`;
    }

    const sample = this.data.samples[categoryKey || Object.keys(this.data.samples)[0]]?.[0];
    this.form.querySelectorAll("[data-level-sample]").forEach((el) => {
      el.textContent = sample
        ? `${sample.name}: ${sample.amounts[el.dataset.levelSample - 1]}${sample.detail ? `, ${sample.detail}` : ""}`
        : "";
    });

    const button = document.getElementById("adventReminderButton");
    const status = document.getElementById("adventReminderStatus");
    button.setAttribute("aria-pressed", String(this.reminderOn));
    button.textContent = this.reminderOn ? "Reminders on" : "Send me reminders";
    button.disabled = this.reminderOn;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    status.textContent =
      this.reminderMessage ||
      (this.reminderOn
        ? "Reminders are on. You'll get a notification at 9am Pacific on days you haven't cleared your gate yet."
        : isIos && !standalone
          ? `${REMINDER_HINT} ${IOS_HINT}`
          : REMINDER_HINT);
  }

  async enableReminder(button) {
    button.disabled = true;
    const result = await notificationService.subscribe();
    if (result.ok) {
      this.reminderOn = true;
      this.reminderMessage =
        "Reminders are on. You'll get a notification at 9am Pacific on days you haven't cleared your gate yet.";
    } else {
      button.disabled = false;
      this.reminderMessage = result.message || "Couldn't turn on reminders in this browser.";
    }
    this.render();
  }

  async handleSubmit(e) {
    e.preventDefault();
    const submit = this.form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      const { achievements = [] } = await adventRequest(this.year, "PUT", "/me", {
        category: this.form.elements.category.value,
        level: Number(this.form.elements.level.value),
      });
      achievements.forEach((a) =>
        EventBus.instance.emit("achievement:awarded", {
          achievementKey: a.key,
          name: a.name,
          points: a.points,
        })
      );
      // Let the achievement toast show before leaving
      if (achievements.length) await new Promise((r) => setTimeout(r, ACHIEVEMENT_TOAST_MS));
      window.location.href = "/advent";
    } catch (err) {
      submit.disabled = false;
      this.showErrorToast(err.message);
    }
  }
}

export { AdventJoinPage };
