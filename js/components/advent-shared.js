import { localToday as deviceToday, escapeHtml, onStaleReturn } from "./walktober-lists.js";

// Dev-only: the server's ADVENT_DEV_TODAY arrives as a meta tag and pins "today"
const DEV_TODAY = document.querySelector('meta[name="advent-dev-today"]')?.content || null;

function localToday() {
  return DEV_TODAY || deviceToday();
}

// Door state for the viewer's local date. "wrapped" = past door not opened yet.
function doorState(day, today, openedDays) {
  if (day.date > today) return "locked";
  if (openedDays.has(day.day)) return "opened";
  return day.date === today ? "today" : "wrapped";
}

function monthDay(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

const KIND_SUFFIX = { kickoff: ", kickoff", rest: ", rest day", finale: ", finale" };
const STATE_TEXT = {
  locked: "not open yet",
  today: "today's gate, not cleared",
  opened: "cleared",
  wrapped: "not cleared yet",
};

function gateLabel(day, state) {
  return `${monthDay(day.date)}${KIND_SUFFIX[day.kind] || ""}, ${STATE_TEXT[state]}`;
}

async function adventRequest(year, method, path, body) {
  const res = await fetch(`/api/advent/${encodeURIComponent(year)}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error || "Something went wrong");
  return payload;
}

// "Ana", "Ana and Ben", "Ana, Ben and 3 more"
function nameList(names, max = 6) {
  if (names.length <= 2) return names.join(" and ");
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

export {
  doorState,
  monthDay,
  gateLabel,
  adventRequest,
  nameList,
  localToday,
  escapeHtml,
  onStaleReturn,
};
