// input.js — keyboard + mouse input. Keys are tracked as a live set so the
// game can read "held" state each frame; buttons are plain DOM clicks.

export class Input {
  constructor() {
    this.keys = new Set();
    this.onKeyDown = null; // (code) => void — for one-shot actions (R, P, M)
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.keys.add(e.code);
        if (this.onKeyDown) this.onKeyDown(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  get down() { return this.keys.has('ArrowDown') || this.keys.has('KeyS'); }
  get up() { return this.keys.has('ArrowUp') || this.keys.has('KeyW'); }
  get left() { return this.keys.has('ArrowLeft') || this.keys.has('KeyA'); }
  get right() { return this.keys.has('ArrowRight') || this.keys.has('KeyD'); }
  get handbrake() { return this.keys.has('Space'); }

  driveInput() {
    return {
      throttle: this.up ? 1 : 0,
      brake: this.down ? 1 : 0,
      steer: (this.left ? -1 : 0) + (this.right ? 1 : 0),
      handbrake: this.handbrake,
    };
  }
}

// Wire a DOM button by id to a click handler.
export function bindButton(id, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', fn);
}
