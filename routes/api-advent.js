const express = require("express");
const fs = require("fs");
const path = require("path");
const router = express.Router();
const { getSupabase, requireSignedUser, isAdminUser } = require("../js/utils/server-utils");
const { createAndDeliverNotification } = require("../js/utils/notification-delivery");
const {
  EVENT_NAME,
  CATEGORIES,
  LEVELS,
  DAY_COPY,
  MEDITATIONS,
  MEDITATION_STEPS,
  MEDITATION_FINISH_SHARE,
  SECTIONS,
  GATES,
  SCENERY,
  CRITTERS,
  LIFTS,
  LIFT_CHAIRS,
  METER_STAGES,
  ACHIEVEMENTS,
  HALL_OF_FAME,
  GATES_BOARD_SIZE,
  EXERCISE_BOARD_SIZE,
  signupAchievementKey,
  achievementKey,
  formatAmount,
} = require("../js/constants/advent");
const {
  CONTENT_LIMITS,
  normalizeOptionContent,
  normalizeDayCopy,
  toOption,
  resolveDayCopy,
} = require("../js/utils/advent-content");

const supabase = getSupabase();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Same shape as advent_exercises.key; also keeps keys safe inside PostgREST filters
const EXERCISE_KEY_REGEX = /^[a-z][a-z0-9_]*$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DOORS = 24;
const PRESENCE_LIMIT = 40;
const SEASON_COLUMNS = "year, starts_on, ends_on, target_pct, closed_at";
const EXERCISE_COLUMNS =
  "key, name, how_to, low_impact, unit, level_1, level_2, level_3, per_side, detail, equipment";
const CONTENT_COLUMNS =
  "day, category, slot, name, detail, amounts, how_to, low_impact, links, equipment, updated_at";
const SLOTS = ["a", "b"];
// Check-off item key for "did something else" (exercise keys can't be 'own', see the SQL)
const OWN_ITEM = "own";
const ITEM_COLUMNS = "item_key, kind, exercise_key, level, category, amount_text, done_at";

// Dev-only: ADVENT_DEV_TODAY=YYYY-MM-DD pins "today" so any door can be opened and checked
// into without waiting for December. Ignored in production. The pages get it via a meta tag.
const DEV_TODAY =
  process.env.NODE_ENV !== "production" && /^\d{4}-\d{2}-\d{2}$/.test(process.env.ADVENT_DEV_TODAY || "")
    ? process.env.ADVENT_DEV_TODAY
    : null;
if (DEV_TODAY) console.log(`[advent] ADVENT_DEV_TODAY: treating ${DEV_TODAY} as today`);

