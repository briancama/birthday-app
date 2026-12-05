-- ============================================================
-- Yeti, Set, Go: check-off list (replaces the single "This one" pick).
-- Players mark every exercise they did on a gate (from any track, each at its own level), plus
-- "did something else" (kind 'own'). One row per mark in advent_checkin_items.
-- advent_checkins stays the "opened the gate" row (kind open|rest): it clears the gate, lights
-- sections and shows in presence. Unmarking never un-opens a gate; deleting a check-in removes
-- its marks (cascade).
--
-- Snapshot columns, so the end-of-season wrap-up survives later edits:
--   category              the track the option came from
--   amount_text           what the card said at that level (edited copy included)
--   unit/amount/per_side  library numbers, set only when amount_text still matches them, so
--                         they're safe to add up (never add different units together)
--
-- Requires sql/2026_12_02_advent_checkin_open.sql and sql/2026_11_30_advent_content.sql.
-- Moves existing picks (advent_checkins kind exercise/own) into items and resets those check-ins
-- to 'open'. Safe to re-run: run it again right after deploying to sweep up any picks the old
-- code saved in between. advent_checkins.exercise_key/level/low_impact are no longer written.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.advent_checkin_items (
  year          integer NOT NULL,
  user_id       uuid NOT NULL,
  day           smallint NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('exercise', 'own')),
  exercise_key  text REFERENCES public.advent_exercises(key) CHECK (exercise_key <> 'own'),
  -- One mark per exercise per gate; 'own' for "did something else"
  item_key      text GENERATED ALWAYS AS (COALESCE(exercise_key, kind)) STORED,
  level         smallint CHECK (level BETWEEN 1 AND 3),
  category      text CHECK (category IN ('strength', 'cardio', 'general')),
  amount_text   text,
  unit          text CHECK (unit IN ('reps', 'seconds', 'minutes', 'songs', 'rounds')),
  amount        integer CHECK (amount > 0),
  per_side      text CHECK (per_side IN ('leg', 'side')),
  done_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, user_id, day, item_key),
  FOREIGN KEY (year, user_id, day)
    REFERENCES public.advent_checkins(year, user_id, day) ON DELETE CASCADE,
  CHECK ((kind = 'exercise') = (exercise_key IS NOT NULL AND level IS NOT NULL)),
  CHECK (kind = 'exercise' OR (category IS NULL AND amount_text IS NULL AND unit IS NULL)),
  CHECK ((unit IS NULL) = (amount IS NULL))
);

CREATE INDEX IF NOT EXISTS advent_checkin_items_year_exercise_idx
  ON public.advent_checkin_items (year, exercise_key);

ALTER TABLE public.advent_checkin_items ENABLE ROW LEVEL SECURITY;

-- Move the old single picks. The track is whichever schedule row offered the exercise that day
-- (first by category if several did); amounts are formatted the way formatAmount() does.
WITH picks AS (
  SELECT year, user_id, day, kind, exercise_key, level, checked_in_at
  FROM public.advent_checkins
  WHERE kind IN ('exercise', 'own')
),
slots AS (
  SELECT DISTINCT ON (p.year, p.user_id, p.day)
    p.year, p.user_id, p.day, s.category,
    CASE WHEN s.option_a = p.exercise_key THEN 'a' ELSE 'b' END AS slot
  FROM picks p
  JOIN public.advent_schedule s
    ON s.year = p.year AND s.day = p.day AND p.exercise_key IN (s.option_a, s.option_b)
  ORDER BY p.year, p.user_id, p.day, s.category
)
INSERT INTO public.advent_checkin_items
  (year, user_id, day, kind, exercise_key, level, category, amount_text, unit, amount, per_side, done_at)
SELECT
  p.year, p.user_id, p.day, p.kind, p.exercise_key, p.level, sl.category,
  COALESCE(oc.amounts[p.level], lib.text),
  CASE WHEN COALESCE(oc.amounts[p.level], lib.text) = lib.text THEN e.unit END,
  CASE WHEN COALESCE(oc.amounts[p.level], lib.text) = lib.text THEN lib.n END,
  CASE WHEN COALESCE(oc.amounts[p.level], lib.text) = lib.text THEN e.per_side END,
  p.checked_in_at
FROM picks p
LEFT JOIN slots sl ON sl.year = p.year AND sl.user_id = p.user_id AND sl.day = p.day
LEFT JOIN public.advent_option_content oc
  ON oc.year = p.year AND oc.day = p.day AND oc.category = sl.category AND oc.slot = sl.slot
LEFT JOIN public.advent_exercises e ON e.key = p.exercise_key
CROSS JOIN LATERAL (
  SELECT (ARRAY[e.level_1, e.level_2, e.level_3])[p.level] AS n
) num
CROSS JOIN LATERAL (
  SELECT
    num.n,
    num.n || ' ' ||
      CASE e.unit
        WHEN 'reps' THEN CASE WHEN num.n = 1 THEN 'rep' ELSE 'reps' END
        WHEN 'seconds' THEN 'sec'
        WHEN 'minutes' THEN 'min'
        WHEN 'songs' THEN CASE WHEN num.n = 1 THEN 'song' ELSE 'songs' END
        WHEN 'rounds' THEN CASE WHEN num.n = 1 THEN 'round' ELSE 'rounds' END
      END || COALESCE(' per ' || e.per_side, '') AS text
) lib
ON CONFLICT (year, user_id, day, item_key) DO NOTHING;

UPDATE public.advent_checkins
SET kind = 'open', exercise_key = NULL, level = NULL, low_impact = false
WHERE kind IN ('exercise', 'own');

COMMIT;
