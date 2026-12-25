// Yeti, Set, Go (December advent calendar) display config. Server-side (CommonJS); the client gets what it needs through the page payload.
// Event, track (category) and level names live only here so they can change without a migration.

const EVENT_NAME = "Yeti, Set, Go";
// Awarded once on sign-up; seeded per year in sql/<year>_11_28_advent_signup_achievement.sql
const signupAchievementKey = (year) => `advent_${year}_signed_up`;
const achievementKey = (year, suffix) => `advent_${year}_${suffix}`;

// Season achievements by key suffix (advent_<year>_<suffix>). Rows are seeded per year in
// sql/<year>_12_24_advent_achievements.sql; names/points there must match this list, which the
// server uses to decide who qualifies and the results page uses for the Hall of Fame order.
//   when: "signup"  = awarded by PUT /me, "checkin" = checked on every check-in save,
//         "catch"   = yeti peek catches, "close" = awarded by the admin Close action only
// Art lives in images/advent/awards/ (drawn by scripts/draw-advent-awards.js).
const ACHIEVEMENTS = [
  {
    suffix: "signed_up",
    when: "signup",
    name: "Yeti, Set, Go",
    description: "Signed up for the 2026 advent calendar",
    points: 2,
    show_on_profile: true,
    hint: "Sign up for the December advent calendar.",
    art: "/images/advent/awards/signed-up.svg",
  },
  {
    suffix: "gates_12",
    when: "checkin",
    gates: 12,
    name: "Halfway Down",
    description: "Cleared 12 gates of the advent run.",
    points: 2,
    show_on_profile: false,
    hint: "Clear 12 gates in the December advent calendar.",
    art: "/images/advent/awards/halfway.svg",
  },
  {
    suffix: "gates_24",
    when: "checkin",
    gates: 24,
    name: "Full Run",
    description: "Cleared every gate from Dec 1 to Christmas Eve.",
    points: 6,
    show_on_profile: true,
    hint: "Clear all 24 gates in the December advent calendar.",
    art: "/images/advent/awards/full-run.svg",
  },
  {
    suffix: "on_time_12",
    when: "checkin",
    onTime: 12,
    name: "Fresh Tracks",
    description: "Cleared 12 gates on the same day they opened, no catching up.",
    points: 2,
    show_on_profile: false,
    hint: "Clear 12 advent gates on the day they open, instead of catching up later.",
    art: "/images/advent/awards/fresh-tracks.svg",
  },
  {
    suffix: "all_tracks",
    when: "checkin",
    allTracks: true,
    name: "Santa, Reindeer & Elf",
    description: "Checked off exercises from all three advent tracks.",
    points: 2,
    show_on_profile: false,
    hint: "Do an exercise from every track in the December advent calendar.",
    art: "/images/advent/awards/all-tracks.svg",
  },
  {
    suffix: "meditated",
    when: "checkin",
    meditations: true,
    name: "Inner Yeti",
    description: "Finished every guided meditation on the advent rest days.",
    points: 2,
    show_on_profile: false,
    hint: "Listen to both rest-day meditations in the December advent calendar.",
    art: "/images/advent/awards/inner-yeti.svg",
  },
  {
    suffix: "yeti_spotter",
    when: "catch",
    catches: 24,
    name: "Yeti Spotter",
    description: "Caught the Yeti peeking 24 times.",
    points: 3,
    show_on_profile: true,
    hint: "Something keeps peeking in from the edge of the advent calendar.",
    art: "/images/advent/awards/yeti-spotter.svg",
  },
  {
    suffix: "escaped",
    when: "close",
    name: "We Escaped the Yeti",
    description: "Part of the crew that reached the bottom of the mountain.",
    points: 3,
    show_on_profile: true,
    hint: "Help the advent crew reach its group goal.",
    art: "/images/advent/awards/escaped.svg",
  },
  {
    suffix: "gates_gold",
    when: "close",
    gatesPlace: 1,
    name: "Most Gates: 1st place",
    description: "Cleared the most gates of the advent run.",
    points: 5,
    show_on_profile: true,
    hint: "Clear more advent gates than anyone else.",
    art: "/images/advent/awards/gates-gold.svg",
  },
  {
    suffix: "gates_silver",
    when: "close",
    gatesPlace: 2,
    name: "Most Gates: 2nd place",
    description: "Cleared the second most gates of the advent run.",
    points: 3,
    show_on_profile: true,
    hint: "Finish second for advent gates cleared.",
    art: "/images/advent/awards/gates-silver.svg",
  },
  {
    suffix: "gates_bronze",
    when: "close",
    gatesPlace: 3,
    name: "Most Gates: 3rd place",
    description: "Cleared the third most gates of the advent run.",
    points: 2,
    show_on_profile: true,
    hint: "Finish third for advent gates cleared.",
    art: "/images/advent/awards/gates-bronze.svg",
  },
  {
    suffix: "ski_gold",
    when: "close",
    skiPlace: 1,
    name: "Yeti, Set, Ski: 1st place",
    description: "Top overall score in the Yeti, Set, Ski game.",
    points: 5,
    show_on_profile: true,
    hint: "Top the Yeti, Set, Ski overall score board.",
    art: "/images/advent/awards/ski-gold.svg",
  },
  {
    suffix: "ski_silver",
    when: "close",
    skiPlace: 2,
    name: "Yeti, Set, Ski: 2nd place",
    description: "Second best overall score in the Yeti, Set, Ski game.",
    points: 3,
    show_on_profile: true,
    hint: "Finish second on the Yeti, Set, Ski overall score board.",
    art: "/images/advent/awards/ski-silver.svg",
  },
  {
    suffix: "ski_bronze",
    when: "close",
    skiPlace: 3,
    name: "Yeti, Set, Ski: 3rd place",
    description: "Third best overall score in the Yeti, Set, Ski game.",
    points: 2,
    show_on_profile: true,
    hint: "Finish third on the Yeti, Set, Ski overall score board.",
    art: "/images/advent/awards/ski-bronze.svg",
  },
];
// Hall of Fame sections on the results page, in order (suffixes whose earners are listed)
const HALL_OF_FAME = ["gates_24", "on_time_12", "all_tracks", "meditated", "yeti_spotter"];
// Results boards: rows shown on "Most gates cleared" and the smaller "Most exercises" list
const GATES_BOARD_SIZE = 10;
const EXERCISE_BOARD_SIZE = 5;