// Latest calendar date anywhere on Earth (UTC+14): a door can be open somewhere.
function latestPossibleToday() {
  if (DEV_TODAY) return DEV_TODAY;
  return new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Date in UTC-12, the last timezone to finish a day, so the season never closes early anywhere.
function earliestPossibleToday() {
  if (DEV_TODAY) return DEV_TODAY;
  return new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// First-paint guess for "today"; the page corrects it with the viewer's local date.
function pacificToday() {
  if (DEV_TODAY) return DEV_TODAY;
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
    // Over on Brian's (Pacific) calendar: the admin can close it. Closing also ends entries for
    // anyone whose local day hasn't finished yet, which is fine for a Christmas-morning wrap-up.
    has_ended: pacificToday() > season.ends_on,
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

// Library exercise as an option (sign-up samples, or a check-in from a track the player left)
function toExercise(row) {
  return toOption(row.key, row, null);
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
    .select("day, kind, title, subtitle")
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
    .select("day, kind, is_backfill")
    .eq("year", year)
    .eq("user_id", userId)
    .order("day");
  if (error) throw error;
  return data || [];
}

// What the player checked off on one gate, oldest first
async function getMyItems(year, userId, day) {
  const { data, error } = await supabase
    .from("advent_checkin_items")
    .select(ITEM_COLUMNS)
    .eq("year", year)
    .eq("user_id", userId)
    .eq("day", day)
    .order("done_at");
  if (error) throw error;
  return data || [];
}

// Rest days with a guided meditation: the day's recording plus the shared how-to steps
function meditationFor(dayRow) {
  const m = dayRow.kind === "rest" ? MEDITATIONS[dayRow.day] : null;
  return m ? { ...m, steps: MEDITATION_STEPS, finish_share: MEDITATION_FINISH_SHARE } : null;
}

// When the player finished this gate's meditation (null if not yet). Only read on meditation
// days, so the rest of the calendar doesn't depend on the column.
async function getMeditationFinished(year, userId, day) {
  const { data, error } = await supabase
    .from("advent_checkins")
    .select("meditation_finished_at")
    .eq("year", year)
    .eq("user_id", userId)
    .eq("day", day)
    .maybeSingle();
  if (error) throw error;
  return (data && data.meditation_finished_at) || null;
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
      ...Object.values(LIFT_CHAIRS).map((c) => c.sprite),
      ...METER_STAGES.map((s) => s.sprite),
      "skier",
      "skier-left",
      "skier-side",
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
  const spotter = ACHIEVEMENTS.find((a) => a.when === "catch");
  return {
    gates: GATES,
    scenery: SCENERY,
    critters: CRITTERS,
    lifts: LIFTS,
    liftChairs: LIFT_CHAIRS,
    meter: METER_STAGES,
    sections: SECTIONS.map((s) => ({ days: s.days })),
    sprites: SPRITE_SIZES,
    // Catches of the peeking Yeti that earn Yeti Spotter (reported to POST …/yeti-catches)
    yetiCatches: spotter ? spotter.catches : null,
  };
}

// `results` (the wrap-up) ships once the season is closed, or for an admin previewing it.
async function buildScenePayload(season, userId, { previewResults = false } = {}) {
  const year = season.year;
  const [days, group, presence, participant, checkins] = await Promise.all([
    getDays(year),
    getGroup(season),
    getPresence(season),
    getParticipant(year, userId),
    userId ? getMyCheckins(year, userId) : Promise.resolve([]),
  ]);
  const payload = {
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
  if (season.closed_at || previewResults) {
    payload.results = await buildResults(season, userId, participant);
  }
  return payload;
}

// The day's options for a track: edited content (advent_option_content) over the library.
// The schedule row and the edited content load together; exercises follow once keys are known.
async function getOptions(year, day, category) {
  const [schedule, content] = await Promise.all([
    supabase
      .from("advent_schedule")
      .select("option_a, option_b")
      .eq("year", year)
      .eq("day", day)
      .eq("category", category)
      .maybeSingle(),
    supabase
      .from("advent_option_content")
      .select(CONTENT_COLUMNS)
      .eq("year", year)
      .eq("day", day)
      .eq("category", category),
  ]);
  if (schedule.error) throw schedule.error;
  if (content.error) throw content.error;
  const row = schedule.data;
  if (!row) return [];
  const slots = SLOTS.map((slot) => [slot, row[`option_${slot}`]]).filter(([, key]) => key);
  const exercises = await supabase
    .from("advent_exercises")
    .select(EXERCISE_COLUMNS)
    .in(
      "key",
      slots.map(([, key]) => key)
    );
  if (exercises.error) throw exercises.error;
  return slots
    .map(([slot, key]) =>
      toOption(
        key,
        (exercises.data || []).find((e) => e.key === key),
        (content.data || []).find((c) => c.slot === slot),
        slot
      )
    )
    .filter(Boolean);
}

// Admin preview (?preview=1&track=…): any day renders as open, on any track, joined or not.
// Read-only: check-ins still go through loadWritableDoor, which ignores preview.
async function readPreview(req, userId) {
  const q = req.query || {};
  if (q.preview !== "1" || !userId || !(await isAdminUser(userId))) return null;
  return { track: CATEGORIES[q.track] ? q.track : null };
}

// Every track's options for a day, in parallel: { strength: [...], cardio: [...], general: [...] }.
// Players can browse (and pick from) any track on the day page.
async function getTrackOptions(year, day) {
  const keys = Object.keys(CATEGORIES);
  const lists = await Promise.all(keys.map((category) => getOptions(year, day, category)));
  return Object.fromEntries(keys.map((category, i) => [category, lists[i]]));
}

// `participant` can be passed in when the caller already looked it up (undefined = fetch it).
// Options for every track load alongside check-ins/presence/days once a track is known.
async function buildDayPayload(season, dayRow, userId, preview = null, participantIn = undefined) {
  const year = season.year;
  const date = doorDate(season, dayRow.day);
  const unlocked = !!preview || date <= latestPossibleToday();
  const participant =
    participantIn === undefined ? await getParticipant(year, userId) : participantIn;
  const track = preview
    ? preview.track || (participant && participant.category) || Object.keys(CATEGORIES)[0]
    : participant && participant.category;
  const [checkins, items, presence, days, tracks, meditationFinishedAt] = await Promise.all([
    userId ? getMyCheckins(year, userId) : Promise.resolve([]),
    userId ? getMyItems(year, userId, dayRow.day) : Promise.resolve([]),
    unlocked ? getPresence(season, dayRow.day) : Promise.resolve({}),
    getDays(year),
    track && unlocked && dayRow.kind !== "rest"
      ? getTrackOptions(year, dayRow.day)
      : Promise.resolve({}),
    userId && meditationFor(dayRow)
      ? getMeditationFinished(year, userId, dayRow.day)
      : Promise.resolve(null),
  ]);
  const options = tracks[track] || [];
  const mine = checkins.find((c) => c.day === dayRow.day) || null;
  // done = the opened gate plus everything checked off on it (from any track)
  const done = mine
    ? {
        kind: mine.kind,
        is_backfill: mine.is_backfill,
        items,
        meditation_finished_at: meditationFinishedAt,
      }
    : null;
  return {
    season: describeSeason(season),
    server_today: pacificToday(),
    day: {
      day: dayRow.day,
      kind: dayRow.kind,
      date,
      ...resolveDayCopy(dayRow),
      meditation: meditationFor(dayRow),
    },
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
    tracks,
    presence: presence[dayRow.day] || [],
    preview: preview ? { track } : null,
  };
}

// Full-screen meditation scene (/advent/day/:day/meditate). null = not available to this
// visitor (not a meditation day, not signed in / joined, or the gate isn't open yet); the page
// sends them back to the gate. Admin previews always get it and never save.
async function buildMeditationPayload(season, dayRow, userId, preview, participant) {
  const meditation = meditationFor(dayRow);
  const date = doorDate(season, dayRow.day);
  if (!meditation) return null;
  if (!preview && (!userId || !participant || date > latestPossibleToday())) return null;
  return {
    season: describeSeason(season),
    day: { day: dayRow.day, date, ...resolveDayCopy(dayRow), meditation },
    finished_at: preview ? null : await getMeditationFinished(season.year, userId, dayRow.day),
    preview: !!preview,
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

// ── Achievements ─────────────────────────────────────────────────────────────
// Catalog rows are advent_<year>_<suffix> (sql/<year>_12_24_advent_achievements.sql); the rules
// live in ACHIEVEMENTS (js/constants/advent.js). Earned achievements are never revoked.
const ACH_COLUMNS = "key, name, description, points, image_url, show_on_profile";

function suffixOf(year, key) {
  const prefix = `advent_${year}_`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

function toAchievement(year, row) {
  return {
    key: row.key,
    suffix: suffixOf(year, row.key),
    name: row.name,
    description: row.description,
    points: row.points,
    image_url: row.image_url,
  };
}

async function getAchievementRows(keys) {
  if (!keys.length) return [];
  const { data, error } = await supabase.from("achievements").select(ACH_COLUMNS).in("key", keys);
  if (error) throw error;
  return data || [];
}

// The season's achievements this player has, oldest first
async function getMyAchievements(year, userId) {
  const { data, error } = await supabase
    .from("user_achievements")
    .select(`awarded_at, achievements!inner(${ACH_COLUMNS})`)
    .eq("user_id", userId)
    .like("achievements.key", `advent_${year}_%`)
    .order("awarded_at");
  if (error) throw error;
  return (data || []).map((r) => toAchievement(year, r.achievements));
}

// Check-in achievements this player's rows earn (see ACHIEVEMENTS: gates, onTime, allTracks, meditations)
function qualifyingSuffixes(checkins, items) {
  const opened = checkins.length;
  const onTime = checkins.filter((c) => !c.is_backfill).length;
  const tracks = new Set(
    items.filter((i) => i.kind === "exercise" && i.category).map((i) => i.category)
  );
  const meditations = checkins.filter((c) => c.meditation_finished_at).length;
  const meditationCount = Object.keys(MEDITATIONS).length;
  return ACHIEVEMENTS.filter((a) => a.when === "checkin")
    .filter(
      (a) =>
        (a.gates && opened >= a.gates) ||
        (a.onTime && onTime >= a.onTime) ||
        (a.allTracks && tracks.size >= Object.keys(CATEGORIES).length) ||
        (a.meditations && meditationCount > 0 && meditations >= meditationCount)
    )
    .map((a) => a.suffix);
}

// Awards the listed [{ suffix, details }] the player doesn't have yet and returns only the new
// ones. One advent_award inbox notification per call; push only when the season is closing
// (mid-season they're on the page when this fires).
async function awardSuffixes(year, userId, awards, { closing = false } = {}) {
  if (!awards.length) return [];
  const owned = new Set((await getMyAchievements(year, userId)).map((a) => a.suffix));
  const fresh = [];
  for (const { suffix, details } of awards.filter((a) => !owned.has(a.suffix))) {
    const key = achievementKey(year, suffix);
    const { data, error } = await supabase.rpc("rpc_award_achievement_by_key", {
      p_user_id: userId,
      p_key: key,
      p_details: { year, ...(details || {}) },
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row && row.awarded) fresh.push(key);
  }
  if (!fresh.length) return [];
  const awarded = (await getAchievementRows(fresh)).map((r) => toAchievement(year, r));
  const points = awarded.reduce((sum, a) => sum + (a.points || 0), 0);
  const body =
    awarded.length === 1
      ? `You earned "${awarded[0].name}" (+${points} pts).`
      : `You earned ${awarded.length} achievements (+${points} pts): ${awarded.map((a) => a.name).join(", ")}.`;
  try {
    await createAndDeliverNotification({
      userId,
      type: "advent_award",
      title: `${EVENT_NAME} ${year}`,
      body,
      url: "/advent",
      data: {
        action_label: closing ? "See the results" : "Back to the slope",
        achievement_keys: fresh,
      },
      skipPush: !closing,
    });
  } catch (err) {
    console.warn("Advent award notification failed:", err.message || err);
  }
  return awarded;
}

// Re-checks the check-in achievements for one player (plus any `extra` close-time awards) and
// returns the new ones. Never throws: a failed award must not fail the check-in that caused it.
async function awardPlayerAchievements(season, userId, { closing = false, extra = [] } = {}) {
  const year = season.year;
  try {
    const [checkins, items] = await Promise.all([
      supabase
        .from("advent_checkins")
        .select("day, is_backfill, meditation_finished_at")
        .eq("year", year)
        .eq("user_id", userId),
      supabase
        .from("advent_checkin_items")
        .select("kind, category")
        .eq("year", year)
        .eq("user_id", userId),
    ]);
    if (checkins.error) throw checkins.error;
    if (items.error) throw items.error;
    const awards = qualifyingSuffixes(checkins.data || [], items.data || []).map((suffix) => ({
      suffix,
    }));
    return await awardSuffixes(year, userId, [...awards, ...extra], { closing });
  } catch (err) {
    console.warn("Advent achievement check failed:", err.message || err);
    return [];
  }
}

// ── Results (season wrap-up) ─────────────────────────────────────────────────
// Positive-only like presence: who earned what, never who didn't, and no per-person gate totals.

function displayName(user) {
  if (!user) return "Someone";
  return (user.display_name || "").trim() || user.username || "Someone";
}

// Names behind every season achievement: { suffix: [name, ...] }
async function getEarners(year) {
  const { data, error } = await supabase
    .from("user_achievements")
    .select("awarded_at, achievements!inner(key), users!inner(username, display_name)")
    .like("achievements.key", `advent_${year}_%`)
    .order("awarded_at");
  if (error) throw error;
  const bySuffix = {};
  (data || []).forEach((r) => {
    const suffix = suffixOf(year, r.achievements.key);
    (bySuffix[suffix] = bySuffix[suffix] || []).push(displayName(r.users));
  });
  return bySuffix;
}

function countBy(list, pick) {
  const counts = new Map();
  list.forEach((item) => {
    const k = pick(item);
    if (k != null) counts.set(k, (counts.get(k) || 0) + 1);
  });
  return counts;
}

function topOf(counts) {
  let best = null;
  counts.forEach((count, key) => {
    if (!best || count > best.count) best = { key, count };
  });
  return best;
}

// Per-player counts → [{ user_id, value, place }] sorted high to low; ties share a place and the
// next place is skipped (1, 1, 3), like the ski boards
function rankCounts(counts) {
  const rows = [...counts.entries()]
    .map(([user_id, value]) => ({ user_id, value }))
    .sort((a, b) => b.value - a.value);
  let place = 0;
  let last = null;
  rows.forEach((row, i) => {
    if (row.value !== last) place = i + 1;
    last = row.value;
    row.place = place;
  });
  return rows;
}

async function nameMap(userIds) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return {};
  const { data, error } = await supabase
    .from("users")
    .select("id, username, display_name")
    .in("id", ids);
  if (error) throw error;
  return Object.fromEntries((data || []).map((u) => [u.id, displayName(u)]));
}

// Season boards: gates cleared per player and exercise check-offs per player
function seasonBoards(checkins, items) {
  return {
    gates: rankCounts(countBy(checkins, (c) => c.user_id)),
    exercises: rankCounts(
      countBy(
        items.filter((i) => i.kind === "exercise"),
        (i) => i.user_id
      )
    ),
  };
}

function boardRows(ranked, names, userId, size) {
  return ranked.slice(0, size).map((r) => ({
    place: r.place,
    name: names[r.user_id] || "Someone",
    value: r.value,
    is_me: !!userId && r.user_id === userId,
  }));
}

async function buildResults(season, userId, participant) {
  const year = season.year;
  const [group, checkins, items, earners, skiBoard, exercises, art, mine, myAch] =
    await Promise.all([
      getGroup(season),
      supabase
        .from("advent_checkins")
        .select("user_id, day, is_backfill, meditation_finished_at")
        .eq("year", year),
      supabase
        .from("advent_checkin_items")
        .select("user_id, kind, exercise_key, category, level")
        .eq("year", year),
      getEarners(year),
      buildSkiBoard(year, "score", userId),
      supabase.from("advent_exercises").select("key, name"),
      getAchievementRows(ACHIEVEMENTS.map((a) => achievementKey(year, a.suffix))),
      userId ? getSkiBests(year, userId) : Promise.resolve(null),
      userId ? getMyAchievements(year, userId) : Promise.resolve([]),
    ]);
  for (const r of [checkins, items, exercises]) if (r.error) throw r.error;
  const allCheckins = checkins.data || [];
  const allItems = items.data || [];
  const exerciseItems = allItems.filter((i) => i.kind === "exercise");
  const exerciseName = new Map((exercises.data || []).map((e) => [e.key, e.name]));

  const busiest = topOf(countBy(allCheckins, (c) => c.day));
  const favorites = [...countBy(exerciseItems, (i) => i.exercise_key).entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key, count]) => ({ key, name: exerciseName.get(key) || key, count }));
  const trackCounts = countBy(exerciseItems, (i) => i.category);
  const favoriteTrack = topOf(trackCounts);
  const boards = seasonBoards(allCheckins, allItems);
  const names = await nameMap([
    ...boards.gates.slice(0, GATES_BOARD_SIZE).map((r) => r.user_id),
    ...boards.exercises.slice(0, EXERCISE_BOARD_SIZE).map((r) => r.user_id),
  ]);

  let me = null;
  if (userId && participant) {
    const myCheckins = allCheckins.filter((c) => c.user_id === userId);
    const myItems = allItems.filter((i) => i.user_id === userId);
    const myExercises = myItems.filter((i) => i.kind === "exercise");
    const myTrack = topOf(countBy(myExercises, (i) => i.category));
    const myGates = boards.gates.find((r) => r.user_id === userId);
    me = {
      gates: myCheckins.length,
      gates_place: myGates ? myGates.place : null,
      on_time: myCheckins.filter((c) => !c.is_backfill).length,
      exercises: myExercises.length,
      own: myItems.length - myExercises.length,
      extra_merry: myExercises.filter((i) => i.level === 3).length,
      meditations: myCheckins.filter((c) => c.meditation_finished_at).length,
      favorite_track: myTrack ? myTrack.key : null,
      achievements: myAch,
      ski: mine
        ? { score: mine.best_score, rank: await skiRank(year, "score", mine.best_score) }
        : null,
    };
  }

  return {
    preview: !season.closed_at,
    escaped: group.total >= group.target,
    crew: {
      participants: group.participants,
      active: new Set(allCheckins.map((c) => c.user_id)).size,
      gates_cleared: group.total,
      target: group.target,
      sections_lit: group.sections_lit,
      exercises_done: exerciseItems.length,
      own_done: allItems.length - exerciseItems.length,
      meditations: allCheckins.filter((c) => c.meditation_finished_at).length,
      on_time_pct: allCheckins.length
        ? Math.round((allCheckins.filter((c) => !c.is_backfill).length / allCheckins.length) * 100)
        : 0,
      busiest_day: busiest ? { day: busiest.key, count: busiest.count } : null,
      favorite_exercises: favorites,
      favorite_track: favoriteTrack ? favoriteTrack.key : null,
      meditation_count: Object.keys(MEDITATIONS).length,
    },
    hall: HALL_OF_FAME.map((suffix) => ({ suffix, names: earners[suffix] || [] })),
    gates_board: boardRows(boards.gates, names, userId, GATES_BOARD_SIZE),
    exercise_board: boardRows(boards.exercises, names, userId, EXERCISE_BOARD_SIZE),
    ski_podium: skiBoard.filter((r) => r.place <= 3),
    art: Object.fromEntries(
      art.map((r) => [
        suffixOf(year, r.key),
        { name: r.name, description: r.description, points: r.points, image_url: r.image_url },
      ])
    ),
    me,
  };
}

// Admins can preview the wrap-up before closing with ?preview=results
async function readResultsPreview(req, userId) {
  return (req.query || {}).preview === "results" && !!userId && (await isAdminUser(userId));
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
  // Season, day and participant load together (one round trip); errors are checked in order
  const [season, dayRow, participant] = await Promise.all([
    getSeason(year),
    getDay(year, day),
    getParticipant(year, userId),
  ]);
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
    const userId = getSignedUserId(req);
    return res.json(
      await buildScenePayload(season, userId, {
        previewResults: await readResultsPreview(req, userId),
      })
    );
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
    const userId = getSignedUserId(req);
    return res.json(await buildDayPayload(season, dayRow, userId, await readPreview(req, userId)));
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
// Player's local date from the body (for is_backfill); null if missing or bogus.
// Returns false (after sending 400) when the door isn't open yet in their timezone.
function readLocalDate(body, ctx, res) {
  const localDate = isRealDate(body.localDate) ? body.localDate : null;
  if (localDate && localDate < ctx.date) {
    res.status(400).json({ error: "Too early. This gate isn't open yet." });
    return false;
  }
  return localDate;
}

// Lights any sections the crew just reached and notifies everyone. Never fails the check-in.
async function lightAndNotify(season) {
  try {
    const lit = await lightNewSections(season);
    if (lit.length) {
      notifySections(season.year, lit).catch((err) =>
        console.warn("Advent milestone notify failed:", err.message || err)
      );
    }
    return lit;
  } catch (err) {
    console.warn("Advent milestone check failed:", err.message || err);
    return [];
  }
}

// Opens the gate (kind open|rest) if it isn't already. Only a new row clears the gate and can
// light sections; an existing check-in is left alone.
async function ensureCheckin(ctx, kind, localDate) {
  const { data, error } = await supabase
    .from("advent_checkins")
    .upsert(
      {
        year: ctx.year,
        user_id: ctx.userId,
        day: ctx.day,
        kind,
        is_backfill: !!localDate && localDate > ctx.date,
      },
      { onConflict: "year,user_id,day", ignoreDuplicates: true }
    )
    .select("day");
  if (error) throw error;
  if (!data || !data.length) return [];
  return lightAndNotify(ctx.season);
}

// Builds an item row for an exercise key (any track's option today) or OWN_ITEM, or { error }.
// Snapshots the track and the amount the card showed; library numbers only when they still match.
// One round trip: the day's schedule rows offering the key, the day's edited copy and the
// library exercise load together.
async function buildItem(ctx, itemKey, rawLevel) {
  if (itemKey === OWN_ITEM) return { row: { kind: "own" } };
  if (!EXERCISE_KEY_REGEX.test(itemKey || "")) return { error: "Pick one of today's options." };
  const level = Number(rawLevel);
  const [schedule, content, exercise] = await Promise.all([
    supabase
      .from("advent_schedule")
      .select("category, option_a, option_b")
      .eq("year", ctx.year)
      .eq("day", ctx.day)
      .or(`option_a.eq.${itemKey},option_b.eq.${itemKey}`),
    supabase
      .from("advent_option_content")
      .select(CONTENT_COLUMNS)
      .eq("year", ctx.year)
      .eq("day", ctx.day),
    supabase.from("advent_exercises").select(EXERCISE_COLUMNS).eq("key", itemKey).maybeSingle(),
  ]);
  for (const r of [schedule, content, exercise]) if (r.error) throw r.error;
  // Same track order as the day page when an exercise is on more than one track
  const row = Object.keys(CATEGORIES)
    .map((c) => (schedule.data || []).find((s) => s.category === c))
    .find(Boolean);
  if (!row) return { error: "Pick one of today's options." };
  if (!LEVELS[level]) return { error: "Pick a level." };
  const slot = SLOTS.find((s) => row[`option_${s}`] === itemKey);
  const option = toOption(
    itemKey,
    exercise.data,
    (content.data || []).find((c) => c.category === row.category && c.slot === slot),
    slot
  );
  const amountText = (option?.amounts || [])[level - 1] || null;
  const lib = exercise.data;
  const exact = !!lib && amountText === formatAmount(lib, level);
  return {
    row: {
      kind: "exercise",
      exercise_key: itemKey,
      level,
      category: row.category,
      amount_text: amountText,
      unit: exact ? lib.unit : null,
      amount: exact ? lib[`level_${level}`] : null,
      per_side: exact ? lib.per_side : null,
    },
  };
}

// Checks off one item (opening the gate first if needed). Re-marking updates the level and
// snapshot but keeps done_at. Shared by the item route and old-style exercise/own check-ins.
async function markItem(ctx, itemKey, level, localDate, res) {
  if (ctx.dayRow.kind === "rest") {
    return res.status(400).json({ error: "Rest days have nothing to check off." });
  }
  // Validation and "is the gate already open?" share one round trip; opening is skipped if so
  const [built, existing] = await Promise.all([
    buildItem(ctx, itemKey, level),
    supabase
      .from("advent_checkins")
      .select("day")
      .eq("year", ctx.year)
      .eq("user_id", ctx.userId)
      .eq("day", ctx.day)
      .maybeSingle(),
  ]);
  if (existing.error) throw existing.error;
  if (built.error) return res.status(400).json({ error: built.error });
  const lit = existing.data ? [] : await ensureCheckin(ctx, "open", localDate);
  const { data, error } = await supabase
    .from("advent_checkin_items")
    .upsert(
      { year: ctx.year, user_id: ctx.userId, day: ctx.day, ...built.row },
      { onConflict: "year,user_id,day,item_key" }
    )
    .select(ITEM_COLUMNS)
    .single();
  if (error) throw error;
  const achievements = await awardPlayerAchievements(ctx.season, ctx.userId);
  return res.json({ ok: true, lit, item: data, achievements });
}

// Body: { kind: open|rest, localDate }
// Opening the gift sends `open` (rest days always save as `rest`); that clears the gate.
// `open`/`rest` never overwrite an existing row. Old pages may still send exercise/own
// (with exerciseKey/level): those become check-off items.
router.put("/advent/:year/checkins/:day", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    const body = req.body || {};
    const localDate = readLocalDate(body, ctx, res);
    if (localDate === false) return;

    if (body.kind === "exercise" || body.kind === "own") {
      const itemKey = body.kind === "own" ? OWN_ITEM : body.exerciseKey;
      return await markItem(ctx, itemKey, body.level, localDate, res);
    }
    const isRest = ctx.dayRow.kind === "rest";
    const kind = isRest ? "rest" : body.kind;
    if (!["open", "rest"].includes(kind) || (kind === "rest") !== isRest) {
      return res.status(400).json({ error: "That check-in doesn't fit this door." });
    }
    const lit = await ensureCheckin(ctx, kind, localDate);
    const achievements = await awardPlayerAchievements(ctx.season, ctx.userId);
    return res.json({ ok: true, lit, achievements });
  } catch (err) {
    console.error("PUT /api/advent/:year/checkins/:day error:", err);
    return res.status(500).json({ error: "Failed to clear the gate" });
  }
});

// ── PUT /api/advent/:year/checkins/:day/meditation ───────────────────────────
// Rest days: the player reached most of the gate's guided meditation. Opens the gate first if
// needed; the first finish time sticks. Body: { localDate }
router.put("/advent/:year/checkins/:day/meditation", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    if (!meditationFor(ctx.dayRow)) {
      return res.status(400).json({ error: "This gate doesn't have a meditation." });
    }
    const localDate = readLocalDate(req.body || {}, ctx, res);
    if (localDate === false) return;
    const lit = await ensureCheckin(ctx, "rest", localDate);
    const { data, error } = await supabase
      .from("advent_checkins")
      .update({ meditation_finished_at: new Date().toISOString() })
      .eq("year", ctx.year)
      .eq("user_id", ctx.userId)
      .eq("day", ctx.day)
      .is("meditation_finished_at", null)
      .select("meditation_finished_at");
    if (error) throw error;
    const finishedAt =
      (data && data[0] && data[0].meditation_finished_at) ||
      (await getMeditationFinished(ctx.year, ctx.userId, ctx.day));
    const achievements = await awardPlayerAchievements(ctx.season, ctx.userId);
    return res.json({ ok: true, lit, meditation_finished_at: finishedAt, achievements });
  } catch (err) {
    console.error("PUT /api/advent/:year/checkins/:day/meditation error:", err);
    return res.status(500).json({ error: "Failed to save your meditation" });
  }
});

// ── PUT /api/advent/:year/checkins/:day/items/:item ──────────────────────────
// Checks off an exercise (key of any track's option today) or "own". Body: { level, localDate }
router.put("/advent/:year/checkins/:day/items/:item", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    const body = req.body || {};
    const localDate = readLocalDate(body, ctx, res);
    if (localDate === false) return;
    return await markItem(ctx, req.params.item, body.level, localDate, res);
  } catch (err) {
    console.error("PUT /api/advent/:year/checkins/:day/items/:item error:", err);
    return res.status(500).json({ error: "Failed to check that off" });
  }
});

