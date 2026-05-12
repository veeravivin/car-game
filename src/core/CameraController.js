import { MathUtils } from '../utils/MathUtils.js';

/**
 * CameraController - Multi-mode cinematic camera system
 * Modes: follow, hood, cockpit, orbit, cinematic, drift, topdown
 */
export class CameraController {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;

    // Camera modes
    this.modes = ['follow', 'hood', 'cockpit', 'orbit', 'topdown'];
    this.modeIndex = 0;

    // Smooth camera state
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.currentFOV = 75;
    this.shakeAmount = 0;

    // Orbit camera state
    this.orbitAngle = 0;
    this.orbitElevation = 0.4;
    this.orbitRadius = 12;

    // Cinematic parameters
    this.driftCamShift = 0;   // Shifts camera during drift to show car
    this.speedBlur = 0;

    camera.position.set(0, 8, 15);
    camera.near = 0.3;
    camera.far = 3000;
    camera.updateProjectionMatrix();
  }

  get currentMode() {
    return this.modes[this.modeIndex];
  }

  nextMode() {
    this.modeIndex = (this.modeIndex + 1) % this.modes.length;
  }

  /**
   * Update camera every frame
   * @param {VehiclePhysics} physics
   * @param {number} dt
   */
  update(physics, dt) {
    const car = physics;
    const pos = car.position;
    const rot = car.rotation;
    const speed = car.speedKmh;
    const drift = car.driftFactor;

    // Compute target FOV
    const speedFOV = MathUtils.lerp(72, 95, MathUtils.clamp(speed / 200, 0, 1));
    const driftFOV = drift * 5;
    const targetFOV = speedFOV + driftFOV;
    this.currentFOV = MathUtils.lerp(this.currentFOV, targetFOV, 3 * dt);
    this.camera.fov = this.currentFOV;
    this.camera.updateProjectionMatrix();

    // Drift camera shift for cinematic effect
    const driftShiftTarget = car.isDrifting
      ? (car.steeringAngle > 0 ? 1.5 : -1.5) * drift
      : 0;
    this.driftCamShift = MathUtils.lerp(this.driftCamShift, driftShiftTarget, 3 * dt);

    // Speed camera shake
    const targetShake = MathUtils.clamp(speed / 300, 0, 0.4) + (car.isDrifting ? 0.15 : 0);
    this.shakeAmount = MathUtils.lerp(this.shakeAmount, targetShake, 5 * dt);

    switch (this.currentMode) {
      case 'follow':  this._updateFollow(pos, rot, speed, dt); break;
      case 'hood':    this._updateHood(pos, rot, dt); break;
      case 'cockpit': this._updateCockpit(pos, rot, dt); break;
      case 'orbit':   this._updateOrbit(pos, rot, speed, dt); break;
      case 'topdown': this._updateTopDown(pos, dt); break;
    }

    this._applyShake(dt);
  }

  _updateFollow(pos, rot, speed, dt) {
    // Distance grows slightly at high speed
    const dist = MathUtils.lerp(12, 18, MathUtils.clamp(speed / 200, 0, 1));
    const height = MathUtils.lerp(5, 8, MathUtils.clamp(speed / 200, 0, 1));

    const targetX = pos.x - Math.sin(rot) * dist + Math.cos(rot) * this.driftCamShift;
    const targetZ = pos.z - Math.cos(rot) * dist - Math.sin(rot) * this.driftCamShift;
    const targetY = height;

    // Camera lag — lerp toward target (looser at high speed)
    const lerpFactor = MathUtils.lerp(5, 3, MathUtils.clamp(speed / 200, 0, 1));
    this.camera.position.x = MathUtils.lerp(this.camera.position.x, targetX, lerpFactor * dt);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y, targetY, lerpFactor * dt);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z, targetZ, lerpFactor * dt);

    // Look slightly ahead of car
    const lookAheadDist = MathUtils.lerp(0, 8, MathUtils.clamp(speed / 150, 0, 1));
    const lookX = pos.x + Math.sin(rot) * lookAheadDist;
    const lookZ = pos.z + Math.cos(rot) * lookAheadDist;
    this.camLook.set(lookX, 1.5, lookZ);
    this.camera.lookAt(this.camLook);
  }

  _updateHood(pos, rot, dt) {
    const hoodX = pos.x + Math.sin(rot) * 1.8;
    const hoodZ = pos.z + Math.cos(rot) * 1.8;

    this.camera.position.x = MathUtils.lerp(this.camera.position.x, hoodX, 20 * dt);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y, pos.y + 1.1, 20 * dt);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z, hoodZ, 20 * dt);

    const lookX = pos.x + Math.sin(rot) * 20;
    const lookZ = pos.z + Math.cos(rot) * 20;
    this.camera.lookAt(lookX, pos.y + 1.0, lookZ);
  }

  _updateCockpit(pos, rot, dt) {
    const cockpitX = pos.x + Math.sin(rot) * 0.5;
    const cockpitZ = pos.z + Math.cos(rot) * 0.5;

    this.camera.position.x = MathUtils.lerp(this.camera.position.x, cockpitX, 25 * dt);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y, pos.y + 1.6, 25 * dt);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z, cockpitZ, 25 * dt);

    const lookX = pos.x + Math.sin(rot) * 30;
    const lookZ = pos.z + Math.cos(rot) * 30;
    this.camera.lookAt(lookX, pos.y + 1.4, lookZ);
  }

  _updateOrbit(pos, rot, speed, dt) {
    this.orbitAngle += dt * 0.4;
    const r = this.orbitRadius;
    const el = this.orbitElevation;

    const camX = pos.x + Math.cos(this.orbitAngle) * r;
    const camZ = pos.z + Math.sin(this.orbitAngle) * r;
    const camY = pos.y + r * Math.sin(el);

    this.camera.position.x = MathUtils.lerp(this.camera.position.x, camX, 4 * dt);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y, camY, 4 * dt);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z, camZ, 4 * dt);
    this.camera.lookAt(pos.x, pos.y + 1, pos.z);
  }

  _updateTopDown(pos, dt) {
    this.camera.position.x = MathUtils.lerp(this.camera.position.x, pos.x, 6 * dt);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y, pos.y + 55, 4 * dt);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z, pos.z, 6 * dt);
    this.camera.lookAt(pos.x, pos.y, pos.z);
  }

  _applyShake(dt) {
    if (this.shakeAmount < 0.01) return;
    const s = this.shakeAmount;
    this.camera.position.x += (Math.random() - 0.5) * s * 0.3;
    this.camera.position.y += (Math.random() - 0.5) * s * 0.15;
    this.camera.position.z += (Math.random() - 0.5) * s * 0.3;
  }

  /** Trigger a one-shot impact shake */
  impactShake(intensity = 0.5) {
    this.shakeAmount = Math.min(this.shakeAmount + intensity, 1.5);
  }
}
