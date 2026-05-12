import { VEHICLE_LIST } from '../physics/VehiclePhysics.js';
import { SaveSystem } from '../utils/SaveSystem.js';

/**
 * GarageManager - Full car customization system
 * Body color, wheels, upgrades, engine/suspension tuning, cinematic lighting
 */
export class GarageManager {
  constructor(scene, renderer) {
    this._scene = scene;
    this._renderer = renderer;
    this._isOpen = false;
    this._garageRenderer = null;
    this._garageScene = null;
    this._garageCamera = null;
    this._garageCar = null;
    this._animFrame = null;
    this._state = SaveSystem.load();

    // Current car index (maps to VEHICLE_LIST)
    this.selectedIndex = this._state.selectedCar || 0;

    // Customization applied to current car
    this.bodyColor = VEHICLE_LIST[this.selectedIndex]?.color || 0xe8142a;
    this.wheelColor = 0x111111;
    this.underglow = null;
    this.nitroMultiplier = 1.0;
    this.suspensionTuning = 1.0;

    // Upgrade levels
    this.upgrades = this._state.upgrades || {};
  }

  /** Open garage overlay */
  open(currentCarRenderer, onClose) {
    if (this._isOpen) return;
    this._isOpen = true;
    this._onClose = onClose;

    this._buildUI(currentCarRenderer);
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    if (this._animFrame) cancelAnimationFrame(this._animFrame);
    const el = document.getElementById('garage-overlay');
    if (el) el.remove();
    if (this._garageRenderer) {
      this._garageRenderer.dispose();
      this._garageRenderer = null;
    }
    if (this._onClose) this._onClose();
  }