// ── DELETE /api/advent/:year/checkins/:day/items/:item ───────────────────────
// Unchecks one item. The gate stays opened.
router.delete("/advent/:year/checkins/:day/items/:item", async (req, res) => {
  try {
    const ctx = await loadWritableDoor(req, res);
    if (!ctx) return;
    const { error } = await supabase
      .from("advent_checkin_items")
      .delete()
      .eq("year", ctx.year)
      .eq("user_id", ctx.userId)
      .eq("day", ctx.day)
      .eq("item_key", req.params.item);
    if (error) throw error;
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/advent/:year/checkins/:day/items/:item error:", err);
    return res.status(500).json({ error: "Failed to uncheck that" });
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

// ── POST /api/advent/:year/yeti-catches ──────────────────────────────────────
// The slope page counts catches of the peeking Yeti in localStorage and reports the total once
// it reaches the Yeti Spotter tier. Body: { count }. Any signed-in player can earn it.
router.post("/advent/:year/yeti-catches", async (req, res) => {
  try {
    const userId = getSignedUserId(req);
    if (!userId) return res.status(401).json({ error: "Sign in first." });
    const year = parseYear(req.params.year);
    if (!year) return res.status(400).json({ error: "Invalid year" });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    const spotter = ACHIEVEMENTS.find((a) => a.when === "catch");
    const count = Number(req.body && req.body.count);
    if (!spotter || !Number.isInteger(count) || count < spotter.catches) {
      return res.json({ achievements: [] });
    }
    const achievements = await awardSuffixes(year, userId, [
      { suffix: spotter.suffix, details: { catches: count } },
    ]);
    return res.json({ achievements });
  } catch (err) {
    console.error("POST /api/advent/:year/yeti-catches error:", err);
    return res.status(500).json({ error: "Failed to count that catch" });
  }
});

// ── POST /api/advent/:year/close ─────────────────────────────────────────────
// Admin only, once the season has ended everywhere. Awards the close-time achievements (ski
// podium, We Escaped the Yeti), re-checks every player's check-in achievements (with push),
// then sets closed_at so /advent shows the wrap-up. Idempotent: the award RPC only inserts
// once and only new awards notify. Refuses to run if any catalog row is missing.
router.post("/advent/:year/close", async (req, res) => {
  try {
    const adminId = await requireAdmin(req, res);
    if (!adminId) return;
    const year = parseYear(req.params.year);
    if (!year) return res.status(400).json({ error: "Invalid year" });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    if (!describeSeason(season).has_ended) {
      return res.status(409).json({ error: `${EVENT_NAME} isn't over yet.` });
    }

    const keys = ACHIEVEMENTS.map((a) => achievementKey(year, a.suffix));
    const have = new Set((await getAchievementRows(keys)).map((r) => r.key));
    const missing = keys.filter((k) => !have.has(k));
    if (missing.length) {
      return res.status(500).json({ error: `Missing achievement rows: ${missing.join(", ")}` });
    }

    const [participants, group, skiRows, activeRows] = await Promise.all([
      supabase.from("advent_participants").select("user_id").eq("year", year),
      getGroup(season),
      supabase
        .from("advent_ski_bests")
        .select("user_id, best_score")
        .eq("year", year)
        .order("best_score", { ascending: false })
        .order("score_at", { ascending: true })
        .limit(SKI_BOARD_SIZE),
      supabase.from("advent_checkins").select("user_id").eq("year", year),
    ]);
    for (const r of [participants, skiRows, activeRows]) if (r.error) throw r.error;

    // Close-time awards per player: ski podium (dense rank, ties share) + escaped (crew hit
    // the target: everyone who cleared at least one gate)
    const extra = new Map();
    const add = (userId, award) => {
      if (!extra.has(userId)) extra.set(userId, []);
      extra.get(userId).push(award);
    };
    const skiMedals = ACHIEVEMENTS.filter((a) => a.skiPlace).sort(
      (a, b) => a.skiPlace - b.skiPlace
    );
    let place = 0;
    let last = null;
    (skiRows.data || []).forEach((row, i) => {
      if (row.best_score !== last) place = i + 1;
      last = row.best_score;
      const medal = skiMedals.find((m) => m.skiPlace === place);
      if (medal) add(row.user_id, { suffix: medal.suffix, details: { place, score: row.best_score } });
    });
    const escaped = group.total >= group.target;
    const escapedAward = ACHIEVEMENTS.find((a) => a.suffix === "escaped");
    if (escaped && escapedAward) {
      new Set((activeRows.data || []).map((r) => r.user_id)).forEach((userId) =>
        add(userId, { suffix: "escaped", details: { gates: group.total, target: group.target } })
      );
    }
    // Most Gates podium: ranked on gates cleared, ties share a place (same rule as ski)
    const gateMedals = ACHIEVEMENTS.filter((a) => a.gatesPlace);
    rankCounts(countBy(activeRows.data || [], (r) => r.user_id)).forEach((row) => {
      const medal = gateMedals.find((m) => m.gatesPlace === row.place);
      if (medal) add(row.user_id, { suffix: medal.suffix, details: { place: row.place, gates: row.value } });
    });

    // Everyone who joined gets the sweep; ski medalists who never joined still get their medal
    const players = new Set([
      ...(participants.data || []).map((p) => p.user_id),
      ...extra.keys(),
    ]);
    let awarded = 0;
    for (const userId of players) {
      const fresh = await awardPlayerAchievements(season, userId, {
        closing: true,
        extra: extra.get(userId) || [],
      });
      awarded += fresh.length;
    }

    if (!season.closed_at) {
      const { error } = await supabase
        .from("advent_seasons")
        .update({ closed_at: new Date().toISOString(), closed_by: adminId })
        .eq("year", year);
      if (error) throw error;
    }
    return res.json({ closed: true, players: players.size, awarded, escaped });
  } catch (err) {
    console.error("POST /api/advent/:year/close error:", err);
    return res.status(500).json({ error: `Failed to close ${EVENT_NAME}` });
  }
});

// ── Content admin (/advent/admin) ────────────────────────────────────────────
// Brian edits what players see per day: day headline copy plus each track's options.
// Saved rows live in advent_option_content; resetting deletes the row (back to the library).

async function requireAdmin(req, res) {
  const userId = getSignedUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in first." });
    return null;
  }
  if (!(await isAdminUser(userId))) {
    res.status(403).json({ error: "Admins only" });
    return null;
  }
  return userId;
}

function adminOption(key, exercise, content, slot) {
  const option = toOption(key, exercise, content, slot);
  return option && { ...option, saved: !!content, updated_at: content ? content.updated_at : null };
}

async function buildAdminPayload(season) {
  const year = season.year;
  const [days, schedule, exercises, content] = await Promise.all([
    supabase.from("advent_days").select("day, kind, title, subtitle").eq("year", year).order("day"),
    supabase.from("advent_schedule").select("day, category, option_a, option_b").eq("year", year),
    supabase.from("advent_exercises").select(EXERCISE_COLUMNS),
    supabase.from("advent_option_content").select(CONTENT_COLUMNS).eq("year", year),
  ]);
  for (const result of [days, schedule, exercises, content]) {
    if (result.error) throw result.error;
  }
  const library = new Map((exercises.data || []).map((e) => [e.key, e]));
  const trackOptions = (day, category) => {
    const row = (schedule.data || []).find((s) => s.day === day && s.category === category);
    if (!row) return [];
    return SLOTS.filter((slot) => row[`option_${slot}`])
      .map((slot) => {
        const key = row[`option_${slot}`];
        const saved = (content.data || []).find(
          (c) => c.day === day && c.category === category && c.slot === slot
        );
        return adminOption(key, library.get(key), saved, slot);
      })
      .filter(Boolean);
  };
  return {
    season: describeSeason(season),
    server_today: pacificToday(),
    labels: labels(),
    day_copy_defaults: DAY_COPY,
    limits: CONTENT_LIMITS,
    days: (days.data || []).map((d) => ({
      day: d.day,
      kind: d.kind,
      date: doorDate(season, d.day),
      title: d.title,
      subtitle: d.subtitle,
      tracks: Object.fromEntries(
        Object.keys(CATEGORIES).map((category) => [category, trackOptions(d.day, category)])
      ),
    })),
  };
}

// Resolves :year/:day/:category/:slot to the scheduled exercise key, or sends an error.
async function loadAdminSlot(req, res) {
  const year = parseYear(req.params.year);
  const day = parseDay(req.params.day);
  const { category, slot } = req.params;
  if (!year || !day || !CATEGORIES[category] || !SLOTS.includes(slot)) {
    res.status(400).json({ error: "That option doesn't exist." });
    return null;
  }
  const { data: row, error } = await supabase
    .from("advent_schedule")
    .select("option_a, option_b")
    .eq("year", year)
    .eq("day", day)
    .eq("category", category)
    .maybeSingle();
  if (error) throw error;
  const key = row && row[`option_${slot}`];
  if (!key) {
    res.status(404).json({ error: "That option doesn't exist." });
    return null;
  }
  return { year, day, category, slot, key };
}

// ── GET /api/advent/:year/admin ──────────────────────────────────────────────
router.get("/advent/:year/admin", async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const year = parseYear(req.params.year);
    if (!year) return res.status(400).json({ error: "Invalid year" });
    const season = await getSeason(year);
    if (!season) return res.status(404).json({ error: "Advent season not found" });
    return res.json(await buildAdminPayload(season));
  } catch (err) {
    console.error("GET /api/advent/:year/admin error:", err);
    return res.status(500).json({ error: "Failed to load the content" });
  }
});

