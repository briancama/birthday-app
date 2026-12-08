-- ============================================================
-- Yeti, Set, Go: rest-day guided meditation tracking.
-- advent_checkins.meditation_finished_at  when the player's playhead first reached 80% of the
--   gate's meditation (MEDITATION_FINISH_SHARE in js/constants/advent.js). NULL = not finished.
--   Only rest-day rows get it; set once by PUT /api/advent/:year/checkins/:day/meditation.
-- Requires sql/2026_11_28_advent.sql. Apply BEFORE deploying the code that reads it. Safe to re-run.
-- ============================================================

BEGIN;

ALTER TABLE public.advent_checkins
  ADD COLUMN IF NOT EXISTS meditation_finished_at timestamptz;

COMMIT;
