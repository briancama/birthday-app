-- Add the track-specific indoor kickoff choices without rewriting the rest of the season
-- or changing any existing exercise referenced by a check-in.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('strength', 'kickoff_pushups'),
      ('cardio', 'kickoff_dance'),
      ('general', 'kickoff_elf_circuit')
    ) AS expected(category, new_option)
    LEFT JOIN public.advent_schedule s
      ON s.year = 2026 AND s.day = 1 AND s.category = expected.category
    WHERE s.option_a IS DISTINCT FROM 'kickoff'
       OR (s.option_b IS NOT NULL AND s.option_b <> expected.new_option)
  ) THEN
    RAISE EXCEPTION '2026 kickoff schedule is missing or differs from the expected schedule';
  END IF;
END $$;

INSERT INTO public.advent_exercises
  (key, category, name, how_to, unit, level_1, level_2, level_3, detail, equipment, sort_order)
VALUES
  ('kickoff_pushups', 'strength', 'Kickoff pushups',
   'Place your hands on a wall, a stable counter, or the floor. Keep your body in a straight line, bend your elbows to lower, then press back up.',
   'reps', 15, 25, 40, 'Wall, counter, or floor. Any number of sets; rest as needed.', ARRAY[]::text[], 39),
  ('kickoff_dance', 'cardio', 'Kickoff dance',
   NULL, 'songs', 1, 2, 3, 'Pick your songs and dance at your own pace. No jumping required.', ARRAY[]::text[], 40),
  ('kickoff_elf_circuit', 'general', 'Kickoff mini circuit',
   'Use a stable chair that will not slide. Sit and stand slowly, then hold the chair while raising and lowering your heels. Finally, raise and lower your arms as far as comfortable. Rest as needed.',
   'rounds', 1, 2, 3, 'Each round: 5 chair sit-to-stands, 5 calf raises, and 5 overhead reaches.', ARRAY['chair']::text[], 41)
ON CONFLICT (key) DO NOTHING;

UPDATE public.advent_schedule
SET option_b = CASE category
  WHEN 'strength' THEN 'kickoff_pushups'
  WHEN 'cardio' THEN 'kickoff_dance'
  WHEN 'general' THEN 'kickoff_elf_circuit'
END
WHERE year = 2026 AND day = 1 AND category IN ('strength', 'cardio', 'general');

COMMIT;
