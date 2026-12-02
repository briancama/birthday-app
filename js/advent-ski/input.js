// Keyboard + Pointer Events → game actions. Holds no game state; the page decides
// what each action does. Actions: left, right, straight, up, jump, jump-release, pause,
// flip-fwd / flip-back (vertical swipe on the slope), heading (value -2..2, from where
// the finger/mouse is relative to the skier).

const KEY_ACTIONS = {
  ArrowLeft: "left",
  a: "left",
  ArrowRight: "right",
  d: "right",
  ArrowDown: "straight",
  s: "straight",
  ArrowUp: "up",
  w: "up",
  " ": "jump",
  Escape: "pause",
  p: "pause",
};
const REPEATS = new Set(["left", "right"]);
const REPEAT_MS = 150;
// Pointer zones as a fraction of half the stage width from the skier (who is centered).
// Exported so the touch zone overlay on the page draws the same bands.
export const STRAIGHT_ZONE = 0.14;
export const DIAGONAL_ZONE = 0.5;
// A drag this far up/down (CSS px) is one flip step; keep dragging for more
const SWIPE_PX = 28;

export function createInput({ stage, canvas, buttons, onAction, isEnabled }) {
  const held = new Map(); // key -> interval id
  let pointerId = null;
  let lastHeading = null;
  let swipeY = 0;
  let swiped = false;
  let jumpHeld = false;

  const actionFor = (e) => KEY_ACTIONS[e.key.length === 1 ? e.key.toLowerCase() : e.key];

  const pressJump = () => {
    jumpHeld = true;
    onAction("jump");
  };
  // Always delivered, even if a dialog opened mid-hold, so the hold can't get stuck
  const releaseJump = () => {
    if (!jumpHeld) return;
    jumpHeld = false;
    onAction("jump-release");
  };

  const onKeyDown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const action = actionFor(e);
    if (!action || !isEnabled()) return;
    e.preventDefault();
    if (e.repeat) return;
    if (action === "jump") {
      pressJump();
      return;
    }
    onAction(action);
    if (REPEATS.has(action) && !held.has(e.key)) {
      held.set(
        e.key,
        setInterval(() => isEnabled() && onAction(action), REPEAT_MS)
      );
    }
  };
  const onKeyUp = (e) => {
    clearInterval(held.get(e.key));
    held.delete(e.key);
    const action = actionFor(e);
    if (action === "jump") releaseJump();
    // Stop the browser from "clicking" a focused button with the jump key
    if (action && isEnabled()) e.preventDefault();
  };
  const releaseKeys = () => {
    held.forEach((id) => clearInterval(id));
    held.clear();
    pointerId = null;
    releaseJump();
  };

  const aim = (e) => {
    const rect = canvas.getBoundingClientRect();
    const frac = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const turn = Math.abs(frac) < STRAIGHT_ZONE ? 0 : Math.abs(frac) < DIAGONAL_ZONE ? 1 : 2;
    const heading = Math.sign(frac) * turn || 0;
    if (heading === lastHeading) return;
    lastHeading = heading;
    onAction("heading", heading);
  };
  const onPointerDown = (e) => {
    if (!isEnabled() || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone (lifted mid-dispatch); steering still works without capture
    }
    pointerId = e.pointerId;
    lastHeading = null;
    swipeY = e.clientY;
    swiped = false;
    stage.focus({ preventScroll: true });
    aim(e);
  };
  // Vertical drags are flip steps; once a press has swiped it stops steering
  const onPointerMove = (e) => {
    if (e.pointerId !== pointerId || !isEnabled()) return;
    const dy = e.clientY - swipeY;
    if (Math.abs(dy) >= SWIPE_PX) {
      swiped = true;
      swipeY = e.clientY;
      onAction(dy < 0 ? "flip-fwd" : "flip-back");
      return;
    }
    if (!swiped) aim(e);
  };
  const onPointerEnd = (e) => {
    if (e.pointerId === pointerId) pointerId = null;
  };

  // Corner buttons react on press (no click delay); keyboard activation still works.
  // Jump is held: press starts it, lifting the finger/mouse (or losing it) releases.
  const buttonHandlers = Object.entries(buttons).map(([action, button]) => {
    const isJump = action === "jump";
    const press = (e) => {
      if (e.type === "pointerdown") {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        if (isJump) {
          try {
            button.setPointerCapture(e.pointerId);
          } catch {
            // Already lifted; release below still fires
          }
          pressJump();
          return;
        }
      } else if (e.detail !== 0) {
        return;
      } else if (isJump) {
        // Keyboard activation of the button: a tap, not a hold
        pressJump();
        releaseJump();
        return;
      }
      onAction(action);
    };
    const lift = () => isJump && releaseJump();
    button.addEventListener("pointerdown", press);
    button.addEventListener("click", press);
    button.addEventListener("pointerup", lift);
    button.addEventListener("pointercancel", lift);
    button.addEventListener("lostpointercapture", lift);
    return () => {
      button.removeEventListener("pointerdown", press);
      button.removeEventListener("click", press);
      button.removeEventListener("pointerup", lift);
      button.removeEventListener("pointercancel", lift);
      button.removeEventListener("lostpointercapture", lift);
    };
  });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", releaseKeys);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  // Long-press menus on the canvas would interrupt steering
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener("contextmenu", noMenu);

  return {
    release: releaseKeys,
    cleanup() {
      releaseKeys();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseKeys);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerEnd);
      canvas.removeEventListener("pointercancel", onPointerEnd);
      canvas.removeEventListener("contextmenu", noMenu);
      buttonHandlers.forEach((off) => off());
    },
  };
}
