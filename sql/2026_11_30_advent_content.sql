-- ============================================================
-- Yeti, Set, Go: editable per-day content (edited at /advent/admin)
-- advent_option_content  one row per year/day/track/slot (a = option_a, b = option_b). What players
--                        see for that option: name, description, freeform amount per level, how-to,
--                        low-impact, tutorial links, equipment. Missing rows fall back to the library.
-- advent_days.title / subtitle  optional per-day headline copy (NULL = default for the day's kind).
-- Requires sql/2026_11_28_advent.sql. Apply after 2026_11_30_advent_kickoff.sql. Safe to re-run:
-- the backfill only adds rows that don't exist, so edits are never overwritten. Re-run it after
-- seeding a new year to copy that year's schedule into editable content.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.advent_option_content (
  year        integer NOT NULL,
  day         smallint NOT NULL,
  category    text NOT NULL CHECK (category IN ('strength', 'cardio', 'general')),
  slot        text NOT NULL CHECK (slot IN ('a', 'b')),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  detail      text CHECK (char_length(detail) <= 300),
  amounts     text[] NOT NULL CHECK (cardinality(amounts) = 3),
  how_to      text CHECK (char_length(how_to) <= 1000),
  low_impact  text CHECK (char_length(low_impact) <= 500),
  -- [{ "label": "...", "url": "https://..." }]
  links       jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(links) = 'array'),
  -- Display labels, e.g. {Chair, Water bottles}
  equipment   text[] NOT NULL DEFAULT '{}',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, day, category, slot),
  FOREIGN KEY (year, day) REFERENCES public.advent_days(year, day) ON DELETE CASCADE
);

ALTER TABLE public.advent_option_content ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.advent_days
  ADD COLUMN IF NOT EXISTS title text CHECK (char_length(title) <= 60),
  ADD COLUMN IF NOT EXISTS subtitle text CHECK (char_length(subtitle) <= 200);

-- Backfill from the library + schedule, formatting amounts the same way formatAmount() does.
WITH slots AS (
  SELECT year, day, category, 'a' AS slot, option_a AS key FROM public.advent_schedule
  UNION ALL
  SELECT year, day, category, 'b', option_b FROM public.advent_schedule WHERE option_b IS NOT NULL
)
INSERT INTO public.advent_option_content
  (year, day, category, slot, name, detail, amounts, how_to, low_impact, links, equipment)
SELECT
  s.year, s.day, s.category, s.slot, e.name, e.detail,
  ARRAY(
    SELECT l.n || ' ' ||
      CASE e.unit
        WHEN 'reps' THEN CASE WHEN l.n = 1 THEN 'rep' ELSE 'reps' END
        WHEN 'seconds' THEN 'sec'
        WHEN 'minutes' THEN 'min'
        WHEN 'songs' THEN CASE WHEN l.n = 1 THEN 'song' ELSE 'songs' END
        WHEN 'rounds' THEN CASE WHEN l.n = 1 THEN 'round' ELSE 'rounds' END
      END || COALESCE(' per ' || e.per_side, '')
    FROM unnest(ARRAY[e.level_1, e.level_2, e.level_3]) WITH ORDINALITY AS l(n, i)
    ORDER BY l.i
  ),
  e.how_to,
  e.low_impact,
  CASE e.key
    WHEN 'kickoff_pushups' THEN
      '[{"label": "NHS wall pushup guide", "url": "https://www.nhs.uk/live-well/exercise/strength-exercises/"}]'::jsonb
    WHEN 'kickoff_elf_circuit' THEN
      '[{"label": "NHS sit-to-stand and calf raise guide", "url": "https://www.nhs.uk/live-well/exercise/strength-exercises/"}, {"label": "NHS arm raise guide", "url": "https://www.worcsacute.nhs.uk/leaflets/upper-limb-exercise/"}]'::jsonb
    WHEN 'squats' THEN
      '[{"label": "ACE bodyweight squat guide", "url": "https://www.acefitness.org/resources/everyone/exercise-library/135/bodyweight-squat/"}]'::jsonb
    WHEN 'glute_bridges' THEN
      '[{"label": "ACE glute bridge guide", "url": "https://www.acefitness.org/resources/everyone/exercise-library/49/glute-bridge/"}]'::jsonb
    WHEN 'plank' THEN
      '[{"label": "ACE plank guide", "url": "https://www.acefitness.org/resources/everyone/exercise-library/32/front-plank/"}]'::jsonb
    WHEN 'calf_raises' THEN
      '[{"label": "NHS calf raise guide", "url": "https://www.nhs.uk/live-well/exercise/strength-exercises/"}]'::jsonb
    WHEN 'dead_bugs' THEN
      '[{"label": "Dead bug guide + video (Healthline)", "url": "https://www.healthline.com/health/exercise-fitness/dead-bug-exercise"}]'::jsonb
    WHEN 'single_leg_balance' THEN
      '[{"label": "NHS balance exercises", "url": "https://www.nhs.uk/live-well/exercise/balance-exercises/"}]'::jsonb
    WHEN 'march_in_place' THEN
      '[{"label": "NHS marching warm-up", "url": "https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/"}]'::jsonb
    ELSE '[]'::jsonb
  END,
  ARRAY(
    SELECT CASE q.item
      WHEN 'chair' THEN 'Chair'
      WHEN 'step' THEN 'Step'
      WHEN 'stairs' THEN 'Stairs'
      WHEN 'bottles' THEN 'Water bottles'
      ELSE q.item
    END
    FROM unnest(e.equipment) WITH ORDINALITY AS q(item, i)
    ORDER BY q.i
  )
FROM slots s
JOIN public.advent_exercises e ON e.key = s.key
ON CONFLICT (year, day, category, slot) DO NOTHING;

COMMIT;