  _buildUI(currentCarRenderer) {
    const car = VEHICLE_LIST[this.selectedIndex];
    const state = this._state;

    const overlay = document.createElement('div');
    overlay.id = 'garage-overlay';
    overlay.innerHTML = `
      <div class="garage-header">
        <div class="garage-title">🔧 GARAGE</div>
        <div class="garage-subtitle">${car.name}</div>
        <button class="garage-close-btn" id="garage-close-btn">✕ DRIVE</button>
      </div>

      <div class="garage-body">
        <!-- 3D Preview -->
        <div class="garage-preview-wrap">
          <canvas id="garage-3d-canvas"></canvas>
          <div class="garage-preview-label">Drag to rotate</div>
          <div class="garage-stats-overlay">
            <div class="gstat">🏎️ Top Speed: ${Math.round(car.topSpeed * 3.6)} km/h</div>
            <div class="gstat">⚡ Torque: ${car.maxTorque} Nm</div>
            <div class="gstat">🔴 Redline: ${car.redlineRPM} RPM</div>
            <div class="gstat">💰 $${state.money?.toLocaleString()}</div>
          </div>
        </div>

        <!-- Options Panel -->
        <div class="garage-options">
          <!-- Car Select -->
          <div class="garage-section">
            <div class="gsec-title">🚗 SELECT CAR</div>
            <div class="car-select-row" id="car-select-row">
              ${VEHICLE_LIST.map((v, i) => `
                <div class="car-select-card ${i === this.selectedIndex ? 'selected' : ''} ${state.unlockedCars?.includes(i) ? '' : 'locked'}"
                     data-idx="${i}">
                  <img src="${v.image}" alt="${v.name}" style="width:80px;height:50px;object-fit:contain">
                  <div class="csname">${v.name}</div>
                  <div class="csprice">${state.unlockedCars?.includes(i) ? '✅ OWNED' : `💰 $${v.price?.toLocaleString()}`}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Body Color -->
          <div class="garage-section">
            <div class="gsec-title">🎨 BODY COLOR</div>
            <div class="color-row" id="body-colors">
              ${this._colorPalette().map(c => `<div class="color-swatch" data-color="${c}" style="background:${c}"></div>`).join('')}
              <input type="color" id="custom-color" title="Custom color" style="cursor:pointer;width:36px;height:36px;border-radius:50%;border:3px solid #666;background:none">
            </div>
          </div>

          <!-- Wheel Color -->
          <div class="garage-section">
            <div class="gsec-title">⚙️ WHEEL COLOR</div>
            <div class="color-row" id="wheel-colors">
              ${['#111111','#cccccc','#ffaa00','#ff2200','#00aaff','#aa00ff'].map(c =>
                `<div class="color-swatch" data-wheel="${c}" style="background:${c}"></div>`).join('')}
            </div>
          </div>

          <!-- Engine Upgrades -->
          <div class="garage-section">
            <div class="gsec-title">🔩 UPGRADES</div>
            ${this._upgradeRow('engine', 'Engine', 2000)}
            ${this._upgradeRow('suspension', 'Suspension', 1500)}
            ${this._upgradeRow('nitro', 'Nitro Tank', 1000)}
            ${this._upgradeRow('brake', 'Brakes', 1200)}
          </div>

          <!-- Nitro color -->
          <div class="garage-section">
            <div class="gsec-title">💨 EXHAUST STYLE</div>
            <div class="exhaust-row">
              <button class="exhaust-btn" data-style="default">Default</button>
              <button class="exhaust-btn" data-style="blue">Blue Flame</button>
              <button class="exhaust-btn" data-style="purple">Purple</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    // Wire events
    document.getElementById('garage-close-btn').addEventListener('click', () => this.close());

    // Car select
    document.getElementById('car-select-row').querySelectorAll('.car-select-card').forEach(card => {
      card.addEventListener('click', () => {
        const idx = parseInt(card.dataset.idx);
        const v = VEHICLE_LIST[idx];
        if (state.unlockedCars?.includes(idx)) {
          this.selectedIndex = idx;
          document.querySelectorAll('.car-select-card').forEach(c => c.classList.remove('selected'));
          card.classList.add('selected');
          this._updateGaragePreview(currentCarRenderer);
        } else if (state.money >= (v.price || 0)) {
          state.money -= v.price;
          state.unlockedCars.push(idx);
          SaveSystem.save(state);
          card.classList.remove('locked');
          card.querySelector('.csprice').textContent = '✅ OWNED';
          this.selectedIndex = idx;
        } else {
          // Notify insufficient funds
          const n = document.createElement('div');
          n.className = 'notif-item';
          n.textContent = '❌ Not enough money!';
          n.style.color = '#ff2200';
          document.getElementById('notif-container')?.appendChild(n);
          setTimeout(() => n.remove(), 2500);
        }
      });
    });

    // Body color swatches
    document.getElementById('body-colors').querySelectorAll('.color-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        const hex = parseInt(sw.dataset.color.replace('#', '0x'));
        this.bodyColor = hex;
        if (currentCarRenderer) currentCarRenderer.setBodyColor(hex);
      });
    });
    document.getElementById('custom-color').addEventListener('input', (e) => {
      const hex = parseInt(e.target.value.replace('#', '0x'));
      this.bodyColor = hex;
      if (currentCarRenderer) currentCarRenderer.setBodyColor(hex);
    });

    // Wheel color
    document.getElementById('wheel-colors').querySelectorAll('.color-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        const hex = parseInt(sw.dataset.wheel.replace('#', '0x'));
        this.wheelColor = hex;
        if (currentCarRenderer) currentCarRenderer.setWheelColor(hex);
      });
    });

    // Upgrade buttons
    document.querySelectorAll('.upgrade-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.type;
        const cost = parseInt(btn.dataset.cost);
        const curLevel = this.upgrades[type] || 0;
        if (curLevel >= 3) { return; }
        if (state.money >= cost) {
          state.money -= cost;
          this.upgrades[type] = curLevel + 1;
          state.upgrades = this.upgrades;
          SaveSystem.save(state);
          btn.textContent = `LVL ${this.upgrades[type]}/3`;
          document.querySelector(`.upgrade-bar[data-type="${type}"]`).style.width = `${(this.upgrades[type] / 3) * 100}%`;
        }
      });
    });

    // Exhaust style
    document.querySelectorAll('.exhaust-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.exhaust-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.exhaustStyle = btn.dataset.style;
      });
    });

    // Setup 3D preview
    this._setup3DPreview(currentCarRenderer);
  }

  _colorPalette() {
    return [
      '#e8142a', '#1a3de8', '#f5d500', '#1e8a3b', '#ff7a00',
      '#8b00ff', '#00ccff', '#ffffff', '#000000', '#888888',
      '#ff69b4', '#00ff88', '#ff4500', '#4169e1', '#ffd700',
    ];
  }

  _upgradeRow(type, label, cost) {
    const level = this.upgrades[type] || 0;
    return `
      <div class="upgrade-row">
        <span class="upgrade-label">${label}</span>
        <div class="upgrade-bar-wrap">
          <div class="upgrade-bar ${type}-color" data-type="${type}" style="width:${(level/3)*100}%"></div>
        </div>
        <button class="upgrade-btn" data-type="${type}" data-cost="${cost}">
          ${level >= 3 ? 'MAX' : `LVL ${level}/3 💰${cost}`}
        </button>
      </div>
    `;
  }

  _setup3DPreview(currentCarRenderer) {
    const canvas = document.getElementById('garage-3d-canvas');
    if (!canvas || !currentCarRenderer) return;

    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 400;
    canvas.height = rect.height || 300;

    // Mini renderer
    this._garageRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this._garageRenderer.setSize(canvas.width, canvas.height);
    this._garageRenderer.setClearColor(0x000000, 0);
    this._garageRenderer.shadowMap.enabled = true;
    this._garageRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._garageRenderer.toneMappingExposure = 1.2;

    this._garageScene = new THREE.Scene();
    this._garageScene.background = new THREE.Color(0x0a0a1a);

    // Cinematic lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.3);
    this._garageScene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(5, 8, 5);
    key.castShadow = true;
    this._garageScene.add(key);
    const rim = new THREE.DirectionalLight(0x4488ff, 0.8);
    rim.position.set(-5, 3, -5);
    this._garageScene.add(rim);
    const fill = new THREE.DirectionalLight(0xff4400, 0.4);
    fill.position.set(0, -2, 5);
    this._garageScene.add(fill);

    // Showcase platform
    const platGeo = new THREE.CylinderGeometry(4.5, 4.5, 0.2, 32);
    const platMat = new THREE.MeshStandardMaterial({ color: 0x111122, metalness: 0.9, roughness: 0.2 });
    const plat = new THREE.Mesh(platGeo, platMat);
    plat.position.y = -0.1;
    plat.receiveShadow = true;
    this._garageScene.add(plat);

    // Clone the car mesh for preview
    if (currentCarRenderer.mesh) {
      this._garageCar = currentCarRenderer.mesh.clone();
      this._garageCar.position.set(0, 0, 0);
      this._garageCar.rotation.set(0, 0, 0);
      this._garageScene.add(this._garageCar);
    }

    this._garageCamera = new THREE.PerspectiveCamera(45, canvas.width / canvas.height, 0.1, 100);
    this._garageCamera.position.set(6, 3.5, 6);
    this._garageCamera.lookAt(0, 1, 0);

    // Drag orbit
    let isDragging = false, lastX = 0;
    canvas.addEventListener('mousedown', (e) => { isDragging = true; lastX = e.clientX; });
    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      if (this._garageCar) this._garageCar.rotation.y += (e.clientX - lastX) * 0.01;
      lastX = e.clientX;
    });
    window.addEventListener('mouseup', () => isDragging = false);

    // Animate
    const anim = () => {
      if (!this._isOpen) return;
      this._animFrame = requestAnimationFrame(anim);
      if (this._garageCar && !isDragging) this._garageCar.rotation.y += 0.005;
      this._garageRenderer.render(this._garageScene, this._garageCamera);
    };
    anim();
  }

  _updateGaragePreview(currentCarRenderer) {
    if (this._garageCar && this._garageScene) {
      this._garageScene.remove(this._garageCar);
      if (currentCarRenderer?.mesh) {
        this._garageCar = currentCarRenderer.mesh.clone();
        this._garageCar.position.set(0, 0, 0);
        this._garageCar.rotation.set(0, 0, 0);
        this._garageScene.add(this._garageCar);
      }
    }
  }

  /** Apply all upgrades to physics spec */
  applyUpgrades(physics) {
    const levels = this.upgrades;
    if (levels.engine) physics.spec.maxTorque *= 1 + levels.engine * 0.15;
    if (levels.brake)  physics.spec.brakeForce *= 1 + levels.brake * 0.2;
    if (levels.nitro)  physics.spec.nitroForce *= 1 + levels.nitro * 0.25;
    if (levels.suspension) {
      physics.spec.driftBuildup *= 1 + levels.suspension * 0.1;
      physics.spec.gripThreshold *= 1 + levels.suspension * 0.1;
    }
  }
}
