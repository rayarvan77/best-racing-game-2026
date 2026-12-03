// input.js — keyboard and on-screen pedals. Arrow keys or WASD drive;
// Space is the handbrake, R puts the car back on the road, M mutes, P
// pauses. The pedals are buttons, so the game also plays with a mouse.

export function createInput() {
  const keys = new Set();
  const state = {
    up: false,
    down: false,
    left: false,
    right: false,
    handbrake: false,
  };

  function refresh() {
    state.up = keys.has('ArrowUp') || keys.has('KeyW') || state.pedalUp;
    state.down = keys.has('ArrowDown') || keys.has('KeyS') || state.pedalDown;
    state.left = keys.has('ArrowLeft') || keys.has('KeyA') || state.pedalLeft;
    state.right = keys.has('ArrowRight') || keys.has('KeyD') || state.pedalRight;
    state.handbrake = keys.has('Space') || state.pedalBrake;
  }

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    refresh();
    if (typeof state.onKey === 'function') state.onKey(e.code);
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    refresh();
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Pedals: press-and-hold buttons for mouse players.
  for (const [id, field] of [
    ['pedal-up', 'pedalUp'],
    ['pedal-down', 'pedalDown'],
    ['pedal-left', 'pedalLeft'],
    ['pedal-right', 'pedalRight'],
    ['pedal-brake', 'pedalBrake'],
  ]) {
    const el = document.getElementById(id);
    if (!el) continue;
    state[field] = false;
    const press = (e) => {
      e.preventDefault();
      state[field] = true;
      refresh();
    };
    const release = () => {
      state[field] = false;
      refresh();
    };
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointerleave', release);
    el.addEventListener('pointercancel', release);
  }

  return state;
}

/** The shape the physics step consumes, from the live input state. */
export function readInput(state) {
  return {
    throttle: state.up ? 1 : 0,
    brake: state.down ? 1 : 0,
    steer: (state.left ? -1 : 0) + (state.right ? 1 : 0),
    handbrake: !!state.handbrake,
  };
}
