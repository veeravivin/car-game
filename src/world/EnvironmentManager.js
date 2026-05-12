import { MathUtils } from '../utils/MathUtils.js';

/**
 * EnvironmentManager - Open world environment
 * Day/night cycle, dynamic weather, skybox, street lights, fog, procedural city
 */
export class EnvironmentManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // Time
    this.timeOfDay = 0.35; // 0-1, 0=midnight, 0.5=noon
    this.timeSpeed = 0.0008; // how fast time passes
    this.isRaining = false;
    this.rainIntensity = 0;
    this._rainTimer = MathUtils.randomFloat(30, 120);
    this._weatherTimer = 0;

    // Lights
    this._sun = null;
    this._moon = null;
    this._ambient = null;
    this._hemi = null;
    this._streetLights = [];

    // Sky
    this._sky = null;
    this._clouds = [];
    this._cloudGroup = null;

    // Environment ref objects
    this.ground = null;
    this.buildings = [];  // for collision
    this.roadNetwork = [];

    this._buildScene();
  }

  _buildScene() {
    this._createGround();
    this._createSkyDome();
    this._createLights();
    this._createClouds();
    this._createEnvironmentFog();
    this._createCity();
    this._createStreetLights();
  }

  /* ===================== GROUND ===================== */
  _createGround() {
    const geo = new THREE.PlaneGeometry(3000, 3000, 16, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a5c3a,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.ground = new THREE.Mesh(geo, mat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  /* ===================== SKY DOME ===================== */
  _createSkyDome() {
    const geo = new THREE.SphereGeometry(1400, 32, 16);
    // Vertex colored sky gradient approximation
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x0a1a40) },
        bottomColor: { value: new THREE.Color(0x1a3a6a) },
        sunPos: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color(1, 0.85, 0.5) },
        isNight: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vWorldPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 sunPos;
        uniform vec3 sunColor;
        uniform float isNight;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 sky = mix(bottomColor, topColor, max(h, 0.0));
          // Sun halo
          float sunDot = dot(normalize(vWorldPos), normalize(sunPos));
          float sun = smoothstep(0.998, 1.0, sunDot) * (1.0 - isNight);
          float sunGlow = smoothstep(0.95, 1.0, sunDot) * 0.4 * (1.0 - isNight);
          sky = mix(sky, sunColor, sun + sunGlow * 0.5);
          // Stars at night
          float star = 0.0;
          if (isNight > 0.5) {
            float n = fract(sin(dot(floor(vWorldPos * 150.0), vec3(127.1, 311.7, 74.7))) * 43758.5453);
            star = step(0.985, n) * isNight * max(h, 0.0);
          }
          gl_FragColor = vec4(sky + star * 0.8, 1.0);
        }
      `,
      side: THREE.BackSide,
    });
    this._sky = new THREE.Mesh(geo, mat);
    this.scene.add(this._sky);
  }

  /* ===================== LIGHTING ===================== */
  _createLights() {
    // Ambient
    this._ambient = new THREE.AmbientLight(0xffffff, 0.3);
    this.scene.add(this._ambient);

    // Hemisphere sky/ground
    this._hemi = new THREE.HemisphereLight(0x87ceeb, 0x3d5c3d, 0.4);
    this.scene.add(this._hemi);

    // Sun (directional)
    this._sun = new THREE.DirectionalLight(0xfff5e0, 1.5);
    this._sun.castShadow = true;
    this._sun.shadow.mapSize.width = 2048;
    this._sun.shadow.mapSize.height = 2048;
    this._sun.shadow.camera.near = 0.5;
    this._sun.shadow.camera.far = 600;
    this._sun.shadow.camera.left = -200;
    this._sun.shadow.camera.right = 200;
    this._sun.shadow.camera.top = 200;
    this._sun.shadow.camera.bottom = -200;
    this._sun.shadow.bias = -0.001;
    this.scene.add(this._sun);

    // Moon (dim directional)
    this._moon = new THREE.DirectionalLight(0x8888cc, 0.2);
    this.scene.add(this._moon);
  }

  /* ===================== CLOUDS ===================== */
  _createClouds() {
    this._cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, transparent: true, opacity: 0.85, roughness: 1.0
    });
    const positions = [
      [200, 180, -100], [-150, 160, 200], [400, 190, 300],
      [-300, 170, -250], [50, 175, 400], [-400, 165, 100],
      [250, 185, -400], [-100, 175, -350],
    ];
    positions.forEach(([x, y, z]) => {
      const cloudGroup = new THREE.Group();
      const puffCount = MathUtils.randomInt(3, 6);
      for (let i = 0; i < puffCount; i++) {
        const r = MathUtils.randomFloat(18, 35);
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(r, 8, 6),
          cloudMat.clone()
        );
        puff.position.set(
          MathUtils.randomFloat(-40, 40),
          MathUtils.randomFloat(-10, 10),
          MathUtils.randomFloat(-20, 20)
        );
        cloudGroup.add(puff);
      }
      cloudGroup.position.set(x, y, z);
      cloudGroup.userData = {
        baseY: y,
        speed: MathUtils.randomFloat(0.3, 0.8),
        phase: Math.random() * Math.PI * 2,
      };
      this._cloudGroup.add(cloudGroup);
      this._clouds.push(cloudGroup);
    });
    this.scene.add(this._cloudGroup);
  }

  /* ===================== FOG ===================== */
  _createEnvironmentFog() {
    this.scene.fog = new THREE.FogExp2(0xaabbcc, 0.0008);
  }

  /* ===================== CITY PROCEDURAL ===================== */
  _createCity() {
    // Roads + buildings + road markings
    this._createRoads();
    this._createBuildings();
    this._createRoadMarkings();
  }

  _createRoads() {
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x2a2a2e,
      roughness: 0.95,
      metalness: 0.0,
    });
    // Helper
    const addRoad = (x, z, w, h, rotY = 0) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const m = new THREE.Mesh(geo, roadMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rotY;
      m.position.set(x, 0.01, z);
      m.receiveShadow = true;
      this.scene.add(m);
      this.roadNetwork.push(m);
    };

    // Main cross
    addRoad(0, 0, 1600, 32, 0);
    addRoad(0, 0, 32, 1600, 0);

    // Grid streets
    for (let i = -5; i <= 5; i++) {
      if (i === 0) continue;
      addRoad(0, i * 180, 1600, 22, 0);
      addRoad(i * 180, 0, 22, 1600, 0);
    }

    // Ring road
    this._createRingRoad(450, 28);
    this._createRingRoad(250, 22);
  }

  _createRingRoad(radius, width) {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.95 });
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1) / segs) * Math.PI * 2;
      const x1 = Math.cos(a1) * radius, z1 = Math.sin(a1) * radius;
      const x2 = Math.cos(a2) * radius, z2 = Math.sin(a2) * radius;
      const len = Math.sqrt((x2 - x1) ** 2 + (z2 - z1) ** 2);
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      const rot = Math.atan2(x2 - x1, z2 - z1);
      const geo = new THREE.PlaneGeometry(len + 0.5, width);
      const seg = new THREE.Mesh(geo, roadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = rot;
      seg.position.set(mx, 0.01, mz);
      seg.receiveShadow = true;
      this.scene.add(seg);
    }
  }

  _createRoadMarkings() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dashLen = 5, dashW = 0.25, gap = 10;

    // Main roads
    for (let i = -500; i < 500; i += dashLen + gap) {
      const geo = new THREE.PlaneGeometry(dashLen, dashW);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(i, 0.03, 0);
      this.scene.add(m);

      const m2 = new THREE.Mesh(geo, mat);
      m2.rotation.x = -Math.PI / 2;
      m2.rotation.z = Math.PI / 2;
      m2.position.set(0, 0.03, i);
      this.scene.add(m2);
    }
  }

  _createBuildings() {
    // Downtown skyscrapers
    for (let i = 0; i < 18; i++) {
      const w = MathUtils.randomFloat(20, 35);
      const d = MathUtils.randomFloat(20, 35);
      const h = MathUtils.randomFloat(60, 150);
      this._addBuilding(
        MathUtils.randomFloat(-250, 250),
        MathUtils.randomFloat(-250, 250),
        w, h, d, 0x3a3a4a
      );
    }

    // Districts
    const blockSpacing = 180;
    for (let bx = -4; bx <= 4; bx++) {
      for (let bz = -4; bz <= 4; bz++) {
        if (Math.abs(bx) < 2 && Math.abs(bz) < 2) continue;
        const cx = bx * blockSpacing;
        const cz = bz * blockSpacing;
        const count = MathUtils.randomInt(4, 7);
        for (let k = 0; k < count; k++) {
          const w = MathUtils.randomFloat(10, 25);
          const d = MathUtils.randomFloat(10, 25);
          const h = MathUtils.randomFloat(10, 50);
          this._addBuilding(
            cx + MathUtils.randomFloat(-60, 60),
            cz + MathUtils.randomFloat(-60, 60),
            w, h, d
          );
        }
      }
    }

    // Add trees
    this._createTrees();
  }

  _addBuilding(x, z, w, h, d, colorHex) {
    const col = colorHex || this._buildingColor();
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.7,
      metalness: 0.1,
    });
    const b = new THREE.Mesh(geo, mat);
    b.position.set(x, h / 2, z);
    b.castShadow = true;
    b.receiveShadow = true;
    this.scene.add(b);

    // Glowing windows
    this._addWindows(b, w, h, d);

    // Store for collision
    this.buildings.push({
      position: new THREE.Vector3(x, h / 2, z),
      halfW: w / 2 + 1,
      halfD: d / 2 + 1,
    });
  }

  _buildingColor() {
    const colors = [0x3d4455, 0x4a5568, 0x5c6b7a, 0x445566, 0x667788, 0x384050, 0x2d3547];
    return colors[MathUtils.randomInt(0, colors.length - 1)];
  }

  _addWindows(building, w, h, d) {
    const wMat = new THREE.MeshBasicMaterial({
      color: 0xffeeaa,
      transparent: true,
      opacity: 0.85,
    });
    const wGeo = new THREE.PlaneGeometry(1.2, 1.5);
    const floors = Math.floor(h / 4);
    const perFloor = Math.floor(w / 3.5);

    for (let f = 0; f < floors; f++) {
      for (let ww = 0; ww < perFloor; ww++) {
        if (Math.random() < 0.3) continue; // some lights off
        const win = new THREE.Mesh(wGeo, wMat.clone());
        win.position.set(
          -w / 2 + 2 + ww * 3.5,
          -h / 2 + 3 + f * 4,
          d / 2 + 0.05
        );
        building.add(win);
      }
    }
  }

  _createTrees() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.9 });
    const leavesMat = new THREE.MeshStandardMaterial({ color: 0x2d6a2d, roughness: 0.9 });

    for (let i = 0; i < 150; i++) {
      const x = MathUtils.randomFloat(-600, 600);
      const z = MathUtils.randomFloat(-600, 600);
      // Skip on main roads
      if (Math.abs(x) < 20 || Math.abs(z) < 20) continue;

      const group = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 4, 7), trunkMat);
      trunk.position.y = 2;
      group.add(trunk);
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(MathUtils.randomFloat(2.5, 4), 7, 6), leavesMat);
      leaves.position.y = 5.5;
      group.add(leaves);
      group.position.set(x, 0, z);
      group.scale.setScalar(MathUtils.randomFloat(0.7, 1.3));
      this.scene.add(group);
    }
  }

  /* ===================== STREET LIGHTS ===================== */
  _createStreetLights() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.8 });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });

    const positions = [];
    for (let i = -5; i <= 5; i++) {
      for (let j = -5; j <= 5; j++) {
        if (i === 0 && j === 0) continue; // Skip origin where player spawns
        if (i === 0 || j === 0) {
          positions.push([i * 180, j * 180]);
        }
      }
    }
    // Main road lights
    for (let x = -600; x <= 600; x += 40) {
      positions.push([x, 20]);
      positions.push([x, -20]);
      positions.push([20, x]);
      positions.push([-20, x]);
    }

    positions.forEach(([x, z]) => {
      const group = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 8, 6), poleMat);
      pole.position.y = 4;
      group.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.5), lightMat);
      head.position.set(0.6, 8.2, 0);
      group.add(head);
      group.position.set(x, 0, z);

      // Point light (only emit at night - managed by day cycle)
      const ptLight = new THREE.PointLight(0xffee88, 0, 35, 1.8);
      ptLight.position.set(x + 0.6, 8, z);
      this.scene.add(ptLight);
      this._streetLights.push({ group, ptLight });
      this.scene.add(group);
    });
  }

  /* ===================== DAY/NIGHT & WEATHER ===================== */

  /**
   * Main update — call every frame
   * @param {number} dt
   * @param {Object} playerPos
   */
  update(dt, playerPos) {
    // Advance time
    this.timeOfDay = (this.timeOfDay + this.timeSpeed * dt) % 1.0;
    this._updateSkyAndLighting();
    this._updateClouds(dt, playerPos);
    this._updateWeather(dt);
    this._updateStreetLights();
    this._updateFog();
    this._followPlayer(playerPos);
  }

  _sunAngle() {
    // Maps timeOfDay 0-1 to a circular sun path
    return (this.timeOfDay - 0.5) * Math.PI * 2;
  }

  _updateSkyAndLighting() {
    const t = this.timeOfDay;
    // Is it daytime?
    const isDaytime = t > 0.2 && t < 0.8;
    const dawnDusk = Math.min(
      MathUtils.clamp((t - 0.2) / 0.1, 0, 1),
      MathUtils.clamp((0.8 - t) / 0.1, 0, 1)
    );
    const isNight = !isDaytime;

    // Sun position
    const sunAngle = this._sunAngle();
    const sunX = Math.sin(sunAngle) * 300;
    const sunY = Math.cos(sunAngle) * 200;
    this._sun.position.set(sunX, sunY, 100);

    // Moon (opposite)
    this._moon.position.set(-sunX, -sunY, -100);

    // Sky colors
    const skyTop = isDaytime
      ? new THREE.Color().setHSL(0.6, 0.7, 0.4 + dawnDusk * 0.2)
      : new THREE.Color(0x050a20);
    const skyBot = isDaytime
      ? new THREE.Color().setHSL(dawnDusk < 0.5 ? 0.08 : 0.55, 0.5, 0.5)
      : new THREE.Color(0x0a0a25);

    if (this._sky.material.uniforms) {
      this._sky.material.uniforms.topColor.value = skyTop;
      this._sky.material.uniforms.bottomColor.value = skyBot;
      this._sky.material.uniforms.sunPos.value.set(sunX, sunY, 100).normalize();
      this._sky.material.uniforms.isNight.value = isNight ? 1.0 : 0.0;
    }

    // Light intensities
    const sunIntensity = isDaytime ? MathUtils.clamp(dawnDusk * 1.8, 0.1, 1.6) : 0;
    this._sun.intensity = sunIntensity;
    this._moon.intensity = isNight ? 0.25 : 0;
    this._ambient.intensity = isDaytime ? 0.25 + dawnDusk * 0.15 : 0.05;
    this._hemi.intensity = isDaytime ? 0.35 + dawnDusk * 0.2 : 0.08;

    // Sun color
    if (dawnDusk < 0.5) {
      this._sun.color.setHSL(0.08, 0.9, 0.65 + dawnDusk); // Orange sunrise
    } else {
      this._sun.color.setHSL(0.6, 0.1, 0.9); // White midday
    }

    // Tone mapping exposure
    this.renderer.toneMappingExposure = isDaytime ? 1.0 + dawnDusk * 0.3 : 0.5;
  }

  _updateClouds(dt, playerPos) {
    this._clouds.forEach((c, i) => {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 700) c.position.x = -700;
      // Subtle bob
      c.position.y = c.userData.baseY + Math.sin(c.userData.phase + Date.now() * 0.0002) * 5;
      c.userData.phase += dt * 0.1;
    });
  }

  _updateWeather(dt) {
    this._weatherTimer += dt;
    this._rainTimer -= dt;

    if (this._rainTimer <= 0) {
      this.isRaining = !this.isRaining;
      this._rainTimer = MathUtils.randomFloat(this.isRaining ? 20 : 60, this.isRaining ? 60 : 180);
    }

    // Ramp rain intensity
    const targetIntensity = this.isRaining ? 1.0 : 0.0;
    this.rainIntensity = MathUtils.lerp(this.rainIntensity, targetIntensity, 0.5 * dt);
  }

  _updateStreetLights() {
    const t = this.timeOfDay;
    const isNight = t < 0.2 || t > 0.78;
    this._streetLights.forEach(({ ptLight }) => {
      ptLight.intensity = isNight ? MathUtils.lerp(ptLight.intensity, 1.2, 0.05) : 0;
    });
  }

  _updateFog() {
    const fog = this.scene.fog;
    if (!fog) return;
    const t = this.timeOfDay;
    const isNight = t < 0.2 || t > 0.78;
    let density = this.isRaining ? 0.003 : (isNight ? 0.0012 : 0.0006);
    fog.density = MathUtils.lerp(fog.density, density, 0.02);
    const fogColor = isNight ? new THREE.Color(0x050a20) : (this.isRaining ? new THREE.Color(0x778899) : new THREE.Color(0xaabbcc));
    fog.color.lerp(fogColor, 0.02);
    this.scene.background = fog.color;
  }

  _followPlayer(playerPos) {
    // Move cloud group loosely with player for infinite feel
    this._cloudGroup.position.x = MathUtils.lerp(this._cloudGroup.position.x, playerPos.x, 0.001);
    this._cloudGroup.position.z = MathUtils.lerp(this._cloudGroup.position.z, playerPos.z, 0.001);
  }

  /** Check AABB collision against buildings */
  checkBuildingCollision(px, pz) {
    for (const b of this.buildings) {
      const dx = px - b.position.x;
      const dz = pz - b.position.z;
      if (Math.abs(dx) < b.halfW && Math.abs(dz) < b.halfD) {
        // Return collision normal
        const overlapX = b.halfW - Math.abs(dx);
        const overlapZ = b.halfD - Math.abs(dz);
        if (overlapX < overlapZ) {
          return { hit: true, nx: Math.sign(dx), nz: 0 };
        } else {
          return { hit: true, nx: 0, nz: Math.sign(dz) };
        }
      }
    }
    return { hit: false };
  }

  /** Check world boundary */
  checkBoundary(px, pz) {
    const B = 550;
    if (Math.abs(px) > B || Math.abs(pz) > B) {
      return { hit: true, nx: -Math.sign(px), nz: -Math.sign(pz) };
    }
    return { hit: false };
  }
}