// ── PUT /api/advent/:year/admin/days/:day ────────────────────────────────────
// Body: { title, subtitle } (blank = default for the day's kind)
router.put("/advent/:year/admin/days/:day", async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const year = parseYear(req.params.year);
    const day = parseDay(req.params.day);
    if (!year || !day) return res.status(400).json({ error: "That day doesn't exist." });
    const copy = normalizeDayCopy(req.body);
    if (copy.error) return res.status(400).json({ error: copy.error });
    const { data, error } = await supabase
      .from("advent_days")
      .update(copy.value)
      .eq("year", year)
      .eq("day", day)
      .select("day, kind, title, subtitle")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: "That day doesn't exist." });
    return res.json({ day: data });
  } catch (err) {
    console.error("PUT /api/advent/:year/admin/days/:day error:", err);
    return res.status(500).json({ error: "Failed to save the day" });
  }
});

// ── PUT /api/advent/:year/admin/days/:day/:category/:slot ────────────────────
// Body: { name, detail, amounts: [nice, jolly, extra], how_to, low_impact, equipment: [], links: [{ label, url }] }
router.put("/advent/:year/admin/days/:day/:category/:slot", async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const ctx = await loadAdminSlot(req, res);
    if (!ctx) return;
    const content = normalizeOptionContent(req.body);
    if (content.error) return res.status(400).json({ error: content.error });
    const { data, error } = await supabase
      .from("advent_option_content")
      .upsert(
        {
          year: ctx.year,
          day: ctx.day,
          category: ctx.category,
          slot: ctx.slot,
          ...content.value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "year,day,category,slot" }
      )
      .select(CONTENT_COLUMNS)
      .single();
    if (error) throw error;
    return res.json({ option: adminOption(ctx.key, null, data, ctx.slot) });
  } catch (err) {
    console.error("PUT /api/advent/:year/admin/days/:day/:category/:slot error:", err);
    return res.status(500).json({ error: "Failed to save the option" });
  }
});

