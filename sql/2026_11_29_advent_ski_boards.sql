-- ============================================================
-- Yeti, Set, Ski: three leaderboards (overall score, distance, style)
--
-- advent_ski_bests   one row per player per season with their best score, best
--                    distance and best style, each from whichever finished run set
--                    it (they can be different runs), plus when it was first reached
--                    (ties go to whoever got there first) and the run count.
--
-- Built from advent_ski_runs, so every run already played counts. Read-only, server
-- only: like the other advent tables, anon/authenticated get nothing and
-- routes/api-advent.js reads it with the service role. advent_ski_scores is still
-- written by advent_ski_finish_run() but the boards no longer read it.
-- Apply after 2026_11_29_advent_ski.sql.
-- Date: 2026-11-29
-- ============================================================

BEGIN;

CREATE OR REPLACE VIEW public.advent_ski_bests AS
WITH runs AS (
  SELECT
    year,
    user_id,
    score,
    distance,
    style,
    finished_at,
    max(score)    OVER player AS top_score,
    max(distance) OVER player AS top_distance,
    max(style)    OVER player AS top_style
  FROM public.advent_ski_runs
  WHERE finished_at IS NOT NULL
  WINDOW player AS (PARTITION BY year, user_id)
)
SELECT
  year,
  user_id,
  max(top_score)                                          AS best_score,
  min(finished_at) FILTER (WHERE score = top_score)       AS score_at,
  max(top_distance)                                       AS best_distance,
  min(finished_at) FILTER (WHERE distance = top_distance) AS distance_at,
  max(top_style)                                          AS best_style,
  min(finished_at) FILTER (WHERE style = top_style)       AS style_at,
  count(*)::integer                                       AS runs
FROM runs
GROUP BY year, user_id;

REVOKE ALL ON public.advent_ski_bests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.advent_ski_bests TO service_role;

CREATE INDEX IF NOT EXISTS advent_ski_runs_player_idx
  ON public.advent_ski_runs (year, user_id) WHERE finished_at IS NOT NULL;

COMMIT;
