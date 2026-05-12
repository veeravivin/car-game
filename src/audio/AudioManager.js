/**
 * AudioManager - Layered Web Audio API engine
 * Implements: idle/rev sounds, tire skid, wind, crash, nitro, rain ambience
 * All audio reacts dynamically to RPM, speed, drift state, nitro
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxVolume = 0.8;
    this.engineVolume = 0.9;

    // Node references
    this._engineOsc = null;
    this._engineGain = null;
    this._engineFilter = null;
    this._turboOsc = null;
    this._turboGain = null;
    this._skidOsc = null;
    this._skidGain = null;
    this._windGain = null;
    this._windOsc = null;
    this._rainGain = null;
    this._ambienceGain = null;

    this._ready = false;
    this._initOnUserGesture();
  }

  _initOnUserGesture() {
    const init = () => {
      if (this._ready) return;
      this._createContext();
      document.removeEventListener('keydown', init);
      document.removeEventListener('click', init);
      document.removeEventListener('touchstart', init);
    };
    document.addEventListener('keydown', init, { once: false });
    document.addEventListener('click', init, { once: false });
    document.addEventListener('touchstart', init, { once: false });
  }

  _createContext() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;
      this.masterGain.connect(this.ctx.destination);

      this._buildEngine();
      this._buildTurbo();
      this._buildSkid();
      this._buildWind();
      this._buildAmbience();

      this._ready = true;
      console.log('[AudioManager] Web Audio initialized');
    } catch (e) {
      console.warn('[AudioManager] Audio init failed:', e);
    }
  }

  _createOsc(type, freq, detune = 0) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    osc.start();
    return osc;
  }

  _createGain(value = 0) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  _buildEngine() {
    // Layered engine: base saw + harmonic sine
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    filter.Q.value = 2;

    const dist = this.ctx.createWaveShaper();
    dist.curve = this._makeDistCurve(120);
    dist.oversample = '2x';

    const osc1 = this._createOsc('sawtooth', 55);
    const osc2 = this._createOsc('sawtooth', 55, -12);
    const osc3 = this._createOsc('square', 110, 5);

    const g = this._createGain(0);
    const g2 = this._createGain(0.3);
    const g3 = this._createGain(0.15);

    osc1.connect(g); osc1.connect(dist);
    osc2.connect(g2);
    osc3.connect(g3);
    dist.connect(filter);
    filter.connect(g);
    g2.connect(g);
    g3.connect(g);
    g.connect(this.masterGain);

    this._engineOsc = osc1;
    this._engineOsc2 = osc2;
    this._engineOsc3 = osc3;
    this._engineGain = g;
    this._engineFilter = filter;
    this._engineDist = dist;
  }

  _makeDistCurve(amount) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  _buildTurbo() {
    const osc = this._createOsc('sine', 300);
    const g = this._createGain(0);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 800;
    filter.Q.value = 5;
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    this._turboOsc = osc;
    this._turboGain = g;
  }

  _buildSkid() {
    // White noise for tire skid
    const bufSize = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    filter.Q.value = 1.5;

    const g = this._createGain(0);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    this._skidGain = g;
    this._skidFilter = filter;
  }

  _buildWind() {
    // White noise → lowpass for wind rush
    const bufSize = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;

    const g = this._createGain(0);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    this._windGain = g;
    this._windFilter = filter;
  }

  _buildAmbience() {
    // City hum
    const osc = this._createOsc('sine', 60);
    const g = this._createGain(0.03);
    osc.connect(g);
    g.connect(this.masterGain);
    this._ambienceGain = g;

    // Rain (created on demand)
    this._rainGain = null;
  }

  /**
   * Update all audio — call every frame
   * @param {VehiclePhysics} physics
   * @param {Object} world - {isRaining, dayPhase}
   */
  update(physics, world = {}) {
    if (!this._ready) return;

    const { rpm, speedKmh, isDrifting, driftFactor, isNitroActive, throttleInput, fuel } = physics;
    const t = this.ctx.currentTime;
    const SMOOTH = 0.05; // ramp time (seconds)

    // Engine frequency maps RPM to pitch
    const engineFreq = 30 + (rpm / 14000) * 240;
    this._engineOsc.frequency.setTargetAtTime(engineFreq, t, SMOOTH);
    this._engineOsc2.frequency.setTargetAtTime(engineFreq * 0.99, t, SMOOTH);
    this._engineOsc3.frequency.setTargetAtTime(engineFreq * 2.01, t, SMOOTH);

    // Engine filter opens on high RPM / throttle
    const filterFreq = 400 + (rpm / 14000) * 4000 + throttleInput * 2000;
    this._engineFilter.frequency.setTargetAtTime(Math.min(filterFreq, 8000), t, SMOOTH);

    // Engine volume
    const vol = fuel > 0 ? (0.08 + (throttleInput * 0.18) + (speedKmh / 300) * 0.08) : 0;
    this._engineGain.gain.setTargetAtTime(Math.min(vol * this.engineVolume, 0.4), t, SMOOTH);

    // Turbo spool
    if (isNitroActive) {
      const turboFreq = 200 + (rpm / 14000) * 1200;
      this._turboOsc.frequency.setTargetAtTime(turboFreq, t, 0.1);
      this._turboGain.gain.setTargetAtTime(0.12, t, 0.1);
    } else {
      this._turboGain.gain.setTargetAtTime(0, t, 0.3);
    }

    // Tire skid
    const skidVol = isDrifting ? driftFactor * 0.18 : 0;
    this._skidGain.gain.setTargetAtTime(skidVol * this.sfxVolume, t, 0.05);
    this._skidFilter.frequency.setTargetAtTime(300 + driftFactor * 800, t, 0.05);

    // Wind
    const windVol = (speedKmh / 300) * 0.12;
    this._windGain.gain.setTargetAtTime(windVol * this.sfxVolume, t, 0.1);
    this._windFilter.frequency.setTargetAtTime(200 + speedKmh * 4, t, 0.1);

    // Rain ambience
    if (world.isRaining) {
      if (!this._rainGain) this._startRain();
      this._rainGain.gain.setTargetAtTime(0.08 * this.sfxVolume, t, 0.5);
    } else if (this._rainGain) {
      this._rainGain.gain.setTargetAtTime(0, t, 1.0);
    }
  }

  _startRain() {
    const bufSize = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const g = this._createGain(0);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    this._rainGain = g;
  }

  /** Play a one-shot impact sound */
  playCollision(intensity = 0.5) {
    if (!this._ready) return;
    const osc = this._createOsc('sawtooth', 80);
    const g = this._createGain(intensity * 0.4 * this.sfxVolume);
    osc.connect(g);
    g.connect(this.masterGain);
    const t = this.ctx.currentTime;
    osc.frequency.setTargetAtTime(40, t + 0.01, 0.05);
    g.gain.setTargetAtTime(0, t + 0.05, 0.05);
    osc.stop(t + 0.3);
  }

  /** Play horn */
  playHorn() {
    if (!this._ready) return;
    const osc = this._createOsc('square', 440);
    const osc2 = this._createOsc('square', 550);
    const g = this._createGain(0.12 * this.sfxVolume);
    osc.connect(g); osc2.connect(g);
    g.connect(this.masterGain);
    const t = this.ctx.currentTime;
    g.gain.setTargetAtTime(0, t + 0.5, 0.1);
    osc.stop(t + 0.8);
    osc2.stop(t + 0.8);
  }

  setVolume(sfx, engine) {
    this.sfxVolume = sfx;
    this.engineVolume = engine;
  }
}
