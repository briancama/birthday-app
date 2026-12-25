-- ============================================================
-- Yeti, Set, Go 2026: Most Gates medals (5 / 3 / 2 pts)
--
-- Ranked on gates cleared (advent_checkins per player); ties share a place and the next place
-- is skipped (two 1sts → no 2nd), the same rule as the ski podium. Awarded by the admin Close
-- action (routes/api-advent.js). Mirrors the gates_gold/silver/bronze entries in ACHIEVEMENTS
-- (js/constants/advent.js); keep them in sync.
--
-- Run BEFORE closing (Close refuses if any catalog row is missing). Safe to re-run; if the
-- season was already closed, re-running Close awards just these. Requires
-- sql/2026_12_24_advent_achievements.sql. Next year: copy with the new year.
-- Date: 2026-12-25
-- ============================================================

BEGIN;

INSERT INTO public.achievements
  (key, name, description, points, metadata, is_visitor_eligible, show_on_profile, image_url)
VALUES
  (
    'advent_2026_gates_gold',
    'Most Gates: 1st place',
    'Cleared the most gates of the advent run.',
    5,
    '{"trigger":"advent:close","year":2026,"type":"gates_place","place":1,"hint":"Clear more advent gates than anyone else."}'::jsonb,
    true,
    true,
    '/images/advent/awards/gates-gold.svg'
  ),
  (
    'advent_2026_gates_silver',
    'Most Gates: 2nd place',
    'Cleared the second most gates of the advent run.',
    3,
    '{"trigger":"advent:close","year":2026,"type":"gates_place","place":2,"hint":"Finish second for advent gates cleared."}'::jsonb,
    true,
    true,
    '/images/advent/awards/gates-silver.svg'
  ),
  (
    'advent_2026_gates_bronze',
    'Most Gates: 3rd place',
    'Cleared the third most gates of the advent run.',
    2,
    '{"trigger":"advent:close","year":2026,"type":"gates_place","place":3,"hint":"Finish third for advent gates cleared."}'::jsonb,
    true,
    true,
    '/images/advent/awards/gates-bronze.svg'
  )
ON CONFLICT (key) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  points = EXCLUDED.points,
  metadata = COALESCE(achievements.metadata, '{}'::jsonb) || EXCLUDED.metadata,
  is_visitor_eligible = EXCLUDED.is_visitor_eligible,
  show_on_profile = EXCLUDED.show_on_profile,
  image_url = EXCLUDED.image_url;

COMMIT;
