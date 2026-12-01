const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const {
  normalizeOptionContent,
  normalizeDayCopy,
  toOption,
  resolveDayCopy,
} = require("../js/utils/advent-content");

const root = path.join(__dirname, "..");

// The card module is an ES module; load it without its escapeHtml import
const cardSource = fs
  .readFileSync(path.join(root, "js/components/advent-option-card.js"), "utf8")
  .replace(/import[\s\S]*?from "\.\/advent-shared\.js";/, "")
  .replace("export { optionCardHtml };", "globalThis.optionCardHtml = optionCardHtml;");
const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
const cardContext = { escapeHtml };
vm.runInNewContext(cardSource, cardContext);
const card = (option, opts) => new JSDOM(cardContext.optionCardHtml(option, opts)).window.document;

const valid = {
  name: "  High knees  ",
  detail: "",
  amounts: ["4 × 20 sec", " 6 × 20 sec ", "8 × 30 sec"],
  how_to: "Drive your knees up.",
  low_impact: "  ",
  equipment: ["Chair", " Chair ", ""],
  links: [
    { label: "", url: "https://www.nhs.uk/live-well/exercise/" },
    { label: "", url: "" },
  ],
};

test("option content is trimmed, blanks become null, and link labels default to the host", () => {
  const { value, error } = normalizeOptionContent(valid);
  assert.equal(error, undefined);
  assert.deepEqual(value, {
    name: "High knees",
    detail: null,
    amounts: ["4 × 20 sec", "6 × 20 sec", "8 × 30 sec"],
    how_to: "Drive your knees up.",
    low_impact: null,
    equipment: ["Chair"],
    links: [{ label: "nhs.uk", url: "https://www.nhs.uk/live-well/exercise/" }],
  });
});

test("option content rejects missing names/amounts and non-http links", () => {
  assert.ok(normalizeOptionContent({ ...valid, name: " " }).error);
  assert.ok(normalizeOptionContent({ ...valid, amounts: ["a", "b"] }).error);
  assert.ok(normalizeOptionContent({ ...valid, amounts: ["a", "", "c"] }).error);
  assert.ok(
    normalizeOptionContent({ ...valid, links: [{ label: "x", url: "javascript:alert(1)" }] }).error
  );
  assert.ok(normalizeOptionContent({ ...valid, links: [{ label: "Label only", url: "" }] }).error);
  assert.ok(normalizeOptionContent({ ...valid, name: "x".repeat(81) }).error);
});

test("day copy: blanks fall back to the kind's default; regular days have no default title", () => {
  assert.deepEqual(normalizeDayCopy({ title: "  ", subtitle: " Leg day " }).value, {
    title: null,
    subtitle: "Leg day",
  });
  assert.deepEqual(resolveDayCopy({ kind: "kickoff", title: null, subtitle: "Go!" }), {
    title: "Kickoff",
    subtitle: "Go!",
  });
  assert.equal(resolveDayCopy({ kind: "regular", title: null, subtitle: null }).title, null);
  assert.equal(resolveDayCopy({ kind: "regular", title: "Leg day" }).title, "Leg day");
});

test("saved content replaces the library exercise but keeps the schedule key", () => {
  const library = {
    key: "squats",
    name: "Bodyweight squats",
    unit: "rounds",
    level_1: 1,
    level_2: 3,
    level_3: 4,
    detail: "12 reps each",
    equipment: ["chair"],
  };
  const fallback = toOption("squats", library, null, "a");
  assert.deepEqual(fallback.amounts, ["1 round", "3 rounds", "4 rounds"]);
  assert.deepEqual(fallback.equipment, ["Chair"]);
  assert.deepEqual(fallback.links, []);

  const edited = toOption(
    "squats",
    library,
    {
      name: "Wall pushups",
      detail: null,
      amounts: ["8", "8", "8"],
      equipment: [],
      links: [{ label: "Guide", url: "https://example.com/" }],
    },
    "a"
  );
  assert.equal(edited.key, "squats");
  assert.equal(edited.name, "Wall pushups");
  assert.equal(edited.same_all_levels, true);
  assert.equal(toOption("missing", null, null), null);
});

test("option card shows the level's amount, escaped copy and new-tab tutorial links", () => {
  const option = {
    key: "k",
    name: "<b>March</b>",
    amounts: ["3 min", "5 min", "8 min"],
    how_to: "Lift knees.",
    equipment: [],
    links: [{ label: "NHS guide", url: "https://www.nhs.uk/" }],
  };
  const doc = card(option, { level: 2 });
  assert.equal(doc.querySelector(".advent-option__name").textContent, "<b>March</b>");
  assert.equal(doc.querySelector(".advent-option__amount").textContent, "5 min");
  const link = doc.querySelector(".advent-howto a");
  assert.equal(link.href, "https://www.nhs.uk/");
  assert.equal(link.target, "_blank");
  assert.equal(doc.querySelector('[data-action="check-in"]').disabled, false);

  const plain = card({ ...option, how_to: null, links: [] }, { level: 1, preview: true });
  assert.equal(plain.querySelector(".advent-howto"), null);
  assert.equal(plain.querySelector('[data-action="check-in"]').disabled, true);
});

test("content migration backfills every scheduled slot without overwriting edits", () => {
  const sql = fs.readFileSync(path.join(root, "sql/2026_11_30_advent_content.sql"), "utf8");
  assert.match(sql, /SELECT year, day, category, 'a' AS slot, option_a AS key/);
  assert.match(sql, /'b', option_b FROM public\.advent_schedule WHERE option_b IS NOT NULL/);
  assert.match(sql, /ON CONFLICT \(year, day, category, slot\) DO NOTHING/);
  assert.doesNotMatch(sql, /DO UPDATE/);
});