const CATEGORIES = {
  strength: {
    label: "Santa",
    kind: "Strength",
    blurb: "Squats, pushups, planks. Bodyweight moves that build muscle.",
    // Exercise keys shown as examples on the sign-up page (first one also shows the level amounts)
    samples: ["glute_bridges", "pushups"],
  },
  cardio: {
    label: "Reindeer",
    kind: "Cardio",
    blurb: "Jumping jacks, dancing, intervals. Gets your heart going.",
    samples: ["jumping_jacks", "dance_party"],
  },
  general: {
    label: "Elf",
    kind: "General fitness",
    blurb: "A mix of core, balance, mobility and short circuits.",
    samples: ["full_body_circuit", "single_leg_balance"],
  },
};

const LEVELS = {
  1: { label: "Nice", blurb: "Easy going. Good for getting started or a busy day." },
  2: { label: "Jolly", blurb: "A solid little workout." },
  3: { label: "Extra Merry", blurb: "You'll feel it." },
};

const EQUIPMENT = {
  chair: "Chair",
  step: "Step",
  stairs: "Stairs",
  bottles: "Water bottles",
};

// Default gate headline per day kind; advent_days.title / subtitle override it (edited at /advent/admin).
// A null title shows "Gate N".
const DAY_COPY = {
  kickoff: { title: "Kickoff", subtitle: "Day one. Do one, or do them all." },
  regular: { title: null, subtitle: "Do one, or do them all." },
  rest: { title: "Rest day", subtitle: "Take a breather. It still counts." },
  finale: { title: "Christmas Eve finale", subtitle: "24 of anything to finish the run." },
};

// Rest-day guided meditations, keyed by gate number (rest days come from KINDS in
// scripts/generate-advent-schedule.js). Audio lives in audio/advent/. Players whose playhead
// reaches MEDITATION_FINISH_SHARE of it get advent_checkins.meditation_finished_at.
const MEDITATIONS = {
  8: {
    title: "Snowfall",
    blurb: "A slow, guided few minutes to settle in and let the week drift down like snow.",
    src: "/audio/advent/guided-meditation.mp3",
    minutes: 5,
  },
  16: {
    title: "Fireside",
    blurb: "A slow, guided few minutes to warm up, unwind and check in with yourself.",
    src: "/audio/advent/guided-meditation-2.mp3",
    minutes: 5,
  },
};
const MEDITATION_STEPS = [
  "Find a quiet spot where you can sit or lie down for a few minutes.",
  "Headphones help, but aren't required. Keep the volume low and soft.",
  "Silence your notifications so nothing pulls you out early.",
  "Press play, get comfortable, and close your eyes when you're ready.",
  "If your mind wanders, that's normal. Notice it, then come back to the voice.",
];
const MEDITATION_FINISH_SHARE = 0.8;

// Group-goal checkpoints, in order (each lights a section of the slope); names are used in notifications
const SECTIONS = [
  { name: "the first checkpoint", days: [1, 6] },
  { name: "the halfway mark", days: [7, 12] },
  { name: "the last checkpoint", days: [13, 18] },
  { name: "the bottom of the mountain", days: [19, 24] },
];

