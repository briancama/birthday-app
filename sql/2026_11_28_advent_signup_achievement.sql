-- Yeti, Set, Go 2026: awarded once when a player signs up (PUT /api/advent/:year/me).
-- Key format comes from signupAchievementKey() in js/constants/advent.js. New year = copy with the new year.

BEGIN;

INSERT INTO achievements (key, name, description, points, metadata, is_visitor_eligible, image_url)
VALUES (
  'advent_2026_signed_up',
  'Yeti, Set, Go',
  'Signed up for the 2026 advent calendar',
  2,
  '{"hint": "Sign up for the December advent calendar."}'::jsonb,
  true,
  '/images/advent/sprites/skier-arms-up.png'
)
ON CONFLICT (key) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  points = EXCLUDED.points,
  metadata = COALESCE(achievements.metadata, '{}'::jsonb) || EXCLUDED.metadata,
  is_visitor_eligible = EXCLUDED.is_visitor_eligible,
  image_url = EXCLUDED.image_url;

COMMIT;
