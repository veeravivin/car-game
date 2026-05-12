import { MathUtils } from '../utils/MathUtils.js';

/**
 * VehicleRenderer - Creates and manages 3D car mesh, headlights, wheel animation
 */
export class VehicleRenderer {
  constructor(scene, spec, carIndex) {
    this.scene = scene;
    this.spec = spec;
    this.carIndex = carIndex;

    this.mesh = null;
    this.wheels = [];
    this.headlights = [];
    this.taillights = [];
    this.headlightSpots = [];
    this.steeringWheel = null;
    this.bodyMesh = null;
    this.exhaustGroup = null;

    this._build();
  }

  _build() {
    const spec = this.spec;
    this.mesh = new THREE.Group();

    // Body
    const bodyGeo = new THREE.BoxGeometry(2.1, 0.95, 4.2);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      metalness: 0.85,
      roughness: 0.15,
      envMapIntensity: 1.0,
    });
    this.bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.bodyMesh.position.y = 0.75;
    this.bodyMesh.castShadow = true;
    this.mesh.add(this.bodyMesh);

    // Roof
    const roofGeo = new THREE.BoxGeometry(1.85, 0.72, 2.2);
    const roofMat = new THREE.MeshStandardMaterial({ color: spec.color, metalness: 0.7, roughness: 0.2 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 1.55, -0.3);
    roof.castShadow = true;
    this.mesh.add(roof);

    // Windshield (front glass)
    const wMat = new THREE.MeshStandardMaterial({
      color: 0x88ccff,
      transparent: true,
      opacity: 0.45,
      metalness: 0.95,
      roughness: 0.05,
    });
    const winFront = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.72), wMat);
    winFront.position.set(0, 1.45, 0.95);
    winFront.rotation.x = -0.32;
    this.mesh.add(winFront);

    const winRear = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.72), wMat.clone());
    winRear.position.set(0, 1.45, -1.42);
    winRear.rotation.x = 0.32;
    this.mesh.add(winRear);

    // Side windows
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.52), wMat.clone());
    sideWin.position.set(-1.08, 1.42, -0.2);
    sideWin.rotation.y = Math.PI / 2;
    this.mesh.add(sideWin);
    const sideWin2 = sideWin.clone();
    sideWin2.position.set(1.08, 1.42, -0.2);
    this.mesh.add(sideWin2);

    // Wheels
    const wGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.9, roughness: 0.2 });
    const wheelPositions = [
      { x: -1.08, y: 0.36, z: 1.25 },
      { x:  1.08, y: 0.36, z: 1.25 },
      { x: -1.08, y: 0.36, z: -1.25 },
      { x:  1.08, y: 0.36, z: -1.25 },
    ];
    wheelPositions.forEach(p => {
      const wGroup = new THREE.Group();
      const tire = new THREE.Mesh(wGeo, tireMat);
      tire.rotation.z = Math.PI / 2;
      wGroup.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      wGroup.add(rim);
      wGroup.position.set(p.x, p.y, p.z);
      this.mesh.add(wGroup);
      this.wheels.push({ group: wGroup, isRear: p.z < 0 });
    });

    // Headlights
    const hlGeo = new THREE.BoxGeometry(0.32, 0.2, 0.08);
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffcc, emissive: 0xffffcc, emissiveIntensity: 0 });
    const hlL = new THREE.Mesh(hlGeo, hlMat.clone()); hlL.position.set(-0.62, 0.6, 2.12);
    const hlR = new THREE.Mesh(hlGeo, hlMat.clone()); hlR.position.set( 0.62, 0.6, 2.12);
    this.mesh.add(hlL); this.mesh.add(hlR);
    this.headlights = [hlL, hlR];

    // Spotlight headlights
    const spot1 = new THREE.SpotLight(0xffffdd, 0, 80, Math.PI * 0.15, 0.3, 1.5);
    spot1.position.set(-0.62, 0.6, 2.15);
    this.mesh.add(spot1);
    this.headlightSpots.push(spot1);
    const spot2 = new THREE.SpotLight(0xffffdd, 0, 80, Math.PI * 0.15, 0.3, 1.5);
    spot2.position.set(0.62, 0.6, 2.15);
    this.mesh.add(spot2);
    this.headlightSpots.push(spot2);

    // Taillights
    const tlMat = new THREE.MeshStandardMaterial({ color: 0xff1100, emissive: 0xff1100, emissiveIntensity: 0.6 });
    const tlL = new THREE.Mesh(hlGeo, tlMat.clone()); tlL.position.set(-0.62, 0.6, -2.12);
    const tlR = new THREE.Mesh(hlGeo, tlMat.clone()); tlR.position.set( 0.62, 0.6, -2.12);
    this.mesh.add(tlL); this.mesh.add(tlR);
    this.taillights = [tlL, tlR];

    // Exhaust pipes
    this.exhaustGroup = new THREE.Group();
    this.exhaustGroup.position.set(0, 0.35, -2.25);
    this.mesh.add(this.exhaustGroup);
    const exGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.3, 8);
    const exMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.9, roughness: 0.3 });
    const ex1 = new THREE.Mesh(exGeo, exMat);
    ex1.position.set(-0.4, 0, 0); ex1.rotation.x = Math.PI / 2;
    this.exhaustGroup.add(ex1);
    const ex2 = new THREE.Mesh(exGeo, exMat);
    ex2.position.set(0.4, 0, 0); ex2.rotation.x = Math.PI / 2;
    this.exhaustGroup.add(ex2);

    // Interior - steering wheel
    const swGeo = new THREE.TorusGeometry(0.28, 0.04, 7, 14);
    const swMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
    this.steeringWheel = new THREE.Mesh(swGeo, swMat);
    this.steeringWheel.position.set(0, 1.25, 1.55);
    this.steeringWheel.rotation.x = Math.PI / 2.2;
    this.mesh.add(this.steeringWheel);

    // Dash
    const dashGeo = new THREE.BoxGeometry(1.9, 0.28, 0.7);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.position.set(0, 1.0, 1.25);
    this.mesh.add(dash);

    this.scene.add(this.mesh);
  }

  /**
   * Sync visual mesh to physics state
   * @param {VehiclePhysics} physics
   * @param {number} dt
   */
  update(physics, dt) {
    const { position, rotation, bodyRoll, bodyPitch, suspensionOffset,
            wheelSpin, steeringAngle, headlightsOn, isDrifting, isNitroActive,
            throttleInput, speed } = physics;

    // Position and rotation
    this.mesh.position.set(position.x, position.y + suspensionOffset, position.z);
    this.mesh.rotation.y = rotation;
    this.mesh.rotation.z = bodyRoll;
    this.mesh.rotation.x = bodyPitch;

    // Wheel rotation
    this.wheels.forEach((w, i) => {
      w.group.rotation.x = wheelSpin[i];
      // Front wheel steering
      if (!w.isRear) {
        w.group.rotation.y = steeringAngle * 0.85;
      }
    });

    // Steering wheel
    if (this.steeringWheel) {
      this.steeringWheel.rotation.z = steeringAngle * 2.5;
    }

    // Headlights
    const lightIntensity = headlightsOn ? 1.8 : 0;
    const hlEmissive = headlightsOn ? 1.5 : 0;
    this.headlights.forEach(h => h.material.emissiveIntensity = hlEmissive);
    this.headlightSpots.forEach(s => s.intensity = lightIntensity);

    // Taillight brake glow
    const braking = physics.brakeInput > 0.1;
    this.taillights.forEach(t => {
      t.material.emissiveIntensity = braking ? 2.0 : 0.6;
    });

    // Change body color (if modified)
    if (this._pendingColor !== undefined) {
      this.bodyMesh.material.color.setHex(this._pendingColor);
      this._pendingColor = undefined;
    }
  }

  setBodyColor(hex) {
    this._pendingColor = hex;
  }

  setWheelColor(hex) {
    this.wheels.forEach(w => {
      const tire = w.group.children[0];
      if (tire && tire.material) tire.material.color.setHex(hex);
    });
  }

  dispose() {
    this.scene.remove(this.mesh);
  }
}
