-- ============================================================
-- Yeti, Set, Go: December fitness advent calendar (24 doors), one season per year
--
-- advent_seasons         one row per year (dates, group target %, close state)
-- advent_exercises       exercise library; category/level names live in
--                        js/constants/advent.js, never here
-- advent_days            door kind per day (kickoff / regular / rest / finale)
-- advent_schedule        fixed options per day + category (generated seed)
-- advent_participants    joining = picking a category + default level
-- advent_checkins        one per player per door; undo deletes the row
-- advent_milestones      run sections lit by the group; never deleted
-- advent_reminders_sent  daily push reminder log (makes re-runs safe)
--
-- RLS is on with no policies: everything goes through routes/api-advent.js
-- with the service role. Tables only: each year's season row, door kinds,
-- library and schedule come from `node scripts/generate-advent-schedule.js --year <year>`
-- (writes sql/<year>_11_28_advent_seed.sql). Apply this file once, then the seed.
-- Achievements (later) use per-year keys: advent_<year>_*.
-- Date: 2026-11-28
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.advent_seasons (
  year        integer PRIMARY KEY,
  starts_on   date NOT NULL,
  ends_on     date NOT NULL,
  target_pct  numeric(4,3) NOT NULL DEFAULT 0.75 CHECK (target_pct > 0 AND target_pct <= 1),
  closed_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.advent_exercises (
  key         text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]*$'),
  category    text NOT NULL CHECK (category IN ('strength', 'cardio', 'general', 'shared')),
  name        text NOT NULL,
  how_to      text,
  low_impact  text,
  unit        text NOT NULL CHECK (unit IN ('reps', 'seconds', 'minutes', 'songs', 'rounds')),
  level_1     integer NOT NULL CHECK (level_1 > 0),
  level_2     integer NOT NULL CHECK (level_2 > 0),
  level_3     integer NOT NULL CHECK (level_3 > 0),
  -- 'leg' or 'side' when the amount is per leg / per side
  per_side    text CHECK (per_side IN ('leg', 'side')),
  detail      text,
  equipment   text[] NOT NULL DEFAULT '{}',
  area        text,
  intensity   text CHECK (intensity IN ('gentle', 'harder')),
  sort_order  integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.advent_days (
  year  integer NOT NULL REFERENCES public.advent_seasons(year) ON DELETE CASCADE,
  day   smallint NOT NULL CHECK (day BETWEEN 1 AND 24),
  kind  text NOT NULL CHECK (kind IN ('kickoff', 'regular', 'rest', 'finale')),
  PRIMARY KEY (year, day)
);

CREATE TABLE IF NOT EXISTS public.advent_schedule (
  year      integer NOT NULL,
  day       smallint NOT NULL,
  category  text NOT NULL CHECK (category IN ('strength', 'cardio', 'general')),
  option_a  text NOT NULL REFERENCES public.advent_exercises(key),
  option_b  text REFERENCES public.advent_exercises(key),
  PRIMARY KEY (year, day, category),
  FOREIGN KEY (year, day) REFERENCES public.advent_days(year, day) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.advent_participants (
  year        integer NOT NULL REFERENCES public.advent_seasons(year) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category    text NOT NULL CHECK (category IN ('strength', 'cardio', 'general')),
  level       smallint NOT NULL CHECK (level BETWEEN 1 AND 3),
  joined_at   timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, user_id)
);

CREATE TABLE IF NOT EXISTS public.advent_checkins (
  year           integer NOT NULL,
  user_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  day            smallint NOT NULL,
  -- 'open' = opened the gift (sql/2026_12_02_advent_checkin_open.sql). exercise/own and the
  -- exercise_key/level/low_impact columns are legacy: marks live in advent_checkin_items
  -- (sql/2026_12_04_advent_checkin_items.sql)
  kind           text NOT NULL CHECK (kind IN ('open', 'exercise', 'own', 'rest')),
  exercise_key   text REFERENCES public.advent_exercises(key),
  level          smallint CHECK (level BETWEEN 1 AND 3),
  low_impact     boolean NOT NULL DEFAULT false,
  is_backfill    boolean NOT NULL DEFAULT false,
  checked_in_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, user_id, day),
  FOREIGN KEY (year, user_id)
    REFERENCES public.advent_participants(year, user_id) ON DELETE CASCADE,
  FOREIGN KEY (year, day) REFERENCES public.advent_days(year, day) ON DELETE CASCADE,
  CHECK ((kind = 'exercise') = (exercise_key IS NOT NULL AND level IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS advent_checkins_year_day_idx ON public.advent_checkins (year, day);

CREATE TABLE IF NOT EXISTS public.advent_milestones (
  year        integer NOT NULL REFERENCES public.advent_seasons(year) ON DELETE CASCADE,
  section     smallint NOT NULL CHECK (section BETWEEN 1 AND 4),
  reached_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, section)
);

CREATE TABLE IF NOT EXISTS public.advent_reminders_sent (
  year     integer NOT NULL,
  day      smallint NOT NULL,
  user_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, day, user_id)
);

ALTER TABLE public.advent_seasons        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_exercises      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_days           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_schedule       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_participants   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_checkins       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_milestones     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_reminders_sent ENABLE ROW LEVEL SECURITY;

COMMIT;