// ── DELETE /api/advent/:year/admin/days/:day/:category/:slot ─────────────────
// Drops the edited copy so the option shows the library exercise again.
router.delete("/advent/:year/admin/days/:day/:category/:slot", async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const ctx = await loadAdminSlot(req, res);
    if (!ctx) return;
    const { error } = await supabase
      .from("advent_option_content")
      .delete()
      .eq("year", ctx.year)
      .eq("day", ctx.day)
      .eq("category", ctx.category)
      .eq("slot", ctx.slot);
    if (error) throw error;
    const { data: exercise, error: exError } = await supabase
      .from("advent_exercises")
      .select(EXERCISE_COLUMNS)
      .eq("key", ctx.key)
      .maybeSingle();
    if (exError) throw exError;
    return res.json({ option: adminOption(ctx.key, exercise, null, ctx.slot) });
  } catch (err) {
    console.error("DELETE /api/advent/:year/admin/days/:day/:category/:slot error:", err);
    return res.status(500).json({ error: "Failed to reset the option" });
  }
});

// ── Ski game (/advent/ski) ───────────────────────────────────────────────────
// Personal bests per season on three boards. Runs start on the server clock;
// advent_ski_finish_run() checks plausibility. Boards read the advent_ski_bests view
// (sql/2026_11_29_advent_ski_boards.sql): each board ranks one number, ties go to
// whoever reached it first.
const SKI_BOARD_SIZE = 10;
const SKI_BOARDS = {
  score: { column: "best_score", at: "score_at" },
  distance: { column: "best_distance", at: "distance_at" },
  style: { column: "best_style", at: "style_at" },
};
const SKI_FINISH_ERRORS = {
  run_not_found: [404, "That run wasn't found. Start a new one."],
  run_already_finished: [409, "That run was already saved."],
  run_too_long: [400, "That run went on too long to save."],
  implausible: [400, "That score doesn't add up, so it wasn't saved."],
};

