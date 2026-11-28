#!/usr/bin/env node
// Yeti, Set, Go daily reminder (push only, no inbox row). Run at 9am Pacific by deploy/advent-reminder.timer.
// Skips players who already opened today's door; advent_reminders_sent makes re-runs safe.
// Usage: node scripts/advent-reminder.js [--dry-run]
if (process.env.NODE_ENV !== "production") {
  try {
    require("dotenv").config();
  } catch {
    // dotenv is a dev dependency
  }
}
const { getSupabase } = require("../js/utils/server-utils");
const { sendPushOnly } = require("../js/utils/notification-delivery");
const { EVENT_NAME } = require("../js/constants/advent");

const supabase = getSupabase();
const DRY_RUN = process.argv.includes("--dry-run");
const MESSAGES = {
  rest: "Rest day. Check in to clear today's gate, no workout needed.",
  finale: "Christmas Eve finale: 24 of anything to finish the run.",
};
const DEFAULT_MESSAGE = "Today's gate is open. Stay ahead of the Yeti.";

function pacificToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

async function main() {
  const { data: season, error: seasonError } = await supabase
    .from("advent_seasons")
    .select("year, starts_on, ends_on, closed_at")
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (seasonError) throw seasonError;
  if (!season || season.closed_at) return console.log("No open Advent season.");

  const today = pacificToday();
  if (today < season.starts_on || today > season.ends_on) {
    return console.log(`${today} is outside the season.`);
  }
  const day = Math.round((Date.parse(today) - Date.parse(season.starts_on)) / 86400000) + 1;
  const year = season.year;

  const [dayRow, participants, checkins, sent] = await Promise.all([
    supabase.from("advent_days").select("kind").eq("year", year).eq("day", day).maybeSingle(),
    supabase.from("advent_participants").select("user_id").eq("year", year),
    supabase.from("advent_checkins").select("user_id").eq("year", year).eq("day", day),
    supabase.from("advent_reminders_sent").select("user_id").eq("year", year).eq("day", day),
  ]);
  for (const r of [dayRow, participants, checkins, sent]) if (r.error) throw r.error;

  const skip = new Set([...checkins.data, ...sent.data].map((r) => r.user_id));
  const targets = participants.data.map((p) => p.user_id).filter((id) => !skip.has(id));
  const body = MESSAGES[dayRow.data?.kind] || DEFAULT_MESSAGE;
  console.log(`Day ${day}: ${targets.length} reminder(s)${DRY_RUN ? " (dry run)" : ""}.`);
  if (DRY_RUN) return;

  let pushed = 0;
  for (const userId of targets) {
    // Claim first so an overlapping run can't double-send
    const { data: claimed, error } = await supabase
      .from("advent_reminders_sent")
      .upsert(
        { year, day, user_id: userId },
        { onConflict: "year,day,user_id", ignoreDuplicates: true }
      )
      .select("user_id");
    if (error) throw error;
    if (!claimed || !claimed.length) continue;
    try {
      const result = await sendPushOnly({
        userId,
        type: "advent_reminder",
        title: `${EVENT_NAME}: December ${day}`,
        body,
        url: `/advent/day/${day}`,
        data: { year, day },
      });
      pushed += result.sent;
    } catch (err) {
      console.warn(`Reminder failed for ${userId}:`, err.message || err);
    }
  }
  console.log(`Sent ${pushed} push message(s).`);
}

main().catch((err) => {
  console.error("Advent reminder failed:", err);
  process.exit(1);
});
