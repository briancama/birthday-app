-- ============================================================
-- Yeti, Set, Go 2026: season achievements + results.
--
-- Keys are advent_2026_<suffix>; the list mirrors ACHIEVEMENTS in js/constants/advent.js
-- (names, points, art). Keep the two in sync.
--
--   On every check-in save (routes/api-advent.js awardPlayerAchievements):
--     gates_12     Halfway Down            12 gates cleared, 2 pts, off profile
--     gates_24     Full Run                all 24 gates, 6 pts
--     on_time_12   Fresh Tracks            12 gates cleared the same day they opened, 2 pts, off profile
--     all_tracks   Santa, Reindeer & Elf   exercises checked off from all 3 tracks, 2 pts, off profile
--     meditated    Inner Yeti              both rest-day meditations finished, 2 pts, off profile
--   From the slope page (POST /api/advent/:year/yeti-catches):
--     yeti_spotter Yeti Spotter            caught the peeking Yeti 24 times, 3 pts
--   By the admin Close action only (POST /api/advent/:year/close):
--     escaped      We Escaped the Yeti     crew hit the group target; everyone who cleared a gate, 3 pts
--     ski_gold/silver/bronze               Yeti, Set, Ski overall-score podium, 5/3/2 pts (dense rank)
--
-- Run BEFORE closing: Close refuses to run if any row is missing. Safe to re-run.
-- Next year: copy with the new year (and new art if you like).
-- Date: 2026-12-24
-- ============================================================

BEGIN;

INSERT INTO public.achievements
  (key, name, description, points, metadata, is_visitor_eligible, show_on_profile, image_url)
VALUES
  (
    'advent_2026_gates_12',
    'Halfway Down',
    'Cleared 12 gates of the advent run.',
    2,
    '{"trigger":"advent:checkin","year":2026,"type":"gates","tier":12,"hint":"Clear 12 gates in the December advent calendar."}'::jsonb,
    true,
    false,
    '/images/advent/awards/halfway.svg'
  ),
  (
    'advent_2026_gates_24',
    'Full Run',
    'Cleared every gate from Dec 1 to Christmas Eve.',
    6,
    '{"trigger":"advent:checkin","year":2026,"type":"gates","tier":24,"hint":"Clear all 24 gates in the December advent calendar."}'::jsonb,
    true,
    true,
    '/images/advent/awards/full-run.svg'
  ),
  (
    'advent_2026_on_time_12',
    'Fresh Tracks',
    'Cleared 12 gates on the same day they opened, no catching up.',
    2,
    '{"trigger":"advent:checkin","year":2026,"type":"on_time","tier":12,"hint":"Clear 12 advent gates on the day they open, instead of catching up later."}'::jsonb,
    true,
    false,
    '/images/advent/awards/fresh-tracks.svg'
  ),
  (
    'advent_2026_all_tracks',
    'Santa, Reindeer & Elf',
    'Checked off exercises from all three advent tracks.',
    2,
    '{"trigger":"advent:checkin","year":2026,"type":"all_tracks","hint":"Do an exercise from every track in the December advent calendar."}'::jsonb,
    true,
    false,
    '/images/advent/awards/all-tracks.svg'
  ),
  (
    'advent_2026_meditated',
    'Inner Yeti',
    'Finished every guided meditation on the advent rest days.',
    2,
    '{"trigger":"advent:checkin","year":2026,"type":"meditated","hint":"Listen to both rest-day meditations in the December advent calendar."}'::jsonb,
    true,
    false,
    '/images/advent/awards/inner-yeti.svg'
  ),
  (
    'advent_2026_yeti_spotter',
    'Yeti Spotter',
    'Caught the Yeti peeking 24 times.',
    3,
    '{"trigger":"advent:catch","year":2026,"type":"yeti_spotter","tier":24,"hint":"Something keeps peeking in from the edge of the advent calendar."}'::jsonb,
    true,
    true,
    '/images/advent/awards/yeti-spotter.svg'
  ),
  (
    'advent_2026_escaped',
    'We Escaped the Yeti',
    'Part of the crew that reached the bottom of the mountain.',
    3,
    '{"trigger":"advent:close","year":2026,"type":"escaped","hint":"Help the advent crew reach its group goal."}'::jsonb,
    true,
    true,
    '/images/advent/awards/escaped.svg'
  ),
  (
    'advent_2026_ski_gold',
    'Yeti, Set, Ski: 1st place',
    'Top overall score in the Yeti, Set, Ski game.',
    5,
    '{"trigger":"advent:close","year":2026,"type":"ski","place":1,"hint":"Top the Yeti, Set, Ski overall score board."}'::jsonb,
    true,
    true,
    '/images/advent/awards/ski-gold.svg'
  ),
  (
    'advent_2026_ski_silver',
    'Yeti, Set, Ski: 2nd place',
    'Second best overall score in the Yeti, Set, Ski game.',
    3,
    '{"trigger":"advent:close","year":2026,"type":"ski","place":2,"hint":"Finish second on the Yeti, Set, Ski overall score board."}'::jsonb,
    true,
    true,
    '/images/advent/awards/ski-silver.svg'
  ),
  (
    'advent_2026_ski_bronze',
    'Yeti, Set, Ski: 3rd place',
    'Third best overall score in the Yeti, Set, Ski game.',
    2,
    '{"trigger":"advent:close","year":2026,"type":"ski","place":3,"hint":"Finish third on the Yeti, Set, Ski overall score board."}'::jsonb,
    true,
    true,
    '/images/advent/awards/ski-bronze.svg'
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

-- The sign-up badge gets matching pixel art too
UPDATE public.achievements
SET image_url = '/images/advent/awards/signed-up.svg'
WHERE key = 'advent_2026_signed_up';

-- Who closed the season (Walktober has the same column)
ALTER TABLE public.advent_seasons
  ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.users(id);

COMMIT;
