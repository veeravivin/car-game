/**
 * GameEngine - Top-level orchestrator
 * Wires together: physics, renderer, camera, audio, effects, traffic, environment, HUD, garage
 */

import { InputManager }        from './InputManager.js';
import { CameraController }    from './CameraController.js';
import { VehiclePhysics, VEHICLE_LIST } from '../physics/VehiclePhysics.js';
import { VehicleRenderer }     from '../vehicles/VehicleRenderer.js';
import { EnvironmentManager }  from '../world/EnvironmentManager.js';
import { TrafficManager }      from '../traffic/TrafficManager.js';
import { EffectsManager }      from '../effects/EffectsManager.js';
import { AudioManager }        from '../audio/AudioManager.js';
import { HUDManager }          from '../ui/HUDManager.js';
import { GarageManager }       from '../garage/GarageManager.js';
import { SaveSystem }          from '../utils/SaveSystem.js';
import { MathUtils }           from '../utils/MathUtils.js';

export class GameEngine {
  constructor() {
    // Core Three.js objects
    this.scene = null;
    this.camera = null;
    this.renderer = null;

    // Systems
    this.input          = null;
    this.cameraCtrl     = null;
    this.physics        = null;
    this.vehicleRenderer= null;
    this.environment    = null;
    this.traffic        = null;
    this.effects        = null;
    this.audio          = null;
    this.hud            = null;
    this.garage         = null;

    // Game state
    this.state = SaveSystem.load();
    this.gameStarted = false;
    this.isPaused = false;
    this.isInGarage = false;

    // Performance
    this._lastTime = performance.now();
    this._frameCount = 0;
    this._fps = 60;

    // Adaptive quality
    this._qualityLevel = 1; // 0=low, 1=medium, 2=high
    this._fpsHistory = [];

    this._init();
  }

  /* =========================================================
   *  INITIALISATION
   * ========================================================= */

  _init() {
    this._setupRenderer();
    this._setupScene();
    this._setupInput();
    this._showCarSelection();
    this._animate();
  }

  _setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById('game-canvas'),
      antialias: window.devicePixelRatio <= 1,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputEncoding = THREE.sRGBEncoding;

