import { MathUtils } from '../utils/MathUtils.js';

/**
 * HUDManager - Modern AAA HUD with animated speedometer, tachometer, minimap,
 * gear indicator, fuel, nitro, damage, drift score, mission UI, notifications
 */
export class HUDManager {
  constructor() {
    this._el = {};
    this._minimapCtx = null;
    this._minimapScale = 1 / 12; // world units → minimap pixels

    // State
    this._notifications = [];
    this._notifTimer = 0;
    this._driftScore = 0;
    this._driftMultiplier = 1;
    this._driftDisplay = 0; // smoothed
    this._speedNeedle = 0;
    this._rpmNeedle = 0;
    this._missionText = '';

    this._build();
  }

  _build() {
    // The HUD is injected into #hud (which already exists in index.html)
    const hud = document.getElementById('hud');
    hud.innerHTML = '';
    hud.innerHTML = this._template();

    // Cache elements
    const ids = [
      'speed-num', 'speed-unit', 'gear-label', 'rpm-num',
      'fuel-bar', 'fuel-num', 'nitro-bar-inner', 'nitro-num',
      'damage-bar', 'damage-num', 'drift-score', 'drift-mult',
      'minimap-canvas', 'controls-hint', 'mission-box', 'mission-text',
      'notif-container', 'speed-needle', 'rpm-needle', 'time-of-day',
      'weather-icon', 'cash-display', 'xp-bar', 'xp-num',
      'neon-speedometer'
    ];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) this._el[id] = el;
    });

    // Minimap
    const mc = this._el['minimap-canvas'];
    if (mc) {
      mc.width = 160;
      mc.height = 160;
      this._minimapCtx = mc.getContext('2d');
    }

    // Mobile touch controls
    this._buildTouchControls();
  }

  _template() {
    return `
    <!-- Speedometer cluster (bottom-right) -->
    <div id="speed-cluster">
      <div id="neon-speedometer">
        <canvas id="speed-needle" width="180" height="180"></canvas>
        <div id="speed-center">
          <div id="speed-num">0</div>
          <div id="speed-unit">KM/H</div>
          <div id="gear-label">N</div>
        </div>
      </div>
      <div id="rpm-gauge">
        <canvas id="rpm-needle" width="120" height="70"></canvas>
        <div id="rpm-num">0</div>
      </div>
    </div>

    <!-- Vehicle Info (bottom-left) -->
    <div id="vehicle-info-panel">
      <div class="info-row">
        <span class="info-lbl">FUEL</span>
        <div class="bar-wrap"><div class="bar-fill fuel-color" id="fuel-bar" style="width:100%"></div></div>
        <span class="info-val" id="fuel-num">100</span>
      </div>
      <div class="info-row">
        <span class="info-lbl">NITRO</span>
        <div class="bar-wrap"><div class="bar-fill nitro-color" id="nitro-bar-inner" style="width:100%"></div></div>
        <span class="info-val" id="nitro-num">100</span>
      </div>
      <div class="info-row">
        <span class="info-lbl">DMG</span>
        <div class="bar-wrap"><div class="bar-fill damage-color" id="damage-bar" style="width:0%"></div></div>
        <span class="info-val" id="damage-num">0</span>
      </div>
    </div>

    <!-- Minimap (top-right) -->
    <div id="minimap-wrap">
      <div id="minimap-label">MAP</div>
      <canvas id="minimap-canvas"></canvas>
    </div>

    <!-- Drift Score (top-center) -->
    <div id="drift-hud">
      <div id="drift-score">0</div>
      <div id="drift-mult">x1</div>
    </div>

    <!-- Top-left: Money + XP + Time -->
    <div id="status-cluster">
      <div id="cash-display">$5000</div>
      <div class="info-row">
        <span class="info-lbl">XP</span>
        <div class="bar-wrap"><div class="bar-fill xp-color" id="xp-bar" style="width:0%"></div></div>
        <span class="info-val" id="xp-num">0</span>
      </div>
      <div id="time-of-day">12:00</div>
      <div id="weather-icon">☀️</div>
    </div>

    <!-- Controls hint (top-left, small) -->
    <div id="controls-hint">
      W/↑ Accel · S/↓ Brake · A/D Steer · Space Handbrake · Shift Drift · Ctrl Nitro · C Camera · G Garage · H Horn · L Lights
    </div>

    <!-- Mission box -->
    <div id="mission-box" style="display:none">
      <div class="mission-title">🎯 MISSION</div>
      <div id="mission-text"></div>
    </div>

    <!-- Notifications -->
    <div id="notif-container"></div>

    <!-- Mobile touch controls (hidden on desktop) -->
    <div id="touch-controls">
      <div id="touch-left">
        <button class="touch-btn" id="touch-steer-left">◀</button>
      </div>
      <div id="touch-center">
        <button class="touch-btn" id="touch-brake">BRAKE</button>
        <button class="touch-btn" id="touch-handbrake">HB</button>
      </div>
      <div id="touch-right">
        <button class="touch-btn" id="touch-steer-right">▶</button>
      </div>
      <div id="touch-accel-wrap">
        <button class="touch-btn" id="touch-accel">GAS</button>
        <button class="touch-btn" id="touch-nitro">NITRO</button>
        <button class="touch-btn" id="touch-drift">DRIFT</button>
      </div>
    </div>
    `;
  }

  _buildTouchControls() {
    const bindings = [
      ['touch-accel', 'throttle'],
      ['touch-brake', 'brake'],
      ['touch-steer-left', 'steerLeft'],
      ['touch-steer-right', 'steerRight'],
      ['touch-handbrake', 'handbrake'],
      ['touch-nitro', 'nitro'],
      ['touch-drift', 'drift'],
    ];
    // Touch controls will write into window._touchInput
    window._touchInput = { throttle: 0, brake: 0, steerLeft: 0, steerRight: 0, handbrake: false, nitro: false, drift: false };
    bindings.forEach(([id, key]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const boolKeys = ['handbrake', 'nitro', 'drift'];
      const isAxis = !boolKeys.includes(key);
      btn.addEventListener('touchstart', (e) => { e.preventDefault(); window._touchInput[key] = isAxis ? 1 : true; }, { passive: false });
      btn.addEventListener('touchend', (e) => { e.preventDefault(); window._touchInput[key] = isAxis ? 0 : false; }, { passive: false });
    });
  }

  /**
   * Update every frame
   * @param {VehiclePhysics} physics
   * @param {Object} world - {timeOfDay, isRaining, money, xp, xpMax, trafficVehicles}
   * @param {number} dt
   */
  update(physics, world, dt) {
    const { speedKmh, rpm, spec, fuel, nitroAmount, damage, isDrifting, driftFactor, gear, isReversing, isNitroActive } = physics;

    // Speed needle (radial canvas gauge)
    this._rpmNeedle = MathUtils.lerp(this._rpmNeedle, speedKmh, 6 * dt);
    this._drawSpeedGauge(this._rpmNeedle, spec.topSpeed * 3.6);

    // Gear
    if (this._el['gear-label']) this._el['gear-label'].textContent = physics.gearLabel;
    if (this._el['speed-num']) this._el['speed-num'].textContent = Math.round(speedKmh);

    // RPM
    const rpmPct = rpm / spec.redlineRPM;
    if (this._el['rpm-num']) this._el['rpm-num'].textContent = Math.round(rpm / 100) * 100;
    this._drawRPMBar(rpmPct);

    // Fuel
    this._setBar('fuel-bar', fuel);
    if (this._el['fuel-num']) this._el['fuel-num'].textContent = Math.round(fuel);

    // Nitro  
    this._setBar('nitro-bar-inner', nitroAmount);
    if (this._el['nitro-num']) this._el['nitro-num'].textContent = Math.round(nitroAmount);
    if (this._el['nitro-bar-inner']) {
      this._el['nitro-bar-inner'].style.background = isNitroActive
        ? 'linear-gradient(90deg, #ff00ff, #00ffff)'
        : 'linear-gradient(90deg, #00d4ff, #007bff)';
    }

    // Damage
    this._setBar('damage-bar', damage);
    if (this._el['damage-num']) this._el['damage-num'].textContent = Math.round(damage);

    // Drift score
    if (isDrifting) {
      this._driftScore += driftFactor * speedKmh * 0.05 * dt;
      this._driftMultiplier = Math.min(8, 1 + Math.floor(this._driftScore / 200));
      if (this._el['drift-score']) {
        this._el['drift-score'].textContent = Math.floor(this._driftScore);
        this._el['drift-score'].style.opacity = '1';
      }
      if (this._el['drift-mult']) this._el['drift-mult'].textContent = `x${this._driftMultiplier}`;
    } else if (this._driftScore > 0) {
      this._driftScore = MathUtils.lerp(this._driftScore, 0, dt * 0.5);
      if (this._el['drift-score']) this._el['drift-score'].style.opacity = '0.5';
      if (this._driftScore < 1) {
        this._driftScore = 0;
        this._driftMultiplier = 1;
      }
    }

    // World status
    if (world) {
      // Time of day display
      const tod = world.timeOfDay || 0;
      const hours = Math.floor(tod * 24);
      const mins = Math.floor((tod * 24 - hours) * 60);
      if (this._el['time-of-day']) {
        this._el['time-of-day'].textContent = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      }
      if (this._el['weather-icon']) {
        this._el['weather-icon'].textContent = world.isRaining ? '🌧️' : (hours < 6 || hours > 20 ? '🌙' : '☀️');
      }
      if (this._el['cash-display'] && world.money !== undefined) {
        this._el['cash-display'].textContent = `$${world.money.toLocaleString()}`;
      }
      if (world.xp !== undefined && world.xpMax) {
        this._setBar('xp-bar', (world.xp / world.xpMax) * 100);
        if (this._el['xp-num']) this._el['xp-num'].textContent = Math.floor(world.xp);
      }
    }

    // Notifications
    this._tickNotifications(dt);

    // Minimap
    this._updateMinimap(physics.position, physics.rotation, world?.trafficVehicles);
  }

  _setBar(id, pct) {
    const el = this._el[id];
    if (el) el.style.width = MathUtils.clamp(pct, 0, 100) + '%';
  }

  _drawSpeedGauge(speed, maxSpeed) {
    const canvas = this._el['speed-needle'];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const cx = 90, cy = 90, r = 72;
    ctx.clearRect(0, 0, 180, 180);

    // Background arc
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 14;
    ctx.stroke();

    // Filled arc based on speed
    const pct = MathUtils.clamp(speed / maxSpeed, 0, 1);
    const endAngle = Math.PI * 0.75 + pct * Math.PI * 1.5;
    const gradient = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    gradient.addColorStop(0, '#00d4ff');
    gradient.addColorStop(0.6, '#ff8c00');
    gradient.addColorStop(1, '#ff2200');
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, endAngle);
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 14;
    ctx.stroke();

    // Needle
    const needleAngle = Math.PI * 0.75 + pct * Math.PI * 1.5 - Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(needleAngle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r + 12);
    ctx.lineTo(-2, 10);
    ctx.lineTo(2, 10);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8c00';
    ctx.fill();
  }

  _drawRPMBar(pct) {
    const canvas = this._el['rpm-needle'];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 120, 70);

    const barW = 110, barH = 10, ox = 5, oy = 30;
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(ox, oy, barW, barH);

    const col = pct > 0.85 ? '#ff2200' : (pct > 0.6 ? '#ff8c00' : '#00d4ff');
    ctx.fillStyle = col;
    ctx.fillRect(ox, oy, barW * pct, barH);

    ctx.fillStyle = '#ffffff77';
    ctx.font = '10px Rajdhani, monospace';
    ctx.fillText('RPM', ox, oy - 8);

    // Redline
    ctx.fillStyle = '#ff220088';
    ctx.fillRect(ox + barW * 0.85, oy, barW * 0.15, barH);
  }

  _updateMinimap(pos, rot, trafficVehicles) {
    const ctx = this._minimapCtx;
    if (!ctx) return;
    const W = 160, H = 160, cx = W / 2, cy = H / 2;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, W, H);

    // Roads
    ctx.strokeStyle = '#334';
    ctx.lineWidth = 3;

    // Main cross
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();

    // Grid streets
    for (let i = -5; i <= 5; i++) {
      if (i === 0) continue;
      const sx = cx + i * 180 * this._minimapScale;
      const sz = cy + i * 180 * this._minimapScale;
      ctx.beginPath(); ctx.moveTo(0, sz); ctx.lineTo(W, sz); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
    }

    // Bounding circle clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Traffic dots
    if (trafficVehicles) {
      trafficVehicles.forEach(ai => {
        const mx = cx + (ai.x - pos.x) * this._minimapScale;
        const mz = cy + (ai.z - pos.z) * this._minimapScale;
        if (mx < 0 || mx > W || mz < 0 || mz > H) return;
        ctx.fillStyle = '#4488aa';
        ctx.beginPath();
        ctx.arc(mx, mz, 2, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Player car arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rot);
    ctx.fillStyle = '#ff8c00';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-4, 6);
    ctx.lineTo(4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Ring
    ctx.strokeStyle = '#ff8c0055';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** Show a notification banner */
  notify(text, color = '#ff8c00', duration = 3) {
    const el = document.createElement('div');
    el.className = 'notif-item';
    el.textContent = text;
    el.style.borderColor = color;
    el.style.color = color;
    this._el['notif-container']?.appendChild(el);
    this._notifications.push({ el, timer: duration });
    setTimeout(() => { el.classList.add('notif-fade'); }, duration * 1000 - 500);
  }

  _tickNotifications(dt) {
    for (let i = this._notifications.length - 1; i >= 0; i--) {
      const n = this._notifications[i];
      n.timer -= dt;
      if (n.timer <= 0) {
        n.el.remove();
        this._notifications.splice(i, 1);
      }
    }
  }

  showMission(text) {
    this._missionText = text;
    if (this._el['mission-box']) {
      this._el['mission-box'].style.display = 'block';
      this._el['mission-text'].textContent = text;
    }
  }

  hideMission() {
    if (this._el['mission-box']) {
      this._el['mission-box'].style.display = 'none';
    }
  }

  /** Hide the controls hint after first few seconds */
  hideHint(delay = 8) {
    setTimeout(() => {
      if (this._el['controls-hint']) {
        this._el['controls-hint'].style.opacity = '0';
        this._el['controls-hint'].style.transition = 'opacity 2s';
      }
    }, delay * 1000);
  }

  /** Show/hide mobile touch controls */
  setMobileMode(enabled) {
    const tc = document.getElementById('touch-controls');
    if (tc) tc.style.display = enabled ? 'flex' : 'none';
  }
}
