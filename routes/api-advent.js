const express = require("express");
const fs = require("fs");
const path = require("path");
const router = express.Router();
const { getSupabase, requireSignedUser } = require("../js/utils/server-utils");
const { createAndDeliverNotification } = require("../js/utils/notification-delivery");
const {
  CATEGORIES,
  LEVELS,
  EQUIPMENT,
  SECTIONS,
  GATES,
  SCENERY,
  CRITTERS,
  METER_STAGES,
  signupAchievementKey,
  formatAmount,
} = require("../js/constants/advent");

const supabase = getSupabase();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DOORS = 24;
const PRESENCE_LIMIT = 40;
const SEASON_COLUMNS = "year, starts_on, ends_on, target_pct, closed_at";
const EXERCISE_COLUMNS =
  "key, name, how_to, low_impact, unit, level_1, level_2, level_3, per_side, detail, equipment";

// Latest calendar date anywhere on Earth (UTC+14): a door can be open somewhere.
function latestPossibleToday() {
  return new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Date in UTC-12, the last timezone to finish a day, so the season never closes early anywhere.
function earliestPossibleToday() {
  return new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// First-paint guess for "today"; the page corrects it with the viewer's local date.
function pacificToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

function parseYear(raw) {
  const year = Number(raw);
  return Number.isInteger(year) && year >= 2000 && year <= 2999 ? year : null;
}

function parseDay(raw) {
  const day = Number(raw);
  return Number.isInteger(day) && day >= 1 && day <= DOORS ? day : null;
}

function isRealDate(value) {
  if (!DATE_REGEX.test(value || "")) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function doorDate(season, day) {
  const [y, m, d] = season.starts_on.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + day - 1)).toISOString().slice(0, 10);
}

function getSignedUserId(req) {
  const id = requireSignedUser(req);
  return id && UUID_REGEX.test(id) ? id : null;
}

async function getSeason(year) {
  const { data, error } = await supabase
    .from("advent_seasons")
    .select(SEASON_COLUMNS)
    .eq("year", year)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getLatestSeason() {
  const { data, error } = await supabase
    .from("advent_seasons")
    .select(SEASON_COLUMNS)
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function describeSeason(season) {
  return {
    year: season.year,
    starts_on: season.starts_on,
    ends_on: season.ends_on,
    has_started: latestPossibleToday() >= season.starts_on,
    is_closed: !!season.closed_at,
    is_open: !season.closed_at && earliestPossibleToday() <= season.ends_on,
  };
}

function labels() {
  const pick = (obj) =>
    Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [k, { label: v.label, blurb: v.blurb }])
    );
  return {
    categories: Object.fromEntries(
      Object.entries(CATEGORIES).map(([k, v]) => [
        k,
        { label: v.label, kind: v.kind, blurb: v.blurb },
      ])
    ),
    levels: pick(LEVELS),
  };
}

function firstName(user) {
  if (!user) return "Someone";
  const name = (user.display_name || "").trim().split(/\s+/)[0];
  return name || user.username || "Someone";
}

function toExercise(row) {
  const amounts = [1, 2, 3].map((level) => formatAmount(row, level));
  return {
    key: row.key,
    name: row.name,
    how_to: row.how_to,
    low_impact: row.low_impact,
    detail: row.detail,
    equipment: (row.equipment || []).map((e) => EQUIPMENT[e] || e),
    amounts,
    same_all_levels: new Set(amounts).size === 1,
  };
}

async function getDays(year) {
  const { data, error } = await supabase
    .from("advent_days")
    .select("day, kind")
    .eq("year", year)
    .order("day");
  if (error) throw error;
  return data || [];
}

async function getDay(year, day) {
  const { data, error } = await supabase
    .from("advent_days")
    .select("day, kind")
    .eq("year", year)
    .eq("day", day)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getParticipant(year, userId) {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("advent_participants")
    .select("category, level")
    .eq("year", year)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getMyCheckins(year, userId) {
  const { data, error } = await supabase
    .from("advent_checkins")
    .select("day, kind, exercise_key, level, low_impact, is_backfill")
    .eq("year", year)
    .eq("user_id", userId)
    .order("day");
  if (error) throw error;
  return data || [];
}

function targetFor(season, participants) {
  return Math.max(1, Math.ceil(Number(season.target_pct) * participants * DOORS));
}

function thresholdsFor(target) {
  return SECTIONS.map((_, i) => Math.ceil(((i + 1) / SECTIONS.length) * target));
}

async function getGroup(season) {
  const year = season.year;
  const [participants, checkins, milestones] = await Promise.all([
    supabase
      .from("advent_participants")
      .select("user_id", { count: "exact", head: true })
      .eq("year", year),
    supabase
      .from("advent_checkins")
      .select("user_id", { count: "exact", head: true })
      .eq("year", year),
    supabase.from("advent_milestones").select("section").eq("year", year),
  ]);
  for (const r of [participants, checkins, milestones]) if (r.error) throw r.error;
  const target = targetFor(season, participants.count || 0);
  const lit = (milestones.data || []).map((m) => m.section);
  return {
    participants: participants.count || 0,
    total: checkins.count || 0,
    target,
    thresholds: thresholdsFor(target),
    sections_lit: lit.length ? Math.max(...lit) : 0,
  };
}

// Positive-only presence: first names of who opened each door that could be "today" somewhere.
async function getPresence(season, onlyDay = null) {
  const days = [];
  if (onlyDay) days.push(onlyDay);
  else {
    for (let day = 1; day <= DOORS; day++) {
      const date = doorDate(season, day);
      if (date >= earliestPossibleToday() && date <= latestPossibleToday()) days.push(day);
    }
  }
  if (!days.length) return {};
  const { data, error } = await supabase
    .from("advent_checkins")
    .select("day, user_id, users(username, display_name)")
    .eq("year", season.year)
    .in("day", days)
    .order("checked_in_at")
    .limit(PRESENCE_LIMIT * days.length);
  if (error) throw error;
  const byDay = {};
  (data || []).forEach((row) => {
    const list = (byDay[row.day] = byDay[row.day] || []);
    if (list.length < PRESENCE_LIMIT) list.push(firstName(row.users));
  });
  return byDay;
}

// Native [width, height] of each slope sprite, read once from the PNG header (IHDR)
const SPRITE_DIR = path.join(__dirname, "..", "images", "advent", "sprites");
const SPRITE_SIZES = Object.fromEntries(
  [
    ...new Set([
      ...SCENERY.map((s) => s[2]),
      ...CRITTERS.map((c) => c.sprite),
      ...METER_STAGES.map((s) => s.sprite),
      "skier",
      "skier-left",
      "skier-side",
      "skier-other",
      "start",
      "finish",
      "yeti",
    ]),
  ].map((name) => {
    try {
      const head = fs.readFileSync(path.join(SPRITE_DIR, `${name}.png`)).subarray(16, 24);
      return [name, [head.readUInt32BE(0), head.readUInt32BE(4)]];
    } catch {
      return [name, [16, 16]];
    }
  })
);

function sceneLayout() {
  return {
    gates: GATES,
    scenery: SCENERY,
    critters: CRITTERS,
    meter: METER_STAGES,
    sections: SECTIONS.map((s) => ({ days: s.days })),
    sprites: SPRITE_SIZES,
  };
}

async function buildScenePayload(season, userId) {
  const year = season.year;
  const [days, group, presence, participant, checkins] = await Promise.all([
    getDays(year),
    getGroup(season),
    getPresence(season),
    getParticipant(year, userId),
    userId ? getMyCheckins(year, userId) : Promise.resolve([]),
  ]);
  return {
    season: describeSeason(season),
    server_today: pacificToday(),
    days: days.map((d) => ({ ...d, date: doorDate(season, d.day) })),
    labels: labels(),
    layout: sceneLayout(),
    group,
    presence,
    signed_in: !!userId,
    me: participant ? { category: participant.category, level: participant.level, checkins } : null,
  };
}

async function getOptions(year, day, category) {
  const { data: slot, error } = await supabase
    .from("advent_schedule")
    .select("option_a, option_b")
    .eq("year", year)
    .eq("day", day)
    .eq("category", category)
    .maybeSingle();
  if (error) throw error;
  if (!slot) return [];
  const keys = [slot.option_a, slot.option_b].filter(Boolean);
  const { data: rows, error: exError } = await supabase
    .from("advent_exercises")
    .select(EXERCISE_COLUMNS)
    .in("key", keys);
  if (exError) throw exError;
  return keys
    .map((k) => rows.find((r) => r.key === k))
    .filter(Boolean)
    .map(toExercise);
}

async function buildDayPayload(season, dayRow, userId) {
  const year = season.year;
  const date = doorDate(season, dayRow.day);
  const unlocked = date <= latestPossibleToday();
  const [participant, checkins, presence, days] = await Promise.all([
    getParticipant(year, userId),
    userId ? getMyCheckins(year, userId) : Promise.resolve([]),
    unlocked ? getPresence(season, dayRow.day) : Promise.resolve({}),
    getDays(year),
  ]);
  const options =
    participant && unlocked && dayRow.kind !== "rest"
      ? await getOptions(year, dayRow.day, participant.category)
      : [];
  const mine = checkins.find((c) => c.day === dayRow.day) || null;
  let done = null;
  if (mine) {
    // The player may have switched category since checking in, so look the exercise up directly
    let exercise = options.find((o) => o.key === mine.exercise_key) || null;
    if (mine.exercise_key && !exercise) {
      const { data, error } = await supabase
        .from("advent_exercises")
        .select(EXERCISE_COLUMNS)
        .eq("key", mine.exercise_key)
        .maybeSingle();
      if (error) throw error;
      exercise = data ? toExercise(data) : null;
    }
    done = {
      kind: mine.kind,
      level: mine.level,
      low_impact: mine.low_impact,
      is_backfill: mine.is_backfill,
      exercise_name: exercise ? exercise.name : null,
      amount: exercise && mine.level ? exercise.amounts[mine.level - 1] : null,
    };
  }
  return {
    season: describeSeason(season),
    server_today: pacificToday(),
    day: { day: dayRow.day, kind: dayRow.kind, date },
    days: days.map((d) => ({ ...d, date: doorDate(season, d.day) })),
    labels: labels(),
    signed_in: !!userId,
    me: participant
      ? {
          category: participant.category,
          level: participant.level,
          opened_days: checkins.map((c) => c.day),
          done,
        }
      : null,
    options,
    presence: presence[dayRow.day] || [],
  };
}

// Onboarding: labels plus a few sample exercises per category so the picks are concrete.
async function buildJoinPayload(season, userId) {
  const keys = Object.values(CATEGORIES).flatMap((c) => c.samples);
  const [participant, exercises] = await Promise.all([
    getParticipant(season.year, userId),
    supabase.from("advent_exercises").select(EXERCISE_COLUMNS).in("key", keys),
  ]);
  if (exercises.error) throw exercises.error;
  const samples = {};
  for (const [category, { samples: sampleKeys }] of Object.entries(CATEGORIES)) {
    samples[category] = sampleKeys
      .map((key) => (exercises.data || []).find((e) => e.key === key))
      .filter(Boolean)
      .map(toExercise);
  }
  return {
    season: describeSeason(season),
    labels: labels(),
    samples,
    me: participant,
  };
}

// Lights sections the group has reached. Rows are never deleted, so lit sections stay lit.
async function lightNewSections(season) {
  const group = await getGroup(season);
  const reached = group.thresholds
    .map((t, i) => ({ section: i + 1, t }))
    .filter(({ section, t }) => group.total >= t && section > group.sections_lit);
  if (!reached.length) return [];
  const { data, error } = await supabase
    .from("advent_milestones")
    .upsert(
      reached.map(({ section }) => ({ year: season.year, section })),
      { onConflict: "year,section", ignoreDuplicates: true }
    )
    .select("section");
  if (error) throw error;
  return (data || []).map((r) => r.section).sort((a, b) => a - b);
}

async function notifySections(year, sections) {
  const { data: people, error } = await supabase
    .from("advent_participants")
    .select("user_id")
    .eq("year", year);
  if (error) throw error;
  const top = Math.max(...sections);
  const body =
    top === SECTIONS.length
      ? "The crew made it to the bottom of the mountain. We escaped the Yeti."
      : `The crew made it to ${SECTIONS[top - 1].name}. The Yeti is falling behind.`;
  for (const { user_id: userId } of people || []) {
    try {
      await createAndDeliverNotification({
        userId,
        type: "advent_milestone",
        title: "Still ahead of the Yeti",
        body,
        url: "/advent",
        data: { year, section: top, action_label: "See the mountain" },
      });
    } catch (err) {
      console.warn("Advent milestone notification failed:", err.message || err);
    }
  }
}

// Shared guard for check-in writes: returns context or sends an error response.
async function loadWritableDoor(req, res) {
  const userId = getSignedUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in to clear gates." });
    return null;
  }
  const year = parseYear(req.params.year);
  const day = parseDay(req.params.day);
  if (!year || !day) {
    res.status(400).json({ error: "That door doesn't exist." });
    return null;
  }
  const season = await getSeason(year);
  if (!season) {
    res.status(404).json({ error: "Advent season not found" });
    return null;
  }
  if (!describeSeason(season).is_open) {
    res.status(409).json({ error: "The run is closed for the year." });
    return null;
  }
  const date = doorDate(season, day);
  if (date > latestPossibleToday()) {
    res.status(400).json({ error: "Too early. This gate isn't open yet." });
    return null;
  }
  const [dayRow, participant] = await Promise.all([
    getDay(year, day),
    getParticipant(year, userId),
  ]);
  if (!dayRow) {
    res.status(404).json({ error: "That door doesn't exist." });
    return null;
  }
  if (!participant) {
    res.status(409).json({ error: "Join the run first." });
    return null;
  }
  return { userId, year, day, date, season, dayRow, participant };
}

// ── GET /api/advent/:year ────────────────────────────────────────────────────
router.get("/advent/:year", async (req, res) => {
  try {
    const year = parseYear(req.params.year);
    if (!year) return res.status(400).json({ error: "Invalid year" });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    return res.json(await buildScenePayload(season, getSignedUserId(req)));
  } catch (err) {
    console.error("GET /api/advent/:year error:", err);
    return res.status(500).json({ error: "Failed to load the run" });
  }
});

// ── GET /api/advent/:year/day/:day ───────────────────────────────────────────
router.get("/advent/:year/day/:day", async (req, res) => {
  try {
    const year = parseYear(req.params.year);
    const day = parseDay(req.params.day);
    if (!year || !day) return res.status(400).json({ error: "That door doesn't exist." });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    const dayRow = await getDay(year, day);
    if (!dayRow) return res.status(404).json({ error: "That door doesn't exist." });
    return res.json(await buildDayPayload(season, dayRow, getSignedUserId(req)));
  } catch (err) {
    console.error("GET /api/advent/:year/day/:day error:", err);
    return res.status(500).json({ error: "Failed to load the door" });
  }
});

// ── PUT /api/advent/:year/me ─────────────────────────────────────────────────
// Returns [] when already earned (re-saves) or if awarding fails; never blocks the sign-up.
async function awardSignupAchievement(year, userId) {
  const key = signupAchievementKey(year);
  try {
    const { data, error } = await supabase.rpc("rpc_award_achievement_by_key", {
      p_user_id: userId,
      p_key: key,
      p_details: { year },
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.awarded) return [];
    const { data: ach, error: achErr } = await supabase
      .from("achievements")
      .select("key, name, points")
      .eq("key", key)
      .single();
    if (achErr) throw achErr;
    return [ach];
  } catch (err) {
    console.warn("Advent sign-up achievement failed:", err.message || err);
    return [];
  }
}

// Joins, or changes category / default level. Past check-ins are unaffected.
router.put("/advent/:year/me", async (req, res) => {
  try {
    const userId = getSignedUserId(req);
    if (!userId) return res.status(401).json({ error: "Sign in to join the run." });
    const year = parseYear(req.params.year);
    if (!year) return res.status(400).json({ error: "Invalid year" });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    if (!describeSeason(season).is_open) {
      return res.status(409).json({ error: "The run is closed for the year." });
    }
    const category = req.body && req.body.category;
    const level = Number(req.body && req.body.level);
    if (!CATEGORIES[category]) return res.status(400).json({ error: "Pick a track." });
    if (!LEVELS[level]) return res.status(400).json({ error: "Pick an effort level." });

    const { data, error } = await supabase
      .from("advent_participants")
      .upsert(
        { year, user_id: userId, category, level, updated_at: new Date().toISOString() },
        { onConflict: "year,user_id" }
      )
      .select("category, level")
      .single();
    if (error) throw error;
    return res.json({ me: data, achievements: await awardSignupAchievement(year, userId) });
  } catch (err) {
    console.error("PUT /api/advent/:year/me error:", err);
    return res.status(500).json({ error: "Failed to save your pick" });
  }
});

// ── PUT /api/advent/:year/checkins/:day ──────────────────────────────────────
// Body: { kind: exercise|own|rest, exerciseKey?, level?, lowImpact?, localDate }
router.put("/advent/:year/checkins/:day", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    const body = req.body || {};

    const localDate = isRealDate(body.localDate) ? body.localDate : null;
    if (localDate && localDate < ctx.date) {
      return res.status(400).json({ error: "Too early. This gate isn't open yet." });
    }

    const isRest = ctx.dayRow.kind === "rest";
    const kind = isRest ? "rest" : body.kind;
    if (!["exercise", "own", "rest"].includes(kind) || (kind === "rest") !== isRest) {
      return res.status(400).json({ error: "That check-in doesn't fit this door." });
    }

    const row = {
      year: ctx.year,
      user_id: ctx.userId,
      day: ctx.day,
      kind,
      exercise_key: null,
      level: null,
      low_impact: false,
      is_backfill: !!localDate && localDate > ctx.date,
    };
    if (kind === "exercise") {
      const options = await getOptions(ctx.year, ctx.day, ctx.participant.category);
      const level = Number(body.level);
      if (!options.some((o) => o.key === body.exerciseKey)) {
        return res.status(400).json({ error: "Pick one of today's options." });
      }
      if (!LEVELS[level]) return res.status(400).json({ error: "Pick a level." });
      row.exercise_key = body.exerciseKey;
      row.level = level;
      row.low_impact = body.lowImpact === true;
    }

    const { error } = await supabase
      .from("advent_checkins")
      .upsert(row, { onConflict: "year,user_id,day", ignoreDuplicates: true });
    if (error) throw error;

    let lit = [];
    try {
      lit = await lightNewSections(ctx.season);
      if (lit.length) {
        notifySections(ctx.year, lit).catch((err) =>
          console.warn("Advent milestone notify failed:", err.message || err)
        );
      }
    } catch (litErr) {
      console.warn("Advent milestone check failed:", litErr.message || litErr);
    }
    return res.json({ ok: true, lit });
  } catch (err) {
    console.error("PUT /api/advent/:year/checkins/:day error:", err);
    return res.status(500).json({ error: "Failed to clear the gate" });
  }
});

// ── DELETE /api/advent/:year/checkins/:day ───────────────────────────────────
router.delete("/advent/:year/checkins/:day", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    const { error } = await supabase
      .from("advent_checkins")
      .delete()
      .eq("year", ctx.year)
      .eq("user_id", ctx.userId)
      .eq("day", ctx.day);
    if (error) throw error;
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/advent/:year/checkins/:day error:", err);
    return res.status(500).json({ error: "Failed to undo" });
  }
});

module.exports = router;
module.exports.getLatestSeason = getLatestSeason;
module.exports.getSignedUserId = getSignedUserId;
module.exports.getDay = getDay;
module.exports.getParticipant = getParticipant;
module.exports.parseDay = parseDay;
module.exports.buildScenePayload = buildScenePayload;
module.exports.buildDayPayload = buildDayPayload;
module.exports.buildJoinPayload = buildJoinPayload;
