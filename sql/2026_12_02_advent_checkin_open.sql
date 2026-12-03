-- Yeti, Set, Go: opening a gate's gift is the check-in (like any advent calendar).
-- New check-in kind 'open' = opened, nothing picked yet. Picking an exercise or "did something
-- else" later updates the same row (kind exercise/own), keeping checked_in_at and is_backfill.
-- Rest days still check in as 'rest' when opened.
-- Safe to re-run.

ALTER TABLE public.advent_checkins DROP CONSTRAINT IF EXISTS advent_checkins_kind_check;
ALTER TABLE public.advent_checkins
  ADD CONSTRAINT advent_checkins_kind_check CHECK (kind IN ('open', 'exercise', 'own', 'rest'));