// Gate positions on the slope, as % of scene width (x) and height (y). Tweak freely.
const GATES = {
  1: { x: 50, y: 2.5 },
  2: { x: 24, y: 6.5 },
  3: { x: 70, y: 11 },
  4: { x: 42, y: 14.5 },
  5: { x: 82, y: 19 },
  6: { x: 58, y: 22.5 },
  7: { x: 20, y: 27 },
  8: { x: 64, y: 31 },
  9: { x: 36, y: 34.5 },
  10: { x: 78, y: 39 },
  11: { x: 50, y: 42.5 },
  12: { x: 18, y: 47 },
  13: { x: 60, y: 50.5 },
  14: { x: 84, y: 55 },
  15: { x: 34, y: 59 },
  16: { x: 70, y: 62.5 },
  17: { x: 26, y: 67 },
  18: { x: 52, y: 70.5 },
  19: { x: 80, y: 75 },
  20: { x: 38, y: 79 },
  21: { x: 66, y: 82.5 },
  22: { x: 20, y: 87 },
  23: { x: 56, y: 91 },
  24: { x: 50, y: 97 },
};

// Scenery: [x, y, sprite]. sprite = a file name in images/advent/sprites/. Trees in lit sections get lights.
const SCENERY = [
  [8, 3, "tree"],
  [90, 4, "tree-2"],
  [94, 10, "tree-big"],
  [6, 12, "rock"],
  [30, 17, "mogul-small"],
  [6, 20, "tree"],
  [94, 26, "tree"],
  [40, 26, "mogul"],
  [8, 33, "tree-2"],
  [92, 34, "stump"],
  [26, 40, "mogul"],
  [94, 44, "tree-big"],
  [6, 54, "tree-dead"],
  [36, 46, "mogul-small"],
  [94, 48, "tree"],
  [74, 52, "rock"],
  [10, 62, "tree"],
  [48, 64, "mogul"],
  [94, 66, "tree-2"],
  [8, 72, "tree-big"],
  [94, 82, "tree"],
  [80, 88, "mogul-small"],
  [6, 80, "stump"],
  [30, 94, "tree"],
  [88, 95, "tree-big"],
  [8, 96, "tree-2"],
];

// Background critters: sprite strip, frame count, row (% of height), seconds per crossing, start delay
const CRITTERS = [
  { sprite: "dog-walk", frames: 2, y: 24.5, duration: 26, delay: 2 },
  { sprite: "dog-walk", frames: 2, y: 64.5, duration: 34, delay: 14 },
];

// Chairlifts: just a little taste, not a real lift. A few lone chairs ride up the slope edges
// (outside the gates at x 18–84) at arbitrary times. Each chair rides during the first part of its
// own loop, then stays hidden; different loop lengths drift in and out of sync, so chairs show up
// unpredictably with long empty gaps.
// x = % of slope width, cycle = seconds per loop, delay = seconds before its first ride
// (negative = already mid-ride on load).
// Chair kinds: obj-07 is the empty chair, ski-chair-filled has riders. Sizes come from the PNGs.
// Optional `crop` = [x offset, width] in sprite px windows part of a sprite.
const LIFT_CHAIRS = {
  empty: { sprite: "obj-07" },
  riders: { sprite: "ski-chair-filled" },
};
const LIFTS = [
  { chair: "riders", x: 3, cycle: 95, delay: -12 },
  { chair: "empty", x: 97, cycle: 133, delay: 24 },
  { chair: "riders", x: 96, cycle: 175, delay: 71 },
  { chair: "empty", x: 4, cycle: 151, delay: 118 },
];

// Crew stats meter: the stage shown once the crew reaches `from` % of the group target.
// Sprites are strips from scripts/slice-advent-sprites.js; 2-frame stages animate.
const METER_STAGES = [
  { from: 0, sprite: "meter-teeth", frames: 2, label: "The Yeti is picking his teeth" },
  { from: 10, sprite: "meter-eat-4", frames: 1, label: "The Yeti swallowed a skier" },
  { from: 25, sprite: "meter-eat-3", frames: 1, label: "The skier is climbing out" },
  { from: 40, sprite: "meter-eat-2", frames: 1, label: "The skier is halfway out" },
  { from: 55, sprite: "meter-eat-1", frames: 1, label: "The skier is almost free" },
  { from: 75, sprite: "meter-stab", frames: 1, label: "The skier is fighting back" },
  { from: 100, sprite: "meter-jump", frames: 2, label: "We escaped the Yeti" },
];

function formatAmount(exercise, level) {
  const n = exercise[`level_${level}`];
  const units = {
    reps: n === 1 ? "rep" : "reps",
    seconds: "sec",
    minutes: "min",
    songs: n === 1 ? "song" : "songs",
    rounds: n === 1 ? "round" : "rounds",
  };
  const perSide = exercise.per_side ? ` per ${exercise.per_side}` : "";
  return `${n} ${units[exercise.unit]}${perSide}`;
}

module.exports = {
  EVENT_NAME,
  CATEGORIES,
  LEVELS,
  EQUIPMENT,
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
};
