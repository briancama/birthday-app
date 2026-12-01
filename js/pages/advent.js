import { BrispacePage } from "./brispace.js";
import { appState } from "../app.js";
import {
  doorState,
  gateLabel,
  monthDay,
  nameList,
  localToday,
  escapeHtml,
  onStaleReturn,
} from "../components/advent-shared.js";

const LAST_DOOR_KEY = "advent-last-door";
// Shared with js/advent-reveal.js: where the tapped gift sat, as "x% y%" of the viewport
const ZOOM_KEY = "advent-zoom-origin";
const CROWD_MAX = 8;
const DAY_PATH = /\/advent\/day\/(\d+)/;
// Skier speed in px per ms, and the shortest/longest trip to a tapped gate
const SKI_SPEED = 0.9;
const SKI_MIN_MS = 350;
const SKI_MAX_MS = 1400;
const INTRO = `December is a busy month where the weather gets bad and staying active can easily fall by the wayside. So here at brispace we're putting a little something on your calendar. Each day from December 1–24, open up a new workout challenge, with just 5–15 minutes of exercise to fit into your day. Choose the kind of workout or fitness goal that suits you, and tackle it at your own pace. Miss a day? You can always catch up. There's no competition here, but once you're in keep up or else you'll fall behind and the Yeti will catch us all.`;
// The Yeti peeks in from a random page edge every so often
const PEEK_EVERY_MS = [7000, 13000];
const PEEK_SHOW_MS = 2600;
// Times a signed-in player caught the peeking Yeti, per season (for a future 24-catch achievement)
const yetiCatchesKey = (year, userId) => `advent-yeti-catches:${year}:${userId}`;

function ordinalSuffix(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10] || "th";
}

class AdventScenePage extends BrispacePage {
  constructor() {
    super({ siteAward: false });
    this.year = document.body.dataset.adventYear;
    this.data = JSON.parse(document.getElementById("adventData").textContent);
    this.scrolled = false;
    this.transitionCleanup = this.setupTransitions();
  }

  async onReady() {
    const slope = document.getElementById("adventSlope");
    const onGateClick = (e) => this.skiToGate(e);
    slope?.addEventListener("click", onGateClick);
    const stopStaleWatch = onStaleReturn(() => this.refresh());
    const stopPeeks = this.startYetiPeeks();
    this.eventCleanup.push(() => {
      slope?.removeEventListener("click", onGateClick);
      stopStaleWatch();
      stopPeeks();
    });
    await super.onReady();
  }