function skiName(user) {
  if (!user) return "Someone";
  return (user.display_name || "").trim() || user.username || "Someone";
}

async function getSkiBests(year, userId) {
  const { data, error } = await supabase
    .from("advent_ski_bests")
    .select("best_score, best_distance, best_style, runs")
    .eq("year", year)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function buildSkiBoard(year, board, userId) {
  const { column, at } = SKI_BOARDS[board];
  const { data: rows, error } = await supabase
    .from("advent_ski_bests")
    .select(`user_id, ${column}`)
    .eq("year", year)
    .order(column, { ascending: false })
    .order(at, { ascending: true })
    .limit(SKI_BOARD_SIZE);
  if (error) throw error;
  const ids = (rows || []).map((r) => r.user_id);
  const names = {};
  if (ids.length) {
    const { data: users, error: usersErr } = await supabase
      .from("users")
      .select("id, username, display_name")
      .in("id", ids);
    if (usersErr) throw usersErr;
    for (const u of users || []) names[u.id] = skiName(u);
  }
  // Ties share a place
  let place = 0;
  let last = null;
  return (rows || []).map((row, i) => {
    if (row[column] !== last) place = i + 1;
    last = row[column];
    return {
      place,
      name: names[row.user_id] || "Someone",
      value: row[column],
      is_me: !!userId && row.user_id === userId,
    };
  });
}

async function skiRank(year, board, value) {
  const { count, error } = await supabase
    .from("advent_ski_bests")
    .select("user_id", { count: "exact", head: true })
    .eq("year", year)
    .gt(SKI_BOARDS[board].column, value);
  if (error) throw error;
  return (count || 0) + 1;
}

// { year, signed_in, me: { best: { score, distance, style }, ranks, runs } | null,
//   boards: { score: [...], distance: [...], style: [...] } } rows = { place, name, value, is_me }
async function buildSkiPayload(season, userId) {
  const year = season.year;
  const names = Object.keys(SKI_BOARDS);
  const lists = await Promise.all(names.map((board) => buildSkiBoard(year, board, userId)));
  const boards = Object.fromEntries(names.map((board, i) => [board, lists[i]]));

  let me = null;
  if (userId) {
    const mine = await getSkiBests(year, userId);
    const best = mine
      ? { score: mine.best_score, distance: mine.best_distance, style: mine.best_style }
      : null;
    const ranks = best
      ? Object.fromEntries(
          await Promise.all(
            names.map(async (board) => [board, await skiRank(year, board, best[board])])
          )
        )
      : null;
    me = { best, ranks, runs: mine ? mine.runs : 0 };
  }

  return { year, signed_in: !!userId, me, boards };
}

async function loadSkiSeason(req, res) {
  const year = parseYear(req.params.year);
  if (!year) {
    res.status(400).json({ error: "Invalid year" });
    return null;
  }
  const season = await getSeason(year);
  if (!season) {
    res.status(404).json({ error: "Advent season not found" });
    return null;
  }
  return season;
}

// ── GET /api/advent/:year/ski ────────────────────────────────────────────────
router.get("/advent/:year/ski", async (req, res) => {
  try {
    const season = await loadSkiSeason(req, res);
    if (!season) return;
    return res.json(await buildSkiPayload(season, getSignedUserId(req)));
  } catch (err) {
    console.error("GET /api/advent/:year/ski error:", err);
    return res.status(500).json({ error: "Failed to load the leaderboard" });
  }
});

// ── POST /api/advent/:year/ski/runs ──────────────────────────────────────────
// Starts a run on the server clock. Any earlier unfinished run was abandoned.
router.post("/advent/:year/ski/runs", async (req, res) => {
  try {
    const userId = getSignedUserId(req);
    if (!userId) return res.status(401).json({ error: "Sign in to save scores." });
    const season = await loadSkiSeason(req, res);
    if (!season) return;
    const { error: delErr } = await supabase
      .from("advent_ski_runs")
      .delete()
      .eq("user_id", userId)
      .is("finished_at", null);
    if (delErr) throw delErr;
    const { data, error } = await supabase
      .from("advent_ski_runs")
      .insert({ year: season.year, user_id: userId })
      .select("id")
      .single();
    if (error) throw error;
    return res.json({ runId: data.id });
  } catch (err) {
    console.error("POST /api/advent/:year/ski/runs error:", err);
    return res.status(500).json({ error: "Failed to start the run" });
  }
});

// ── POST /api/advent/:year/ski/runs/:runId/finish ────────────────────────────
// Body: { distance, style } (whole numbers). Score = distance + style, computed in SQL.
router.post("/advent/:year/ski/runs/:runId/finish", async (req, res) => {
  try {
    const userId = getSignedUserId(req);
    if (!userId) return res.status(401).json({ error: "Sign in to save scores." });
    if (!UUID_REGEX.test(req.params.runId || "")) {
      return res.status(400).json({ error: "Invalid run" });
    }
    const distance = Number(req.body && req.body.distance);
    const style = Number(req.body && req.body.style);
    if (![distance, style].every((n) => Number.isInteger(n) && n >= 0 && n <= 1e7)) {
      return res.status(400).json({ error: "Invalid score" });
    }
    const season = await loadSkiSeason(req, res);
    if (!season) return;
    const before = await getSkiBests(season.year, userId);
    const { data, error } = await supabase.rpc("advent_ski_finish_run", {
      p_run_id: req.params.runId,
      p_user_id: userId,
      p_distance: distance,
      p_style: style,
    });
    if (error) throw error;
    if (data && data.error) {
      const [status, message] = SKI_FINISH_ERRORS[data.error] || [400, "Run not saved."];
      return res.status(status).json({ error: message, code: data.error });
    }
    // Which boards this run beat (a first run counts as a best on all three)
    const run = { score: data.score, distance: data.distance, style: data.style };
    const prev = before
      ? { score: before.best_score, distance: before.best_distance, style: before.best_style }
      : null;
    const newBests = Object.keys(SKI_BOARDS).filter((b) => !prev || run[b] > prev[b]);
    return res.json({
      result: { ...run, new_bests: newBests },
      ...(await buildSkiPayload(season, userId)),
    });
  } catch (err) {
    console.error("POST /api/advent/:year/ski/runs/:runId/finish error:", err);
    return res.status(500).json({ error: "Failed to save the run" });
  }
});

module.exports = router;
module.exports.buildSkiPayload = buildSkiPayload;
module.exports.getLatestSeason = getLatestSeason;
module.exports.getSignedUserId = getSignedUserId;
module.exports.getDay = getDay;
module.exports.getParticipant = getParticipant;
module.exports.parseDay = parseDay;
module.exports.buildScenePayload = buildScenePayload;
module.exports.readResultsPreview = readResultsPreview;
module.exports.buildDayPayload = buildDayPayload;
module.exports.buildMeditationPayload = buildMeditationPayload;
module.exports.readPreview = readPreview;
module.exports.buildJoinPayload = buildJoinPayload;
module.exports.buildAdminPayload = buildAdminPayload;
module.exports.DEV_TODAY = DEV_TODAY;
