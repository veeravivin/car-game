/**
 * InputManager - Unified keyboard, touch, and gamepad input
 * Normalizes all inputs into a consistent axis/button API
 */
export class InputManager {
  constructor() {
    this.keys = {};
    this.prevKeys = {};
    this.touch = { steering: 0, throttle: 0, brake: 0, handbrake: false, nitro: false, drift: false };
    this._setupKeyboard();
    this._setupTouch();
  }

  _setupKeyboard() {
    // Listen on both document and window for maximum capture
    const onDown = (e) => {
      this.keys[e.code] = true;
      this.keys[e.key.toLowerCase()] = true;
      // Prevent browser shortcuts during gameplay
      if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onUp = (e) => {
      this.keys[e.code] = false;
      this.keys[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onDown);
    document.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    document.addEventListener('keyup', onUp);

    // Auto-focus the canvas on any click so keys are captured
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      document.addEventListener('click', () => canvas.focus(), { once: false });
      // Focus immediately
      setTimeout(() => canvas.focus(), 100);
    }
  }

  _setupTouch() {
    // Mobile touch controls will be built into the HUD
    // This just provides the interface for HUD to write into
  }

  /** Call once per frame before reading any inputs */
  update() {
    // Deep snapshot — NOT a reference copy
    this.prevKeys = { ...this.keys };
  }

  /** Immediately clear a key's pressed state (prevents double-fire after mode switches) */
  clearKey(code) {
    this.prevKeys[code] = true;
    if (code) this.prevKeys[code.toLowerCase?.()] = true;
  }

  isDown(code) {
    return !!(this.keys[code] || this.keys[code?.toLowerCase?.()]);
  }

  isPressed(code) {
    return !!(this.keys[code]) && !this.prevKeys[code];
  }

  isReleased(code) {
    return !this.keys[code] && !!this.prevKeys[code];
  }

  // --- Normalized inputs ---

  get throttle() {
    return (this.isDown('KeyW') || this.isDown('ArrowUp')) ? 1 : this.touch.throttle;
  }

  get brake() {
    return (this.isDown('KeyS') || this.isDown('ArrowDown')) ? 1 : this.touch.brake;
  }

  get steerLeft() {
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) return 1;
    return this.touch.steering < 0 ? -this.touch.steering : 0;
  }

  get steerRight() {
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) return 1;
    return this.touch.steering > 0 ? this.touch.steering : 0;
  }

  get steerAxis() {
    let axis = this.steerRight - this.steerLeft;
    return axis;
  }

  get handbrake() {
    return this.isDown('Space') || this.touch.handbrake;
  }

  get drift() {
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight') || this.touch.drift;
  }

  get nitro() {
    return this.isDown('ControlLeft') || this.isDown('ControlRight') || this.touch.nitro;
  }

  get changeCamera() {
    return this.isPressed('KeyC');
  }

  get toggleGarage() {
    return this.isPressed('KeyG');
  }

  get toggleMap() {
    return this.isPressed('KeyM');
  }

  get horn() {
    return this.isPressed('KeyH');
  }

  get pause() {
    return this.isPressed('Escape');
  }

  get headlights() {
    return this.isPressed('KeyL');
  }

  get manualGearUp() {
    return this.isPressed('ShiftRight') && !this.drift;
  }

  get manualGearDown() {
    return this.isPressed('ControlRight') && !this.nitro;
  }
}
