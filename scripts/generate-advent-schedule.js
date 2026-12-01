#!/usr/bin/env node
// Writes sql/<year>_11_28_advent_seed.sql: the season row, door kinds, exercise library and fixed schedule.
// Deterministic (seeded), so re-running gives the same schedule unless the seed or the library changes.
// What players see comes from advent_option_content (edited at /advent/admin); after seeding a new
// year, re-run sql/2026_11_30_advent_content.sql to copy this schedule into editable content.
// Usage: node scripts/generate-advent-schedule.js [--year 2027] [--seed 1234]
const fs = require("fs");
const path = require("path");

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const YEAR = Number(arg("--year")) || 2026;
// Each year gets a fresh schedule by default
const SEED = Number(arg("--seed")) || 1201 + (YEAR - 2026);
const TARGET_PCT = 0.75;
const OUT = path.join(__dirname, "..", "sql", `${YEAR}_11_28_advent_seed.sql`);
const KINDS = { 1: "kickoff", 8: "rest", 16: "rest", 24: "finale" };
const REGULAR_DAYS = Array.from({ length: 24 }, (_, i) => i + 1).filter((d) => !KINDS[d]);

// how_to / low_impact: fill in here and re-run. Nulls never overwrite copy already in the database.
// count = times offered across the 20 regular days (each category: 20 gentle + 20 harder slots).
const LIBRARY = [
  // ── strength ──
  {
    key: "squats",
    category: "strength",
    name: "Bodyweight squats",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "12 reps each",
    area: "lower",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "glute_bridges",
    category: "strength",
    name: "Glute bridges",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "15 reps each",
    area: "lower",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "back_lifts",
    category: "strength",
    name: "Back lifts",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 reps each",
    area: "core",
    intensity: "gentle",
    count: 3,
  },
  {
    key: "calf_raises",
    category: "strength",
    name: "Calf raises",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "20 reps each",
    area: "lower",
    intensity: "gentle",
    count: 3,
  },
  {
    key: "bottle_press",
    category: "strength",
    name: "Bottle press",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "12 reps each",
    area: "upper",
    intensity: "gentle",
    count: 3,
    equipment: ["bottles"],
  },
  {
    key: "step_ups",
    category: "strength",
    name: "Step-ups",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 reps per leg each",
    area: "lower",
    intensity: "gentle",
    count: 3,
    equipment: ["step"],
  },
  {
    key: "pushups",
    category: "strength",
    name: "Pushups",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "8 reps each (knees down is fine)",
    area: "upper",
    intensity: "harder",
    count: 4,
  },
  {
    key: "plank",
    category: "strength",
    name: "Plank",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "30 seconds each",
    area: "core",
    intensity: "harder",
    count: 4,
  },
  {
    key: "reverse_lunges",
    category: "strength",
    name: "Reverse lunges",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "8 reps per leg each",
    area: "lower",
    intensity: "harder",
    count: 3,
  },
  {
    key: "wall_sit",
    category: "strength",
    name: "Wall sit",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "30 seconds each",
    area: "lower",
    intensity: "harder",
    count: 3,
  },
  {
    key: "chair_dips",
    category: "strength",
    name: "Chair dips",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 reps each",
    area: "upper",
    intensity: "harder",
    count: 3,
    equipment: ["chair"],
  },
  {
    key: "side_plank",
    category: "strength",
    name: "Side plank",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "20 seconds per side each",
    area: "core",
    intensity: "harder",
    count: 3,
  },
  // ── cardio ──
  {
    key: "march_in_place",
    category: "cardio",
    name: "March in place",
    unit: "minutes",
    levels: [3, 5, 8],
    area: "steady",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "walk_or_jog",
    category: "cardio",
    name: "Walk or jog",
    unit: "minutes",
    levels: [5, 10, 15],
    area: "steady",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "dance_party",
    category: "cardio",
    name: "Dance party",
    unit: "songs",
    levels: [1, 2, 3],
    area: "full",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "shadow_boxing",
    category: "cardio",
    name: "Shadow boxing",
    unit: "minutes",
    levels: [3, 5, 8],
    area: "upper",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "pretend_jump_rope",
    category: "cardio",
    name: "Pretend jump rope",
    unit: "minutes",
    levels: [3, 5, 8],
    area: "lower",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "jumping_jacks",
    category: "cardio",
    name: "Jumping jacks",
    unit: "rounds",
    levels: [4, 6, 8],
    detail: "30 seconds each",
    area: "full",
    intensity: "harder",
    count: 3,
  },
  {
    key: "high_knees",
    category: "cardio",
    name: "High knees",
    unit: "rounds",
    levels: [4, 6, 8],
    detail: "30 seconds each",
    area: "lower",
    intensity: "harder",
    count: 3,
  },
  {
    key: "mountain_climbers",
    category: "cardio",
    name: "Mountain climbers",
    unit: "rounds",
    levels: [4, 6, 8],
    detail: "30 seconds each",
    area: "core",
    intensity: "harder",
    count: 3,
  },
  {
    key: "skater_hops",
    category: "cardio",
    name: "Skater hops",
    unit: "rounds",
    levels: [4, 6, 8],
    detail: "30 seconds each",
    area: "lower",
    intensity: "harder",
    count: 3,
  },
  {
    key: "stair_climbs",
    category: "cardio",
    name: "Stair climbs",
    unit: "minutes",
    levels: [3, 5, 8],
    area: "lower",
    intensity: "harder",
    count: 3,
    equipment: ["stairs"],
  },
  {
    key: "burpees",
    category: "cardio",
    name: "Burpees",
    unit: "rounds",
    levels: [3, 4, 6],
    detail: "5 burpees each",
    area: "full",
    intensity: "harder",
    count: 2,
  },
  {
    key: "run_intervals",
    category: "cardio",
    name: "Run-in-place intervals",
    unit: "rounds",
    levels: [6, 8, 12],
    detail: "20 seconds on, 10 seconds off",
    area: "lower",
    intensity: "harder",
    count: 3,
  },
  // ── general ──
  {
    key: "mobility_flow",
    category: "general",
    name: "Mobility flow",
    unit: "minutes",
    levels: [5, 8, 12],
    area: "mobility",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "yoga_flow",
    category: "general",
    name: "Yoga flow",
    unit: "minutes",
    levels: [5, 10, 15],
    area: "mobility",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "dead_bugs",
    category: "general",
    name: "Dead bugs",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 reps each",
    area: "core",
    intensity: "gentle",
    count: 4,
  },
  {
    key: "single_leg_balance",
    category: "general",
    name: "Single-leg balance",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "30 seconds per leg each",
    area: "balance",
    intensity: "gentle",
    count: 3,
  },
  {
    key: "desk_reset",
    category: "general",
    name: "Desk reset",
    unit: "minutes",
    levels: [5, 8, 12],
    area: "mobility",
    intensity: "gentle",
    count: 2,
  },
  {
    key: "walk_with_squats",
    category: "general",
    name: "Walk with squats",
    unit: "minutes",
    levels: [5, 10, 15],
    area: "steady",
    intensity: "gentle",
    count: 3,
  },
  {
    key: "full_body_circuit",
    category: "general",
    name: "Full-body circuit",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 squats, 5 pushups, 5 lunges per leg",
    area: "full",
    intensity: "harder",
    count: 4,
  },
  {
    key: "knee_to_elbow",
    category: "general",
    name: "Knee-to-elbow crunches",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "12 reps each",
    area: "core",
    intensity: "harder",
    count: 4,
  },
  {
    key: "core_circuit",
    category: "general",
    name: "Core circuit",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "10 crunches, 30-second plank, 10 dead bugs",
    area: "core",
    intensity: "harder",
    count: 3,
  },
  {
    key: "inchworms",
    category: "general",
    name: "Inchworms",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "5 reps each",
    area: "full",
    intensity: "harder",
    count: 3,
  },
  {
    key: "interval_circuit",
    category: "general",
    name: "Interval circuit",
    unit: "rounds",
    levels: [2, 3, 4],
    detail: "30 seconds each: jumping jacks, squats, high knees, rest",
    area: "cardio",
    intensity: "harder",
    count: 3,
  },
  {
    key: "pick_three_freestyle",
    category: "general",
    name: "Pick-three freestyle",
    unit: "reps",
    levels: [10, 15, 20],
    detail: "Pick any three exercises, this many of each",
    area: "full",
    intensity: "harder",
    count: 3,
  },
  // ── shared (kickoff + finale, same for everyone) ──
  {
    key: "kickoff",
    category: "shared",
    name: "Kickoff walk",
    unit: "minutes",
    levels: [5, 10, 15],
    detail: "Any pace, inside or out",
  },
  {
    key: "finale",
    category: "shared",
    name: "24 of anything",
    unit: "reps",
    levels: [24, 24, 24],
    detail: "Any exercise you like",
  },
  {
    key: "kickoff_pushups",
    category: "strength",
    name: "Kickoff pushups",
    unit: "reps",
    levels: [15, 25, 40],
    detail: "Wall, counter, or floor. Any number of sets; rest as needed.",
    howTo:
      "Place your hands on a wall, a stable counter, or the floor. Keep your body in a straight line, bend your elbows to lower, then press back up.",
  },
  {
    key: "kickoff_dance",
    category: "cardio",
    name: "Kickoff dance",
    unit: "songs",
    levels: [1, 2, 3],
    detail: "Pick your songs and dance at your own pace. No jumping required.",
  },
  {
    key: "kickoff_elf_circuit",
    category: "general",
    name: "Kickoff mini circuit",
    unit: "rounds",
    levels: [1, 2, 3],
    detail: "Each round: 5 chair sit-to-stands, 5 calf raises, and 5 overhead reaches.",
    howTo:
      "Use a stable chair that will not slide. Sit and stand slowly, then hold the chair while raising and lowering your heels. Finally, raise and lower your arms as far as comfortable. Rest as needed.",
    equipment: ["chair"],
  },
];

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Rules: one gentle + one harder per day, different areas, nothing offered on consecutive days,
// exact counts per exercise. Prefers exercises with more uses left, not seen in the last 3 days,
// and pairs that haven't been offered together yet.
function buildSchedule(category, rand) {
  const pool = LIBRARY.filter((e) => e.category === category);
  const gentle = pool.filter((e) => e.intensity === "gentle");
  const harder = pool.filter((e) => e.intensity === "harder");
  const slots = gentle.reduce((n, e) => n + e.count, 0);
  if (slots !== REGULAR_DAYS.length || harder.reduce((n, e) => n + e.count, 0) !== slots) {
    throw new Error(`${category}: gentle and harder counts must each total ${REGULAR_DAYS.length}`);
  }
  let left;
  let picks;
  let steps;
  const MAX_STEPS = 20000;
  const MAX_ATTEMPTS = 500;

  const recentDays = (key, i) => {
    for (let back = 1; back <= Math.min(3, i); back++) {
      const p = picks[i - back];
      if (p.a === key || p.b === key) return back;
    }
    return 99;
  };

  function solve(i) {
    if (i === REGULAR_DAYS.length) return true;
    if (++steps > MAX_STEPS) return false;
    const day = REGULAR_DAYS[i];
    const prev = i > 0 && REGULAR_DAYS[i - 1] === day - 1 ? picks[i - 1] : null;
    const pairs = [];
    for (const g of gentle) {
      for (const h of harder) {
        if (!left[g.key] || !left[h.key] || g.area === h.area) continue;
        if (prev && [prev.a, prev.b].some((k) => k === g.key || k === h.key)) continue;
        const repeatPair = picks.slice(0, i).some((p) => p.a === g.key && p.b === h.key);
        const score =
          left[g.key] +
          left[h.key] +
          Math.min(recentDays(g.key, i), recentDays(h.key, i)) -
          (repeatPair ? 6 : 0) +
          rand();
        pairs.push({ a: g.key, b: h.key, score });
      }
    }
    pairs.sort((x, y) => y.score - x.score);
    for (const pair of pairs) {
      left[pair.a]--;
      left[pair.b]--;
      picks[i] = { day, a: pair.a, b: pair.b };
      if (solve(i + 1)) return true;
      left[pair.a]++;
      left[pair.b]++;
    }
    return false;
  }

  // Dead ends can blow up the backtracking, so cap each attempt and retry with new random tie-breaks
  let solved = false;
  for (let attempt = 0; attempt < MAX_ATTEMPTS && !solved; attempt++) {
    left = Object.fromEntries(pool.map((e) => [e.key, e.count]));
    picks = [];
    steps = 0;
    solved = solve(0);
  }
  if (!solved) throw new Error(`${category}: no schedule fits the rules`);
  // Shuffle which side the gentler option lands on so it isn't always first
  return picks.map((p) => (rand() < 0.5 ? p : { ...p, a: p.b, b: p.a }));
}

