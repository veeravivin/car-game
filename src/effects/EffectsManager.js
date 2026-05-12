import { MathUtils } from '../utils/MathUtils.js';
import { ObjectPool } from '../utils/ObjectPool.js';

/**
 * EffectsManager - All visual particle/post-processing effects
 * Tire smoke, skid marks, nitro flames, exhaust, sparks, rain drops, speed lines
 */
export class EffectsManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // Skid marks geometry (persistent trail)
    this._skidMarks = [];
    this._skidMarkPositions = [];
    this._skidMarkGeom = null;
    this._skidMarkMat = null;
    this._initSkidMarks();

    // Particle pools
    this._smokePool = this._buildSmokePool();
    this._sparkPool = this._buildSparkPool();
    this._nitroPool = this._buildNitroPool();

    // Speed lines (canvas overlay)
    this._speedLineCanvas = null;
    this._speedLineCtx = null;
    this._initSpeedLines();

    // Active particles tracking
    this._activeSmoke = [];
    this._activeSparks = [];
    this._activeNitro = [];

    // Skid mark timer
    this._skidTimer = 0;
  }

  /* ===================== SKID MARKS ===================== */
  _initSkidMarks() {
    this._skidMarkMat = new THREE.MeshBasicMaterial({
      color: 0x111111,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
  }

  _addSkidMark(x, z, rot, width = 0.35) {
    const geom = new THREE.PlaneGeometry(width, 1.2);
    const mesh = new THREE.Mesh(geom, this._skidMarkMat.clone());
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rot;
    mesh.position.set(x, 0.02, z);
    mesh.userData.life = 1.0;
    this.scene.add(mesh);
    this._skidMarks.push(mesh);

    // Limit total marks
    if (this._skidMarks.length > 400) {
      const old = this._skidMarks.shift();
      this.scene.remove(old);
    }
  }

  /* ===================== SMOKE POOL ===================== */
  _buildSmokePool() {
    const geom = new THREE.SphereGeometry(0.5, 6, 6);
    return new ObjectPool(
      () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0x999999, transparent: true, opacity: 0.5, depthWrite: false });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.visible = false;
        this.scene.add(mesh);
        return mesh;
      },
      (mesh, x, y, z, color = 0x999999) => {
        mesh.position.set(x, y, z);
        mesh.material.color.setHex(color);
        mesh.material.opacity = 0.55;
        mesh.scale.set(0.4, 0.4, 0.4);
        mesh.visible = true;
        mesh.userData = {
          life: 1.0,
          vx: (Math.random() - 0.5) * 0.05,
          vy: 0.04 + Math.random() * 0.04,
          vz: (Math.random() - 0.5) * 0.05,
        };
      },
      300
    );
  }

  /* ===================== SPARK POOL ===================== */
  _buildSparkPool() {
    const geom = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    return new ObjectPool(
      () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffcc00, transparent: true, opacity: 1.0 });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.visible = false;
        this.scene.add(mesh);
        return mesh;
      },
      (mesh, x, y, z) => {
        mesh.position.set(x, y, z);
        mesh.material.opacity = 1.0;
        mesh.material.color.setHex(Math.random() > 0.5 ? 0xffcc00 : 0xff6600);
        mesh.visible = true;
        const speed = 0.15 + Math.random() * 0.25;
        const angle = Math.random() * Math.PI * 2;
        mesh.userData = {
          life: 0.6 + Math.random() * 0.4,
          vx: Math.cos(angle) * speed,
          vy: 0.1 + Math.random() * 0.15,
          vz: Math.sin(angle) * speed,
        };
      },
      150
    );
  }

  /* ===================== NITRO POOL ===================== */
  _buildNitroPool() {
    const geom = new THREE.ConeGeometry(0.18, 0.8, 6);
    return new ObjectPool(
      () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0x00eeff, transparent: true, opacity: 0.85 });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.visible = false;
        this.scene.add(mesh);
        return mesh;
      },
      (mesh, x, y, z, rotY) => {
        mesh.position.set(x, y, z);
        mesh.rotation.set(Math.PI / 2, rotY, 0);
        mesh.scale.set(1, 0.5 + Math.random(), 1);
        mesh.material.opacity = 0.9;
        mesh.visible = true;
        mesh.userData = { life: 0.25 + Math.random() * 0.15 };
      },
      80
    );
  }

  /* ===================== SPEED LINES ===================== */
  _initSpeedLines() {
    const canvas = document.createElement('canvas');
    canvas.id = 'speed-lines';
    canvas.style.cssText = `
      position: absolute; top: 0; left: 0; width: 100%; height: 100%;
      pointer-events: none; z-index: 5; opacity: 0;
    `;
    document.getElementById('game-container').appendChild(canvas);
    this._speedLineCanvas = canvas;
    this._speedLineCtx = canvas.getContext('2d');
    this._resizeSpeedLines();
    window.addEventListener('resize', () => this._resizeSpeedLines());
  }

  _resizeSpeedLines() {
    this._speedLineCanvas.width = window.innerWidth;
    this._speedLineCanvas.height = window.innerHeight;
  }

  _updateSpeedLines(speedKmh) {
    const intensity = MathUtils.clamp((speedKmh - 120) / 180, 0, 1);
    this._speedLineCanvas.style.opacity = intensity * 0.55;

    const ctx = this._speedLineCtx;
    const w = this._speedLineCanvas.width;
    const h = this._speedLineCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);
    if (intensity < 0.01) return;

    const lineCount = Math.floor(intensity * 40);
    for (let i = 0; i < lineCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 100 + Math.random() * (Math.min(w, h) * 0.5);
      const len = 30 + intensity * 120;
      const alpha = intensity * 0.5 * Math.random();

      ctx.beginPath();
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = 1 + Math.random();
      ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      ctx.lineTo(cx + Math.cos(angle) * (r + len), cy + Math.sin(angle) * (r + len));
      ctx.stroke();
    }
  }

  /* ===================== PUBLIC API ===================== */

  /**
   * Update all effects every frame
   * @param {VehiclePhysics} physics
   * @param {number} dt
   */
  update(physics, dt) {
    const { position, rotation, isDrifting, driftFactor, isNitroActive, speedKmh, wheelSlip, skidActive } = physics;

    // Skid marks
    this._skidTimer -= dt;
    if (skidActive && this._skidTimer <= 0) {
      this._skidTimer = 0.06;
      // Rear wheels
      const rearX = position.x - Math.sin(rotation) * 1.2;
      const rearZ = position.z - Math.cos(rotation) * 1.2;
      this._addSkidMark(rearX + Math.cos(rotation) * 0.7, rearZ - Math.sin(rotation) * 0.7, rotation);
      this._addSkidMark(rearX - Math.cos(rotation) * 0.7, rearZ + Math.sin(rotation) * 0.7, rotation);
    }

    // Drift tire smoke
    if (isDrifting && driftFactor > 0.25) {
      const count = Math.floor(driftFactor * 3);
      for (let i = 0; i < count; i++) {
        const color = isDrifting ? 0xaaaaaa : 0xcccccc;
        const p = this._smokePool.acquire(
          position.x + (Math.random() - 0.5) * 2,
          0.3,
          position.z + (Math.random() - 0.5) * 2,
          color
        );
        if (p) this._activeSmoke.push(p);
      }
    }

    // Nitro flames
    if (isNitroActive) {
      for (let i = 0; i < 3; i++) {
        const exhaX = position.x - Math.sin(rotation) * 2.2 + (Math.random() - 0.5) * 0.4;
        const exhaZ = position.z - Math.cos(rotation) * 2.2 + (Math.random() - 0.5) * 0.4;
        const p = this._nitroPool.acquire(exhaX, 0.5, exhaZ, rotation);
        if (p) this._activeNitro.push(p);
      }
    }

    // Speed lines
    this._updateSpeedLines(speedKmh);

    // Fade skid marks
    for (let i = this._skidMarks.length - 1; i >= 0; i--) {
      const m = this._skidMarks[i];
      m.userData.life -= dt * 0.08;
      m.material.opacity = m.userData.life * 0.75;
      if (m.userData.life <= 0) {
        this.scene.remove(m);
        this._skidMarks.splice(i, 1);
      }
    }

    // Update smoke
    for (let i = this._activeSmoke.length - 1; i >= 0; i--) {
      const p = this._activeSmoke[i];
      p.userData.life -= dt * 1.2;
      p.position.x += p.userData.vx;
      p.position.y += p.userData.vy;
      p.position.z += p.userData.vz;
      p.material.opacity = p.userData.life * 0.55;
      p.scale.multiplyScalar(1.015);
      if (p.userData.life <= 0) {
        p.visible = false;
        this._smokePool.release(p);
        this._activeSmoke.splice(i, 1);
      }
    }

    // Update sparks
    for (let i = this._activeSparks.length - 1; i >= 0; i--) {
      const p = this._activeSparks[i];
      p.userData.life -= dt * 2;
      p.position.x += p.userData.vx;
      p.position.y += p.userData.vy;
      p.position.z += p.userData.vz;
      p.userData.vy -= 0.012; // gravity
      p.material.opacity = p.userData.life;
      if (p.userData.life <= 0) {
        p.visible = false;
        this._sparkPool.release(p);
        this._activeSparks.splice(i, 1);
      }
    }

    // Update nitro
    for (let i = this._activeNitro.length - 1; i >= 0; i--) {
      const p = this._activeNitro[i];
      p.userData.life -= dt * 5;
      p.position.z -= Math.cos(physics.rotation) * 0.15;
      p.position.x -= Math.sin(physics.rotation) * 0.15;
      p.material.opacity = p.userData.life * 0.9;
      p.scale.x *= 0.94;
      if (p.userData.life <= 0) {
        p.visible = false;
        this._nitroPool.release(p);
        this._activeNitro.splice(i, 1);
      }
    }
  }

  /** Spawn collision sparks at given position */
  spawnCollisionSparks(x, y, z, count = 15) {
    for (let i = 0; i < count; i++) {
      const p = this._sparkPool.acquire(
        x + (Math.random() - 0.5) * 0.5,
        y + Math.random() * 0.3,
        z + (Math.random() - 0.5) * 0.5
      );
      if (p) this._activeSparks.push(p);
    }
  }

  /** Spawn drift smoke burst */
  spawnSmokeBurst(x, z, count = 8) {
    for (let i = 0; i < count; i++) {
      const p = this._smokePool.acquire(
        x + (Math.random() - 0.5) * 3,
        0.3,
        z + (Math.random() - 0.5) * 3,
        0xaaaaaa
      );
      if (p) this._activeSmoke.push(p);
    }
  }
}