  // The Yeti pokes his head in from the left or right edge at a random height
  startYetiPeeks() {
    const yeti = document.getElementById("adventYetiPeek");
    if (!yeti || matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
    let timer;
    const schedule = () => {
      const [min, max] = PEEK_EVERY_MS;
      timer = setTimeout(peek, min + Math.random() * (max - min));
    };
    const peek = () => {
      // Jump to the new edge while hidden, with no transition, so he never starts on screen
      yeti.classList.add("is-moving");
      yeti.dataset.edge = Math.random() < 0.5 ? "left" : "right";
      yeti.style.setProperty("--peek-top", `${15 + Math.random() * 65}vh`);
      void yeti.offsetWidth;
      yeti.classList.remove("is-moving");
      yeti.classList.add("is-peeking");
      timer = setTimeout(() => {
        yeti.classList.remove("is-peeking");
        // Wait for the slide-out to finish before the next peek can move him
        timer = setTimeout(schedule, 1000);
      }, PEEK_SHOW_MS);
    };
    schedule();
    // Catching him counts once per peek (signed-in players only), then he ducks back out
    const onCatch = () => {
      if (!yeti.classList.contains("is-peeking")) return;
      const userId = appState.getUserId();
      if (userId) {
        try {
          const key = yetiCatchesKey(this.year, userId);
          localStorage.setItem(key, String((Number(localStorage.getItem(key)) || 0) + 1));
        } catch {
          // storage unavailable (private mode); the catch just doesn't count
        }
      }
      clearTimeout(timer);
      yeti.classList.remove("is-peeking");
      timer = setTimeout(schedule, 1000);
    };
    yeti.addEventListener("click", onCatch);
    return () => {
      clearTimeout(timer);
      yeti.removeEventListener("click", onCatch);
    };
  }

  async refresh() {
    try {
      const res = await fetch(`/api/advent/${encodeURIComponent(this.year)}`);
      if (!res.ok) throw new Error("Couldn't refresh the run");
      this.data = await res.json();
    } catch (err) {
      console.warn("Advent refresh failed:", err.message);
    }
    this.render();
  }

  cleanup() {
    this.transitionCleanup();
    super.cleanup();
  }

  // ── View Transitions: the tapped gift grows into the day page and shrinks back ──

  setupTransitions() {
    const mark = (day, transition) => {
      document
        .querySelectorAll(".advent-gate.is-opening")
        .forEach((g) => g.classList.remove("is-opening"));
      const gate = day && document.querySelector(`.advent-gate[data-day="${day}"]`);
      if (!gate || !transition) return;
      gate.classList.add("is-opening");
      transition.finished.finally(() => gate.classList.remove("is-opening"));
    };
    const onSwap = (e) => {
      const match = (e.activation?.entry?.url || "").match(DAY_PATH);
      if (!match) return;
      sessionStorage.setItem(LAST_DOOR_KEY, match[1]);
      // The day page zooms/irises from here (read by js/advent-reveal.js)
      const gift = document.querySelector(`.advent-gate[data-day="${match[1]}"] .advent-gate__gift`);
      if (gift && e.viewTransition) {
        const r = gift.getBoundingClientRect();
        const x = ((r.left + r.width / 2) / window.innerWidth) * 100;
        const y = ((r.top + r.height / 2) / window.innerHeight) * 100;
        sessionStorage.setItem(ZOOM_KEY, `${x.toFixed(1)}% ${y.toFixed(1)}%`);
      }
      mark(match[1], e.viewTransition);
    };
    const onReveal = (e) => {
      const day = sessionStorage.getItem(LAST_DOOR_KEY);
      sessionStorage.removeItem(LAST_DOOR_KEY);
      mark(day, e.viewTransition);
    };
    window.addEventListener("pageswap", onSwap);
    window.addEventListener("pagereveal", onReveal);
    return () => {
      window.removeEventListener("pageswap", onSwap);
      window.removeEventListener("pagereveal", onReveal);
    };
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  get me() {
    return this.data.me;
  }

  get openedDays() {
    return new Set((this.me?.checkins || []).map((c) => c.day));
  }

  // Not signed up yet (and the season is still running)
  get notJoined() {
    return !this.me && !this.data.season.is_closed;
  }

  // intro = signed out (description only), waiting = signed in but not joined, run = the calendar
  get view() {
    if (!this.notJoined) return "run";
    return this.data.signed_in ? "waiting" : "intro";
  }

  get waiting() {
    return this.view === "waiting";
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    const today = localToday();
    const opened = this.openedDays;
    const todayDoor = this.data.days.find((d) => d.date === today) || null;

    this.renderNotice(today, todayDoor, opened);
    if (this.view === "run") this.renderHud(todayDoor);
    this.renderGates(today, opened);
    this.renderTracks(opened);
    this.renderSkier(opened);
    this.renderCrowd(todayDoor);
    this.renderLights();

    if (!this.scrolled) {
      this.scrolled = true;
      this.scrollToToday(todayDoor);
    }
  }

  renderHud(todayDoor) {
    const { group } = this.data;
    const names = (todayDoor && this.data.presence[todayDoor.day]) || [];
    const fmt = (n) => n.toLocaleString("en-US");
    const fill = group.target ? Math.min(100, (group.total / group.target) * 100) : 0;
    const stages = this.data.layout.meter;
    const stage = stages.filter((s) => fill >= s.from).pop() || stages[0];
    const [sw, sh] = this.data.layout.sprites[stage.sprite];
    const stat = (label, value) => `
      <div>
        <dt>${label}</dt>
        <dd><span class="advent-hud__num">${value}</span></dd>
      </div>`;
    document.getElementById("adventHud").innerHTML = `
      <h2 class="advent-hud__title">Stats</h2>
      <dl class="advent-hud__stats">
        ${stat("Gates cleared", fmt(group.total))}
        ${stat("Signed up", fmt(group.participants))}
        ${stat("Checkpoints", group.sections_lit)}
      </dl>
      <p class="advent-hud__about">Every gate anyone clears helps the whole crew escape the Yeti.</p>
      <div
        class="advent-hud__meter"
        role="img"
        aria-label="${escapeHtml(stage.label)}: ${fmt(group.total)} of ${fmt(group.target)} gates"
        style="--fill: ${fill}"
      >
        <div class="advent-hud__stage">
          <span
            class="advent-hud__sprite"
            style="--fw: ${sw / stage.frames}; --fh: ${sh}; --frames: ${stage.frames}; background-image: url('/images/advent/sprites/${stage.sprite}.png')"
          ></span>
        </div>
        <div class="advent-hud__bar"><div class="advent-hud__fill"></div></div>
        <p class="advent-hud__caption">${escapeHtml(stage.label)}</p>
      </div>
      ${
        names.length
          ? `<p class="advent-hud__presence">Checked in today: ${escapeHtml(nameList(names))}</p>`
          : ""
      }
    `;
  }

  renderNotice(today, todayDoor, opened) {
    const { season, labels, signed_in: signedIn } = this.data;
    const me = this.me;
    const beforeStart = today < season.starts_on;
    let html = "";
    const starts = `${monthDay(season.starts_on)}${ordinalSuffix(Number(season.starts_on.slice(8)))}`;

    if (season.is_closed) {
      html = `<p class="advent-notice__title">That's a wrap for ${escapeHtml(season.year)}.</p>`;
    } else if (!signedIn) {
      html = `
        ${beforeStart ? `<p class="advent-notice__title">Starts ${starts}</p>` : ""}
        <p>${INTRO}</p>
        <p>Log in below to sign up.</p>`;
    } else if (!me) {
      html = `
        ${beforeStart ? `<p class="advent-notice__title">Starts ${starts}</p>` : ""}
        <p>${INTRO}</p>
        <p>Tap the START flag to sign up.</p>`;
    } else {
      const category = labels.categories[me.category];
      const level = labels.levels[me.level];
      const pick = `You're signed up for the <strong>${escapeHtml(category.label)}</strong> track
        at a <strong>${escapeHtml(level.label)}</strong> effort level.
        <a href="/advent/join">Change</a>`;
      if (beforeStart) {
        html = `
          <p class="advent-notice__title">Your first gate opens ${starts}</p>
          <p>${pick}</p>`;
      } else if (todayDoor && !opened.has(todayDoor.day) && season.is_open) {
        html = `
          <p>${pick}</p>
          <a class="advent-button" href="/advent/day/${todayDoor.day}">Clear today's gate</a>`;
      } else {
        html = `<p>${pick}</p>`;
      }
    }
    document.getElementById("adventNotice").innerHTML = html;
  }

  renderGates(today, opened) {
    const byDay = new Map(this.data.days.map((d) => [d.day, d]));
    const notJoined = this.notJoined;
    const signedIn = this.data.signed_in;
    document.querySelectorAll(".advent-gate").forEach((gate) => {
      const day = byDay.get(Number(gate.dataset.day));
      if (!day) return;
      const state = doorState(day, today, this.me ? opened : new Set());
      const isStart = day.day === 1 && notJoined;
      gate.dataset.state = state;
      gate.dataset.start = String(isStart);
      gate.dataset.signup = String(isStart && signedIn);
      // Signed out, START just points at the login box
      const startHref = signedIn ? "/advent/join" : "#loginSignupContainer";
      // Future gates show on the slope but can't be opened until their day
      if (state === "locked" && !isStart) {
        gate.removeAttribute("href");
        gate.setAttribute("aria-disabled", "true");
      } else {
        gate.removeAttribute("aria-disabled");
        gate.href = isStart ? startHref : `/advent/day/${day.day}`;
      }
      gate.querySelector("[data-gate-label]").textContent = isStart
        ? signedIn
          ? "Start: sign up"
          : "Start: log in above"
        : gateLabel(day, state);
    });
  }

  renderTracks(opened) {
    const { gates } = this.data.layout;
    const points = [...opened]
      .sort((a, b) => a - b)
      .map((day) => `${gates[day].x},${gates[day].y}`)
      .join(" ");
    document.querySelector("#adventTracks polyline").setAttribute("points", points);
  }

  renderSkier(opened) {
    if (this.skiing) return;
    const skier = document.getElementById("adventSkier");
    if (this.notJoined) {
      // Skis in from the right (CSS animation) and stops above START, then faces downhill
      skier.classList.add("is-waiting");
      if (this.skiedIn || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.placeSkier(this.data.layout.gates[1], "skier", false, "");
      } else {
        this.placeSkier(this.data.layout.gates[1], "skier-left", false, "");
        skier.addEventListener(
          "animationend",
          () => {
            this.skiedIn = true;
            if (!this.skiing) this.placeSkier(this.data.layout.gates[1], "skier", false, "");
          },
          { once: true }
        );
      }
      return;
    }
    skier.classList.remove("is-waiting");
    if (this.me && opened.size) {
      this.placeAtGate(Math.max(...opened));
    } else {
      this.placeSkier(this.data.layout.gates[1], "skier", false, "start");
    }
  }

  // Red (odd) gates: skier to the right, angled right. Blue gates: to the left, angled left.
  placeAtGate(day, pose = "skier-left") {
    const side = day % 2 ? "right" : "left";
    this.placeSkier(this.data.layout.gates[day], pose, side === "right", side);
  }

  placeSkier(gate, pose, faceRight, side) {
    const skier = document.getElementById("adventSkier");
    const img = skier.querySelector("img");
    const [w, h] = this.data.layout.sprites[pose];
    img.src = `/images/advent/sprites/${pose}.png`;
    img.width = w;
    img.height = h;
    skier.dataset.side = side;
    skier.classList.toggle("is-facing-right", faceRight);
    skier.style.setProperty("--x", gate.x);
    skier.style.setProperty("--y", gate.y);
  }

  // Ski down to the tapped gate, then open it. Missed gates and uphill trips are left as-is for now.
  skiToGate(e) {
    const link = e.target.closest("a.advent-gate");
    if (!link || e.defaultPrevented || e.button !== 0) return;
    if (!link.hasAttribute("href") || link.getAttribute("href").startsWith("#")) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    if (this.skiing) return;

    const skier = document.getElementById("adventSkier");
    const slope = document.getElementById("adventSlope");
    const from = {
      x: parseFloat(skier.style.getPropertyValue("--x")),
      y: parseFloat(skier.style.getPropertyValue("--y")),
    };
    const to = this.data.layout.gates[link.dataset.day];
    const dxPx = ((to.x - from.x) / 100) * slope.clientWidth;
    const dyPx = ((to.y - from.y) / 100) * slope.clientHeight;
    const ms = Math.min(SKI_MAX_MS, Math.max(SKI_MIN_MS, Math.hypot(dxPx, dyPx) / SKI_SPEED));

    this.skiing = true;
    skier.classList.remove("is-waiting");
    skier.style.setProperty("--ski-ms", `${ms}ms`);
    this.placeAtGate(Number(link.dataset.day));
    setTimeout(() => {
      this.skiing = false;
      window.location.href = link.href;
    }, ms);
  }

  renderCrowd(todayDoor) {
    const crowd = document.getElementById("adventCrowd");
    const names = (todayDoor && this.data.presence[todayDoor.day]) || [];
    if (!names.length) {
      crowd.hidden = true;
      return;
    }
    const gate = this.data.layout.gates[todayDoor.day];
    crowd.style.setProperty("--x", gate.x);
    crowd.style.setProperty("--y", gate.y);
    const [w, h] = this.data.layout.sprites["skier-other"];
    crowd.innerHTML = names
      .slice(0, CROWD_MAX)
      .map(
        () =>
          `<img class="advent-px advent-crowd__skier" src="/images/advent/sprites/skier-other.png" width="${w}" height="${h}" alt="" />`
      )
      .join("");
    crowd.hidden = false;
  }

  renderLights() {
    const lit = this.data.group.sections_lit;
    const slope = document.getElementById("adventSlope");
    slope.dataset.sectionsLit = lit;
    slope.querySelectorAll("[data-section]").forEach((el) => {
      el.dataset.lit = Number(el.dataset.section) <= lit;
    });
  }

  scrollToToday(todayDoor) {
    const nav = performance.getEntriesByType("navigation")[0];
    if (!todayDoor || location.hash || nav?.type === "back_forward") return;
    const gate = document.querySelector(`.advent-gate[data-day="${todayDoor.day}"]`);
    gate?.scrollIntoView({ block: "center" });
  }
}

export { AdventScenePage };