const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const arr = (list) => `ARRAY[${(list || []).map(q).join(", ")}]::text[]`;

function exerciseRows() {
  return LIBRARY.map((e, i) =>
    [
      q(e.key),
      q(e.category),
      q(e.name),
      q(e.howTo),
      q(e.lowImpact),
      q(e.unit),
      ...e.levels,
      q(e.perSide),
      q(e.detail),
      arr(e.equipment),
      q(e.area),
      q(e.intensity),
      i + 1,
    ].join(", ")
  );
}

function scheduleRows(rand) {
  const rows = [];
  const kickoffOptions = {
    strength: "kickoff_pushups",
    cardio: "kickoff_dance",
    general: "kickoff_elf_circuit",
  };
  for (const category of ["strength", "cardio", "general"]) {
    rows.push(`(${YEAR}, 1, '${category}', 'kickoff', ${q(kickoffOptions[category])})`);
    for (const p of buildSchedule(category, rand)) {
      rows.push(`(${YEAR}, ${p.day}, '${category}', ${q(p.a)}, ${q(p.b)})`);
    }
    rows.push(`(${YEAR}, 24, '${category}', 'finale', NULL)`);
  }
  return rows;
}

const rand = mulberry32(SEED);
const sql = `-- ============================================================
-- Yeti, Set, Go ${YEAR}: season, door kinds, exercise library + fixed schedule
-- GENERATED by scripts/generate-advent-schedule.js --year ${YEAR} (seed ${SEED}). Edit the script, re-run, re-apply.
-- Requires sql/2026_11_28_advent.sql. Safe to re-apply: rows upsert, the season keeps its target_pct
-- and closed_at, and null how_to / low_impact never overwrite copy already in the database.
-- ============================================================

BEGIN;

INSERT INTO public.advent_seasons (year, starts_on, ends_on, target_pct)
VALUES (${YEAR}, '${YEAR}-12-01', '${YEAR}-12-24', ${TARGET_PCT})
ON CONFLICT (year) DO UPDATE
SET starts_on = EXCLUDED.starts_on, ends_on = EXCLUDED.ends_on;

INSERT INTO public.advent_days (year, day, kind)
VALUES
  ${Array.from({ length: 24 }, (_, i) => `(${YEAR}, ${i + 1}, '${KINDS[i + 1] || "regular"}')`).join(",\n  ")}
ON CONFLICT (year, day) DO UPDATE SET kind = EXCLUDED.kind;

INSERT INTO public.advent_exercises
  (key, category, name, how_to, low_impact, unit, level_1, level_2, level_3,
   per_side, detail, equipment, area, intensity, sort_order)
VALUES
  (${exerciseRows().join("),\n  (")})
ON CONFLICT (key) DO UPDATE SET
  category   = EXCLUDED.category,
  name       = EXCLUDED.name,
  how_to     = COALESCE(EXCLUDED.how_to, advent_exercises.how_to),
  low_impact = COALESCE(EXCLUDED.low_impact, advent_exercises.low_impact),
  unit       = EXCLUDED.unit,
  level_1    = EXCLUDED.level_1,
  level_2    = EXCLUDED.level_2,
  level_3    = EXCLUDED.level_3,
  per_side   = EXCLUDED.per_side,
  detail     = EXCLUDED.detail,
  equipment  = EXCLUDED.equipment,
  area       = EXCLUDED.area,
  intensity  = EXCLUDED.intensity,
  sort_order = EXCLUDED.sort_order;

DELETE FROM public.advent_schedule WHERE year = ${YEAR};

INSERT INTO public.advent_schedule (year, day, category, option_a, option_b)
VALUES
  ${scheduleRows(rand).join(",\n  ")};

COMMIT;
`;

fs.writeFileSync(OUT, sql);
console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
