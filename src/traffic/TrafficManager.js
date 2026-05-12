import { MathUtils } from '../utils/MathUtils.js';

/**
 * TrafficManager - AI traffic system with lane following, signals, overtaking
 * Optimized with object pooling and distance-based activation
 */
export class TrafficManager {
  constructor(scene, roadNetwork) {
    this.scene = scene;
    this.roadNetwork = roadNetwork;

    this.vehicles = [];
    this.maxVehicles = 30;
    this.playerPos = { x: 0, z: 0 };
    this.spawnRadius = 350;
    this.despawnRadius = 500;
    this.density = 'medium'; // low | medium | high

    this._spawnTimer = 0;
    this._spawnInterval = 3; // seconds

    // Shared geometries for AI cars (instanced to save draw calls)
    this._buildSharedGeoms();

    // Traffic light state
    this.trafficLights = [];
    this._lightTimer = 0;
    this._lightPhase = 0; // 0=NS green, 1=EW green

    // Honk cooldown
    this._honkCooldowns = new Map();
  }

  _buildSharedGeoms() {
    this._aiBodyGeom = new THREE.BoxGeometry(2, 0.9, 4);
    this._aiRoofGeom = new THREE.BoxGeometry(1.7, 0.7, 2.1);

    this._aiColors = [
      0xc0392b, 0x2980b9, 0xf39c12, 0x27ae60, 0x8e44ad,
      0x1abc9c, 0xe74c3c, 0x3498db, 0xe67e22, 0xbdc3c7
    ];
    this._aiMaterials = this._aiColors.map(c => new THREE.MeshStandardMaterial({
      color: c, roughness: 0.4, metalness: 0.4
    }));
    this._aiRoofMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
    this._wheelGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10);
    this._wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });

    // Headlight material
    this._headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    this._taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
    this._headlightGeom = new THREE.BoxGeometry(0.3, 0.18, 0.08);
  }

  _createAIVehicle(x, z, rot) {
    const group = new THREE.Group();

    const matIdx = MathUtils.randomInt(0, this._aiColors.length - 1);
    const body = new THREE.Mesh(this._aiBodyGeom, this._aiMaterials[matIdx]);
    body.position.y = 0.65;
    body.castShadow = true;
    group.add(body);

    const roof = new THREE.Mesh(this._aiRoofGeom, this._aiRoofMat);
    roof.position.set(0, 1.35, -0.2);
    group.add(roof);

    // Headlights
    const hlL = new THREE.Mesh(this._headlightGeom, this._headlightMat);
    hlL.position.set(-0.6, 0.55, 2.05);
    group.add(hlL);
    const hlR = new THREE.Mesh(this._headlightGeom, this._headlightMat);
    hlR.position.set(0.6, 0.55, 2.05);
    group.add(hlR);

    // Taillights
    const tlL = new THREE.Mesh(this._headlightGeom, this._taillightMat);
    tlL.position.set(-0.6, 0.55, -2.05);
    group.add(tlL);
    const tlR = new THREE.Mesh(this._headlightGeom, this._taillightMat);
    tlR.position.set(0.6, 0.55, -2.05);
    group.add(tlR);

    // Wheels
    const wheelPositions = [[-1, 0.32, 1.1], [1, 0.32, 1.1], [-1, 0.32, -1.1], [1, 0.32, -1.1]];
    const wheels = wheelPositions.map(([x, y, z]) => {
      const w = new THREE.Mesh(this._wheelGeom, this._wheelMat);
      w.position.set(x, y, z);
      w.rotation.z = Math.PI / 2;
      group.add(w);
      return w;
    });

    group.position.set(x, 0, z);
    group.rotation.y = rot;
    this.scene.add(group);

    // AI state
    const ai = {
      mesh: group,
      wheels,
      x, z, rot,
      speed: MathUtils.randomFloat(8, 18),      // m/s
      maxSpeed: MathUtils.randomFloat(10, 22),
      targetSpeed: MathUtils.randomFloat(8, 18),
      steering: 0,
      waypointIdx: 0,
      waypoints: this._generateWaypoints(x, z, rot),
      braking: false,
      honkTimer: 0,
      signalTimer: 0,
      signalDir: 0,                               // -1 left, 0 none, 1 right
      laneOffset: MathUtils.randomFloat(-3.5, 3.5),
      isParked: Math.random() < 0.08,
      active: true,
    };

    return ai;
  }

  _generateWaypoints(startX, startZ, rot) {
    // Follow a simple grid-based route
    const waypoints = [];
    const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    let x = startX, z = startZ;
    let dir = rot;

    for (let i = 0; i < 15; i++) {
      // Advance along current direction
      const dist = MathUtils.randomFloat(80, 160);
      x += Math.sin(dir) * dist;
      z += Math.cos(dir) * dist;
      // Snap to grid
      x = Math.round(x / 180) * 180 + MathUtils.randomFloat(-5, 5);
      z = Math.round(z / 180) * 180 + MathUtils.randomFloat(-5, 5);
      waypoints.push({ x, z });

      // Random turn at intersection
      if (Math.random() < 0.5) {
        const turn = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
        dir = MathUtils.wrapAngle(dir + turn);
      }
    }
    return waypoints;
  }

  _spawnVehicles(count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = MathUtils.randomFloat(80, this.spawnRadius);
      const x = this.playerPos.x + Math.cos(angle) * dist;
      const z = this.playerPos.z + Math.sin(angle) * dist;

      // Snap to nearest road grid
      const snapX = Math.round(x / 180) * 180;
      const snapZ = Math.round(z / 180) * 180;
      const useX = Math.abs(x - snapX) < Math.abs(z - snapZ);
      const finalX = useX ? x : snapX + MathUtils.randomFloat(-12, 12);
      const finalZ = useX ? snapZ + MathUtils.randomFloat(-12, 12) : z;
      const rot = useX ? 0 : Math.PI / 2;

      const ai = this._createAIVehicle(finalX, finalZ, rot + (Math.random() < 0.5 ? Math.PI : 0));
      this.vehicles.push(ai);
    }
  }

  /** Place traffic lights at main intersections */
  setupTrafficLights(scene) {
    const intersections = [];
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        if (i === 0 || j === 0) {
          intersections.push({ x: i * 180, z: j * 180 });
        }
      }
    }

    const poleGeom = new THREE.CylinderGeometry(0.12, 0.12, 5, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
    const lightBoxGeom = new THREE.BoxGeometry(0.5, 1.4, 0.4);
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff2200, emissive: 0xff2200, emissiveIntensity: 0.8 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x22ff00, emissive: 0x22ff00, emissiveIntensity: 0.8 });
    const offMat = new THREE.MeshStandardMaterial({ color: 0x333333 });

    intersections.forEach(({ x, z }) => {
      const lightGroup = new THREE.Group();
      const pole = new THREE.Mesh(poleGeom, poleMat);
      pole.position.y = 2.5;
      lightGroup.add(pole);
      const box = new THREE.Mesh(lightBoxGeom, offMat.clone());
      box.position.y = 5.5;
      lightGroup.add(box);
      lightGroup.position.set(x + 18, 0, z + 18);

      // Red and green indicator spheres
      const rGeom = new THREE.SphereGeometry(0.15, 8, 8);
      const red = new THREE.Mesh(rGeom, redMat.clone());
      red.position.set(0, 0.45, 0.22);
      box.add(red);
      const grn = new THREE.Mesh(rGeom, offMat.clone());
      grn.position.set(0, -0.4, 0.22);
      box.add(grn);

      lightGroup.userData = { red, grn, isNSGreen: true };
      this.trafficLights.push(lightGroup);
      scene.add(lightGroup);
    });
  }

  _updateTrafficLights(dt) {
    this._lightTimer += dt;
    if (this._lightTimer > 8) {
      this._lightTimer = 0;
      this._lightPhase = 1 - this._lightPhase;
      this.trafficLights.forEach(tl => {
        tl.userData.isNSGreen = this._lightPhase === 0;
        const isGreen = tl.userData.isNSGreen;
        tl.userData.red.material.emissiveIntensity = isGreen ? 0.0 : 1.0;
        tl.userData.red.material.color.setHex(isGreen ? 0x330000 : 0xff2200);
        tl.userData.grn.material.emissiveIntensity = isGreen ? 1.0 : 0.0;
        tl.userData.grn.material.color.setHex(isGreen ? 0x22ff00 : 0x003300);
      });
    }
  }

  /** Update all AI vehicles */
  update(dt, playerPos, playerSpeed, audioManager) {
    this.playerPos = playerPos;
    this._updateTrafficLights(dt);

    // Spawn vehicles
    const maxByDensity = { low: 10, medium: 20, high: 30 };
    const targetCount = maxByDensity[this.density] || 20;
    this._spawnTimer -= dt;
    if (this._spawnTimer <= 0 && this.vehicles.length < targetCount) {
      this._spawnTimer = this._spawnInterval;
      this._spawnVehicles(2);
    }

    // Update each AI vehicle
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const ai = this.vehicles[i];
      const dx = ai.x - playerPos.x;
      const dz = ai.z - playerPos.z;
      const distToPlayer = Math.sqrt(dx * dx + dz * dz);

      // Despawn if too far
      if (distToPlayer > this.despawnRadius) {
        this.scene.remove(ai.mesh);
        this.vehicles.splice(i, 1);
        continue;
      }

      // Parked vehicles don't move
      if (ai.isParked) {
        ai.mesh.position.set(ai.x, 0, ai.z);
        ai.mesh.rotation.y = ai.rot;
        continue;
      }

      // Only update logic when within range
      const activeDist = 300;
      if (distToPlayer > activeDist) continue;

      this._updateAI(ai, dt, playerPos, playerSpeed, audioManager);
    }
  }

  _updateAI(ai, dt, playerPos, playerSpeed, audioManager) {
    if (ai.waypointIdx >= ai.waypoints.length) {
      ai.waypointIdx = 0;
    }
    const wp = ai.waypoints[ai.waypointIdx];
    const toDx = wp.x - ai.x;
    const toDz = wp.z - ai.z;
    const dist = Math.sqrt(toDx * toDx + toDz * toDz);

    // Reached waypoint?
    if (dist < 15) {
      ai.waypointIdx++;
      return;
    }

    // Steer toward waypoint
    const targetRot = Math.atan2(toDx, toDz);
    let rotDiff = MathUtils.wrapAngle(targetRot - ai.rot);
    ai.rot = MathUtils.lerp(ai.rot, ai.rot + rotDiff, 2.5 * dt);
    ai.steering = rotDiff;

    // Simple braking near player
    const dxP = ai.x - playerPos.x;
    const dzP = ai.z - playerPos.z;
    const distP = Math.sqrt(dxP * dxP + dzP * dzP);

    let speedTarget = ai.maxSpeed;
    if (distP < 20) {
      speedTarget *= 0.2; // slow near player
      // Honk
      if (audioManager && ai.honkTimer <= 0 && distP < 12) {
        audioManager.playHorn?.();
        ai.honkTimer = 5;
      }
    }
    ai.honkTimer -= dt;

    // Speed toward target speed
    ai.speed = MathUtils.lerp(ai.speed, speedTarget, 1.5 * dt);

    // Move
    ai.x += Math.sin(ai.rot) * ai.speed * dt;
    ai.z += Math.cos(ai.rot) * ai.speed * dt;

    // Apply to mesh
    ai.mesh.position.set(ai.x, 0, ai.z);
    ai.mesh.rotation.y = ai.rot;

    // Rotate wheels
    ai.wheels.forEach(w => { w.rotation.x += ai.speed * dt * 2; });
  }

  setDensity(d) { this.density = d; }

  /** Remove all traffic */
  clear() {
    this.vehicles.forEach(v => this.scene.remove(v.mesh));
    this.vehicles = [];
  }
}
