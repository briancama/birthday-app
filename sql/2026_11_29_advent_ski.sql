-- ============================================================
-- Yeti, Set, Go ski game (/advent/ski): per-season personal bests + run tokens
--
-- advent_ski_runs    one row per started run (server clock starts it); finishing
--                    it is the only way a score is recorded
-- advent_ski_scores  one row per player per season: best run + run count
--
-- RLS is on with no policies, like the other advent tables: every read/write goes
-- through routes/api-advent.js with the service role and the signed user_id cookie.
-- advent_ski_finish_run() validates plausibility against the server-measured run
-- time and only replaces a best with a strictly higher score.
--
-- Plausibility limits mirror js/advent-ski/engine.js (keep them aligned):
--   distance  <= 45 m/s * (elapsed + 5 s)      top speed 37.5 m/s, ramp air +15%
--   style     <= 150 pts/s * elapsed + 400     a 720 off a ramp is 325
--   run time  <= 60 minutes
-- Date: 2026-11-29
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.advent_ski_runs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year         integer NOT NULL REFERENCES public.advent_seasons(year) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  distance     integer CHECK (distance >= 0),
  style        integer CHECK (style >= 0),
  score        integer CHECK (score >= 0)
);

CREATE INDEX IF NOT EXISTS advent_ski_runs_open_idx
  ON public.advent_ski_runs (user_id) WHERE finished_at IS NULL;

CREATE TABLE IF NOT EXISTS public.advent_ski_scores (
  year           integer NOT NULL REFERENCES public.advent_seasons(year) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  best_score     integer NOT NULL CHECK (best_score >= 0),
  best_distance  integer NOT NULL CHECK (best_distance >= 0),
  best_style     integer NOT NULL CHECK (best_style >= 0),
  best_at        timestamptz NOT NULL DEFAULT now(),
  runs           integer NOT NULL DEFAULT 1 CHECK (runs >= 1),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, user_id)
);

CREATE INDEX IF NOT EXISTS advent_ski_scores_board_idx
  ON public.advent_ski_scores (year, best_score DESC);

ALTER TABLE public.advent_ski_runs   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advent_ski_scores ENABLE ROW LEVEL SECURITY;

-- Returns { error } or { score, distance, style, previous_best, best, is_new_best }.
CREATE OR REPLACE FUNCTION public.advent_ski_finish_run(
  p_run_id   uuid,
  p_user_id  uuid,
  p_distance integer,
  p_style    integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run      public.advent_ski_runs%ROWTYPE;
  v_elapsed  numeric;
  v_score    integer;
  v_prev     integer;
  v_best     integer;
BEGIN
  SELECT * INTO v_run
    FROM public.advent_ski_runs
   WHERE id = p_run_id AND user_id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'run_not_found');
  END IF;
  IF v_run.finished_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'run_already_finished');
  END IF;

  v_elapsed := extract(epoch FROM now() - v_run.started_at);
  IF v_elapsed > 3600 THEN
    RETURN jsonb_build_object('error', 'run_too_long');
  END IF;
  IF p_distance IS NULL OR p_style IS NULL OR p_distance < 0 OR p_style < 0
     OR p_distance > 45 * (v_elapsed + 5)
     OR p_style > 150 * v_elapsed + 400 THEN
    RETURN jsonb_build_object('error', 'implausible');
  END IF;

  v_score := p_distance + p_style;

  UPDATE public.advent_ski_runs
     SET finished_at = now(), distance = p_distance, style = p_style, score = v_score
   WHERE id = p_run_id;

  -- Lock the player's row (if any) so concurrent finishes can't both "win"
  SELECT best_score INTO v_prev
    FROM public.advent_ski_scores
   WHERE year = v_run.year AND user_id = p_user_id
   FOR UPDATE;

  INSERT INTO public.advent_ski_scores AS s
    (year, user_id, best_score, best_distance, best_style, best_at, runs, updated_at)
  VALUES
    (v_run.year, p_user_id, v_score, p_distance, p_style, now(), 1, now())
  ON CONFLICT (year, user_id) DO UPDATE SET
    runs          = s.runs + 1,
    updated_at    = now(),
    best_distance = CASE WHEN excluded.best_score > s.best_score THEN excluded.best_distance ELSE s.best_distance END,
    best_style    = CASE WHEN excluded.best_score > s.best_score THEN excluded.best_style ELSE s.best_style END,
    best_at       = CASE WHEN excluded.best_score > s.best_score THEN excluded.best_at ELSE s.best_at END,
    best_score    = GREATEST(s.best_score, excluded.best_score)
  RETURNING best_score INTO v_best;

  RETURN jsonb_build_object(
    'score', v_score,
    'distance', p_distance,
    'style', p_style,
    'previous_best', v_prev,
    'best', v_best,
    'is_new_best', v_prev IS NULL OR v_score > v_prev
  );
END;
$$;

REVOKE ALL ON FUNCTION public.advent_ski_finish_run(uuid, uuid, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advent_ski_finish_run(uuid, uuid, integer, integer)
  TO service_role;

COMMIT;