    window.addEventListener('resize', () => this._onResize());
  }

  _setupScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.3, 3000);
    this.camera.position.set(0, 8, 15);
  }

  _setupInput() {
    this.input = new InputManager();
  }

  /* =========================================================
   *  CAR SELECTION SCREEN
   * ========================================================= */

  _showCarSelection() {
    const state = this.state;

    // Hide original loading screen
    const ls = document.getElementById('loading-screen');
    if (ls) ls.style.display = 'none';

    const overlay = document.createElement('div');
    overlay.id = 'car-selection-overlay';
    overlay.innerHTML = `
      <div class="cs-bg-video"></div>
      <div class="cs-content">
        <div class="cs-logo">
          <div class="cs-title">EURO TRUCK SIMULATOR</div>
          <div class="cs-subtitle">CAR EDITION — NEXT GEN</div>
        </div>
        <div class="cs-grid" id="cs-grid"></div>
        <div class="cs-actions">
          <button class="cs-btn cs-start" id="cs-start">🏎 START RACE</button>
          <button class="cs-btn cs-mp" id="cs-mp">👥 2 PLAYER</button>
        </div>
        <div class="cs-money">💰 $${state.money?.toLocaleString()}</div>
      </div>
    `;
    document.body.appendChild(overlay);

    // Build car cards
    const grid = document.getElementById('cs-grid');
    let selectedIdx = state.selectedCar || 0;
    VEHICLE_LIST.forEach((v, i) => {
      const owned = state.unlockedCars?.includes(i);
      const card = document.createElement('div');
      card.className = `cs-card${i === selectedIdx ? ' selected' : ''}${owned ? '' : ' locked'}`;
      card.innerHTML = `
        <img src="${v.image}" alt="${v.name}">
        <div class="cs-name">${v.name}</div>
        <div class="cs-specs">
          <span>🔝 ${Math.round(v.topSpeed * 3.6)} km/h</span>
          <span>⚙️ ${v.maxTorque} Nm</span>
        </div>
        <div class="cs-price">${owned ? '✅ Owned' : `💰 $${v.price?.toLocaleString()}`}</div>
      `;
      card.addEventListener('click', () => {
        if (!owned && state.money < (v.price || 0)) {
          card.classList.add('shake');
          setTimeout(() => card.classList.remove('shake'), 500);
          return;
        }
        if (!owned) {
          state.money -= v.price;
          state.unlockedCars.push(i);
          SaveSystem.save(state);
          card.classList.remove('locked');
          card.querySelector('.cs-price').textContent = '✅ Owned';
        }
        document.querySelectorAll('.cs-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        selectedIdx = i;
      });
      grid.appendChild(card);
    });

    document.getElementById('cs-start').addEventListener('click', () => {
      state.selectedCar = selectedIdx;
      SaveSystem.save(state);
      overlay.remove();
      this._startGame(selectedIdx, false);
    });

    document.getElementById('cs-mp').addEventListener('click', () => {
      state.selectedCar = selectedIdx;
      SaveSystem.save(state);
      overlay.remove();
      this._startGame(selectedIdx, true);
    });
  }

  /* =========================================================
   *  GAME START
   * ========================================================= */

  _startGame(carIndex, isMultiplayer) {
    const spec = VEHICLE_LIST[carIndex];

    // Build world
    this.environment = new EnvironmentManager(this.scene, this.renderer);
    this.traffic     = new TrafficManager(this.scene, this.environment.roadNetwork);
    this.traffic.setupTrafficLights(this.scene);

    // Build player vehicle
    this.physics        = new VehiclePhysics(spec);
    this.vehicleRenderer= new VehicleRenderer(this.scene, spec, carIndex);

    // Apply saved upgrades
    this.garage = new GarageManager(this.scene, this.renderer);
    this.garage.upgrades = this.state.upgrades || {};
    this.garage.applyUpgrades(this.physics);

    // Camera, effects, audio
    this.cameraCtrl = new CameraController(this.camera, this.scene);
    this.effects    = new EffectsManager(this.scene, this.renderer);
    this.audio      = new AudioManager();

    // HUD
    this.hud = new HUDManager();
    this.hud.hideHint(10);

    // Mobile check
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 768;
    this.hud.setMobileMode(isMobile);

    // Multiplayer (simple — second car controlled by IJKL)
    if (isMultiplayer) {
      this._p2Physics = new VehiclePhysics(spec);
      this._p2Physics.setTransform(10, 0, 0);
      this._p2Renderer = new VehicleRenderer(this.scene, spec, carIndex);
      this._p2Input = {
        throttle: 0, brake: 0, steerAxis: 0,
        handbrake: false, drift: false, nitro: false
      };
      this._setupP2Keys();
    }

    this.gameStarted = true;

    // Open garage immediately after start (optional - skip with Escape)
    setTimeout(() => {
      if (!this.isInGarage) {
        this.hud.notify('🏁 Game started! Press G to open Garage', '#00d4ff', 5);
        this.hud.notify('🚗 Drive safely... or not!', '#ff8c00', 7);
      }
    }, 1000);
  }

  _setupP2Keys() {
    window.addEventListener('keydown', (e) => {
      const p2 = this._p2Input;
      if (!p2) return;
      if (e.code === 'KeyI') p2.throttle = 1;
      if (e.code === 'KeyK') p2.brake = 1;
      if (e.code === 'KeyJ') p2.steerAxis = -1;
      if (e.code === 'KeyL') p2.steerAxis = 1;
      if (e.code === 'KeyU') p2.drift = true;
    });
    window.addEventListener('keyup', (e) => {
      const p2 = this._p2Input;
      if (!p2) return;
      if (e.code === 'KeyI') p2.throttle = 0;
      if (e.code === 'KeyK') p2.brake = 0;
      if (e.code === 'KeyJ' || e.code === 'KeyL') p2.steerAxis = 0;
      if (e.code === 'KeyU') p2.drift = false;
    });
  }

  /* =========================================================
   *  MAIN LOOP
   * ========================================================= */

  _animate() {
    requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const rawDt = (now - this._lastTime) / 1000;
    this._lastTime = now;
    const dt = Math.min(rawDt, 0.05); // cap at 50ms to prevent spiral of death

    this._updateFPS(dt);

    if (!this.gameStarted) {
      this.renderer.render(this.scene, this.camera);
      this.input.update();
      return;
    }

    // Handle one-shot inputs BEFORE the pause/garage guard
    this._handleInputEvents();

    if (this.isPaused || this.isInGarage) {
      this.renderer.render(this.scene, this.camera);
      this.input.update();
      return;
    }

    // Merge touch input if mobile
    this._mergeTouchInput();

    // Physics
    this.physics.update(dt, this.input);

    // P2 physics
    if (this._p2Physics && this._p2Input) {
      this.physics.update(dt, this._p2Input);
      this._p2Physics.update(dt, this._p2Input);
    }

    // Collision detection
    this._checkCollisions();

    // Visuals
    this.vehicleRenderer.update(this.physics, dt);
    if (this._p2Renderer && this._p2Physics) {
      this._p2Renderer.update(this._p2Physics, dt);
    }

    // Camera follows player 1
    this.cameraCtrl.update(this.physics, dt);

    // World
    this.environment.update(dt, this.physics.position);
    this.traffic.update(dt, this.physics.position, this.physics.speedKmh, this.audio);

    // Effects
    this.effects.update(this.physics, dt);

    // Audio
    this.audio.update(this.physics, {
      isRaining: this.environment.isRaining,
      dayPhase: this.environment.timeOfDay,
    });

    // HUD
    const worldCtx = {
      timeOfDay: this.environment.timeOfDay,
      isRaining: this.environment.isRaining,
      money: this.state.money,
      xp: this.state.xp,
      xpMax: 1000,
      trafficVehicles: this.traffic.vehicles,
    };
    this.hud.update(this.physics, worldCtx, dt);

    // Save periodically
    this._frameCount++;
    if (this._frameCount % 600 === 0) {
      this.state.odometer = (this.state.odometer || 0) + this.physics.speedKmh * dt / 3600;
      this.state.bestSpeed = Math.max(this.state.bestSpeed || 0, this.physics.speedKmh);
      SaveSystem.save(this.state);
    }

    // Render
    this.renderer.render(this.scene, this.camera);

    // Update input at the very end of the frame
    this.input.update();
  }

  /* =========================================================
   *  COLLISION DETECTION
   * ========================================================= */

  _checkCollisions() {
    const px = this.physics.position.x;
    const pz = this.physics.position.z;

    // Building collision
    const bc = this.environment.checkBuildingCollision(px, pz);
    if (bc.hit) {
      const speed = Math.abs(this.physics.speed);
      this.physics.applyCollision(bc.nx, bc.nz, 0.3);
      this.effects.spawnCollisionSparks(px, 0.5, pz, Math.floor(speed * 0.5));
      this.cameraCtrl.impactShake(speed * 0.01);
      if (speed > 5) {
        this.audio.playCollision(MathUtils.clamp(speed / 30, 0, 1));
        this.state.money = Math.max(0, (this.state.money || 0) - Math.floor(speed * 10));
        this.hud.notify(`💥 Crash! -$${Math.floor(speed * 10)}`, '#ff2200', 2);
      }
    }

    // Boundary
    const bound = this.environment.checkBoundary(px, pz);
    if (bound.hit) {
      this.physics.applyCollision(bound.nx, bound.nz, 0.4);
    }

    // Traffic collision
    for (const ai of this.traffic.vehicles) {
      const dx = px - ai.x;
      const dz = pz - ai.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 4.5) {
        const nx = dx / dist;
        const nz = dz / dist;
        this.physics.applyCollision(nx, nz, 0.5);
        const speed = Math.abs(this.physics.speed);
        this.effects.spawnCollisionSparks(px, 0.5, pz, 12);
        this.cameraCtrl.impactShake(speed * 0.02);
        if (speed > 3) {
          this.audio.playCollision(0.6);
          const fine = Math.floor(speed * 20);
          this.state.money = Math.max(0, (this.state.money || 0) - fine);
          this.hud.notify(`🚗 Collision! -$${fine}`, '#ff8c00', 2);
        }
      }
    }
  }

  /* =========================================================
   *  INPUT EVENTS (one-shot per frame)
   * ========================================================= */

  _handleInputEvents() {
    // Camera cycle
    if (this.input.changeCamera) {
      this.cameraCtrl.nextMode();
      this.hud.notify(`📷 Camera: ${this.cameraCtrl.currentMode}`, '#00d4ff', 1.5);
    }

    // Garage
    if (this.input.toggleGarage) {
      this._toggleGarage();
      this.input.clearKey('KeyG');
    }

    // Horn
    if (this.input.horn) {
      this.audio.playHorn();
    }

    // Headlights
    if (this.input.headlights) {
      this.physics.headlightsOn = !this.physics.headlightsOn;
      this.hud.notify(this.physics.headlightsOn ? '💡 Lights ON' : '🌑 Lights OFF', '#ffee88', 1.5);
    }

    // Pause
    if (this.input.pause && !this.isInGarage) {
      this.isPaused = !this.isPaused;
      this.hud.notify(this.isPaused ? '⏸ PAUSED' : '▶ RESUMED', '#ffffff', 1.5);
    }

    // Earn XP for drifting
    if (this.physics.isDrifting && this.physics.speedKmh > 30) {
      const xpGain = this.physics.driftFactor * 0.5;
      this.state.xp = Math.min((this.state.xp || 0) + xpGain, 999999);
    }

    // Earn money for speed
    if (this.physics.speedKmh > 150 && this._frameCount % 120 === 0) {
      const bonus = Math.floor((this.physics.speedKmh - 150) * 0.5);
      this.state.money = (this.state.money || 0) + bonus;
    }
  }

  _mergeTouchInput() {
    if (!window._touchInput) return;
    const t = window._touchInput;
    this.input.touch.throttle = t.throttle;
    this.input.touch.brake = t.brake;
    this.input.touch.steering = t.steerRight - t.steerLeft;
    this.input.touch.handbrake = t.handbrake;
    this.input.touch.drift = t.drift;
    this.input.touch.nitro = t.nitro;
  }

  _toggleGarage() {
    if (this.isInGarage) {
      this.garage.close();
      this.isInGarage = false;
    } else {
      this.isInGarage = true;
      this.garage.open(this.vehicleRenderer, () => {
        this.isInGarage = false;
        // Reapply upgrades after garage
        this.garage.applyUpgrades(this.physics);
        this.state.upgrades = this.garage.upgrades;
        this.state.money = this.garage.state?.money || this.state.money;
        SaveSystem.save(this.state);
      });
    }
  }

  /* =========================================================
   *  UTILITIES
   * ========================================================= */

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _updateFPS(dt) {
    this._fpsHistory.push(1 / dt);
    if (this._fpsHistory.length > 60) this._fpsHistory.shift();
    this._fps = this._fpsHistory.reduce((a, b) => a + b, 0) / this._fpsHistory.length;

    // Adaptive quality
    if (this._frameCount % 300 === 0) {
      if (this._fps < 30 && this._qualityLevel > 0) {
        this._qualityLevel--;
        this._applyQuality();
      } else if (this._fps > 55 && this._qualityLevel < 2) {
        this._qualityLevel++;
        this._applyQuality();
      }
    }
  }

  _applyQuality() {
    const q = this._qualityLevel;
    this.renderer.shadowMap.enabled = q > 0;
    this.renderer.setPixelRatio(q === 0 ? 1 : Math.min(window.devicePixelRatio, q === 2 ? 2 : 1.5));
    if (this.traffic) {
      this.traffic.maxVehicles = [8, 20, 30][q];
    }
    console.log(`[Quality] Set to level ${q} (${['LOW', 'MEDIUM', 'HIGH'][q]})`);
  }
}
