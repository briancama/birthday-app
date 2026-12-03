// Swap any ski game sprite for a PNG. Add an entry, reload the page, done.
//
//   "pine": "/images/advent/ski/pine.png",
//   "pine-big": { src: "/images/advent/ski/big-tree.png", scale: 0.5 },
//
// - Draw size = the PNG's own pixel size (× scale), then the game's whole-number zoom.
//   Keep art at 1× pixels (built-in sizes below) or set `scale` to shrink it.
// - Anchor is bottom-center: the bottom row of the PNG sits on the snow.
// - Hitboxes come from the PNG size (65% of the width, a thin strip at the base),
//   so trim transparent padding off the edges.
// - Turn frames mirror both ways: a PNG for skier-r1/r2/r3 is flipped for the left
//   turn (and skier-l1/l2/l3 for the right), unless both sides have their own PNG.
//   Same for skier-trick-right / skier-trick-left (the spin's side views).
// - A missing file or unknown name falls back to the built-in art with a console warning.
// - Put files in a folder the server already serves (e.g. /images/advent/ski/).
//
// Sprite names (built-in size w×h):
//   Skier, heading 0 = straight downhill
//     skier-0 (11×18)            straight down
//     skier-l1 / skier-r1 (14×18) diagonal left / right
//     skier-l2 / skier-r2 (16×15) hard turn left / right
//     skier-l3 / skier-r3 (14×17) stopped sideways left / right
//     skier-air (13×15)          airborne, pointing downhill
//     skier-trick-flip (11×18), skier-trick-tuck (9×11)
//                                 flip steps (↑ or swipe up in the air): upright →
//                                 flip → tuck → upright; ↓ steps backward
//     skier-hold (13×16)          held pose while Space / Jump is held in the air
//     skier-trick-spread (13×16)  not used by the game right now
//     skier-trick-right (12×14), skier-trick-back (11×15), skier-trick-left (12×14)
//                                 spin quarter turns (← in the air): front → right →
//                                 back → left → front; → turns the other way.
//                                 skier-trick-left is skier-trick-right flipped unless set
//     skier-ouch (16×13)         first moment of any crash (OUCH_TIME)
//     skier-crash (16×12)        down after any crash (hit or bad landing); holds until
//                                 the player steers or presses ↓
//   Yeti
//     monster-run-1, -2, -3 (18×20)  chase, cycled in that order (YETI_RUN_FRAMES)
//     monster-grab (18×20)       catches the skier
//     monster-chew-1, -2, -3 (18×19) eating, once each in that order (EAT_CHEW_FRAMES)
//     monster-chew-4, -5 (18×19) cleaning his teeth, back and forth until game over
//                                 (EAT_CLEAN_FRAMES)
//     monster-cheer (18×19)      not used by the game right now
//   Slope
//     pine (16×15), pine-1 (20×19), pine-big (26×29), tree-dead (14×16)
//                                 trees (need air to clear; pine-1 is a medium height)
//     rock (14×6), stump (10×6)  low: a flat-ground jump clears them
//     mogul (18×4)               small bump, gives a little air
//     ramp (20×7)                big air for tricks
export const SPRITE_FILES = {
  // Uncomment a line and point it at your PNG.
  // Skier
  "skier-0": "/images/advent/sprites/skier.png",
  "skier-r1": "/images/advent/sprites/skier-left.png",
  "skier-r2": "/images/advent/sprites/skier-side.png",
  "skier-r3": "/images/advent/sprites/char-09.png",
  // "skier-r1": "/images/advent/ski/FILE.png", // optional: mirrors skier-l1 if left out
  // "skier-r2": "/images/advent/ski/FILE.png", // optional: mirrors skier-l2
  // "skier-r3": "/images/advent/ski/FILE.png", // optional: mirrors skier-l3
  "skier-air": "/images/advent/sprites/char-03.png",
  "skier-hold": "/images/advent/sprites/skier-hold-new.png",
  "skier-trick-spread": "/images/advent/sprites/char-03.png",
  "skier-trick-flip": "/images/advent/sprites/char-04.png",
  "skier-trick-tuck": "/images/advent/sprites/char-10.png",
  "skier-trick-right": "/images/advent/sprites/char-11.png",
  "skier-trick-back": "/images/advent/sprites/char-01.png",
  "skier-ouch": "/images/advent/sprites/char-44.png",
  "skier-crash": "/images/advent/sprites/char-15.png",
  // Yeti
  "monster-run-1": "/images/advent/sprites/char-22.png",
  "monster-run-2": "/images/advent/sprites/yeti.png",
  "monster-run-3": "/images/advent/sprites/char-23.png",
  "monster-grab": "/images/advent/sprites/char-18.png",
  "monster-chew-1": "/images/advent/sprites/char-19.png",
  "monster-chew-2": "/images/advent/sprites/char-20.png",
  "monster-chew-3": "/images/advent/sprites/char-21.png",
  "monster-chew-4": "/images/advent/sprites/yeti-run-1.png",
  "monster-chew-5": "/images/advent/sprites/yeti-run-2.png",
  "monster-cheer": "/images/advent/sprites/yeti-cheer.png",
  // Slope
  pine: "/images/advent/sprites/tree.png",
  "pine-1": "/images/advent/sprites/tree-2.png",
  "pine-big": "/images/advent/sprites/tree-big.png",
  "tree-dead": "/images/advent/sprites/tree-dead.png",
  rock: "/images/advent/sprites/rock.png",
  stump: "/images/advent/sprites/stump.png",
  mogul: "/images/advent/sprites/mogul.png",
  ramp: "/images/advent/sprites/obj-14.png",
};
