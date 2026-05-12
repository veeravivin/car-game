import { MathUtils } from '../utils/MathUtils.js';

/**
 * VehiclePhysics - Semi-realistic vehicle physics engine
 * Implements: weight transfer, suspension, tire grip curves, drift, ABS,
 * gearbox simulation, torque curves, engine braking, RPM simulation
 */
export class VehiclePhysics {
  /**
   * @param {Object} spec - Vehicle specification from VEHICLE_SPECS
   */
  constructor(spec) {
    this.spec = spec;

    // --- State ---
    this.speed = 0;            // m/s (internal)
    this.speedKmh = 0;         // km/h (display)
    this.rotation = 0;         // yaw radians
    this.position = { x: 0, y: 0, z: 0 };

    // Suspension / body
    this.suspensionOffset = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.suspensionVelocity = 0;

    // Drivetrain
    this.rpm = 800;
    this.gear = 1;
    this.isReversing = false;
    this.throttleInput = 0;
    this.brakeInput = 0;

    // Steering
    this.steeringAngle = 0;    // current actual steering (rad)
    this.steeringInput = 0;    // target from input

    // Drift
    this.driftFactor = 0;
    this.isDrifting = false;
    this.slipAngle = 0;        // lateral slip angle
    this.lateralVelocity = { x: 0, z: 0 };

    // Nitro
    this.nitroAmount = 100;
    this.isNitroActive = false;

    // Fuel
    this.fuel = 100;

    // Damage
    this.damage = 0;

    // Wheel states
    this.wheelSpin = [0, 0, 0, 0];   // individual wheel rotation
    this.wheelSlip = [0, 0, 0, 0];   // individual wheel slip (0-1)

    // Skid marks
    this.skidActive = false;

    // Headlights
    this.headlightsOn = false;

    // Torque curve cache
    this._torqueCurve = this._buildTorqueCurve();
  }

  /** Build a simple torque curve from the spec */
  _buildTorqueCurve() {
    const { idleRPM, peakTorqueRPM, redlineRPM, maxTorque } = this.spec;
    return (rpm) => {
      if (rpm < idleRPM) return maxTorque * 0.3;
      if (rpm < peakTorqueRPM) {
        const t = (rpm - idleRPM) / (peakTorqueRPM - idleRPM);
        return MathUtils.smoothstep(0.3, 1.0, t) * maxTorque;
      }
      if (rpm < redlineRPM) {
        const t = (rpm - peakTorqueRPM) / (redlineRPM - peakTorqueRPM);
        return MathUtils.lerp(1.0, 0.6, t) * maxTorque;
      }
      return maxTorque * 0.3; // Fuel cut
    };
  }

  /** Gear ratio table */
  get gearRatios() {
    return this.spec.gearRatios;
  }

  get currentGearRatio() {
    return this.gearRatios[this.gear] || 1;
  }

  get gearLabel() {
    if (this.isReversing) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  /**
   * Main physics update — call every frame
   * @param {number} dt - Delta time in seconds
   * @param {InputManager} input
   */
  update(dt, input) {
    if (dt <= 0 || dt > 0.1) return; // Guard against huge dt spikes

    this._updateDrivetrain(dt, input);
    this._updateSteering(dt, input);
    this._updateDrift(dt, input);
    this._updateSuspension(dt);
    this._updatePosition(dt);
    this._updateNitro(dt, input);
    this._updateFuel(dt);
    this._updateWheels(dt);
    this._updateDisplay();
  }

  _updateDrivetrain(dt, input) {
    const { spec } = this;
    this.throttleInput = MathUtils.lerp(this.throttleInput, input.throttle, 8 * dt);
    this.brakeInput = MathUtils.lerp(this.brakeInput, input.brake, 10 * dt);

    // Determine direction
    if (input.brake > 0.1 && this.speed < 1) {
      this.isReversing = true;
    }
    if (this.throttleInput > 0.1) {
      this.isReversing = false;
    }

    // Torque → acceleration
    const torque = this._torqueCurve(this.rpm) * this.throttleInput;
    const driveForce = (torque * this.currentGearRatio * spec.finalDrive) / spec.wheelRadius;
    const direction = this.isReversing ? -1 : 1;

    // ABS-simulated braking
    const brakingForce = this.brakeInput * spec.brakeForce * (1 + this.damage * -0.002);
    const absSlip = Math.abs(this.speed) > 1;

    // Aerodynamic drag
    const drag = spec.dragCoeff * this.speed * Math.abs(this.speed);

    // Rolling resistance
    const rolling = spec.rollingResistance * Math.sign(this.speed);

    // Net force
    let netForce = direction * driveForce - drag - rolling;

    // Nitro boost
    if (this.isNitroActive && this.nitroAmount > 0) {
      netForce += spec.nitroForce;
    }

    // Braking
    if (absSlip) {
      netForce -= brakingForce * Math.sign(this.speed);
    }

    // Handbrake (rear wheel lock)
    if (input.handbrake && Math.abs(this.speed) > 0.5) {
      netForce -= spec.handbrakeForce * Math.sign(this.speed);
    }

    // Engine braking when releasing throttle
    if (this.throttleInput < 0.1 && !this.brakeInput && Math.abs(this.speed) > 0.5) {
      netForce -= spec.engineBraking * Math.sign(this.speed);
    }

    // Apply force
    this.speed += (netForce / spec.mass) * dt;

    // Auto shift gears
    this._autoShift();

    // Update RPM
    const targetRPM = Math.abs(this.speed) / spec.wheelRadius * this.currentGearRatio * spec.finalDrive * (60 / (2 * Math.PI));
    const idleRPM = spec.idleRPM;
    this.rpm = MathUtils.lerp(this.rpm, Math.max(idleRPM, Math.min(spec.redlineRPM, targetRPM + this.throttleInput * 800)), 4 * dt);

    // Clamp speed
    this.speed = MathUtils.clamp(this.speed, -spec.maxReverseSpeed, spec.topSpeed);
  }

  _autoShift() {
    const { spec } = this;
    if (this.isReversing) { this.gear = 1; return; }
    const upRPM = spec.shiftUpRPM;
    const downRPM = spec.shiftDownRPM;
    if (this.rpm > upRPM && this.gear < spec.gearRatios.length - 1) {
      this.gear++;
    } else if (this.rpm < downRPM && this.gear > 1) {
      this.gear--;
    }
  }

  _updateSteering(dt, input) {
    const { spec } = this;
    const speedFactor = MathUtils.clamp(Math.abs(this.speed) / spec.topSpeed, 0, 1);
    // Speed-sensitive steering: wide at low speed, tight at high speed
    const maxAngle = MathUtils.lerp(spec.maxSteerAngle, spec.maxSteerAngle * 0.3, speedFactor);
    this.steeringInput = input.steerAxis;
    const targetAngle = this.steeringInput * maxAngle;
    // Smooth steering response
    this.steeringAngle = MathUtils.lerp(this.steeringAngle, targetAngle, spec.steerSpeed * dt);
    // Return to center when no input
    if (Math.abs(this.steeringInput) < 0.05) {
      this.steeringAngle *= (1 - spec.steerReturn * dt);
    }
  }

  _updateDrift(dt, input) {
    const { spec } = this;
    const absSpeed = Math.abs(this.speed);

    // Slip angle calculation
    const lateralG = Math.abs(this.steeringAngle) * absSpeed;
    const gripThreshold = spec.gripThreshold * (1 - this.damage * 0.003);

    // Handbrake or high speed cornering induces drift
    const induceDrift = (input.handbrake && absSpeed > 5) ||
      (input.drift && absSpeed > 8) ||
      lateralG > gripThreshold;

    if (induceDrift) {
      this.driftFactor = MathUtils.lerp(this.driftFactor, 1.0, spec.driftBuildup * dt);
      this.isDrifting = this.driftFactor > 0.3;
    } else {
      this.driftFactor = MathUtils.lerp(this.driftFactor, 0, spec.driftDecay * dt);
      if (this.driftFactor < 0.05) {
        this.isDrifting = false;
        this.driftFactor = 0;
      }
    }

    // Compute wheel slip per wheel
    const rearSlip = this.driftFactor;
    this.wheelSlip[0] = this.wheelSlip[1] = rearSlip * 0.2; // front (mild)
    this.wheelSlip[2] = this.wheelSlip[3] = rearSlip;       // rear (main)
    this.skidActive = rearSlip > 0.35;
  }

  _updateSuspension(dt) {
    const { spec } = this;
    const targetOffset = this.driftFactor * -0.05; // compress on drift
    const bodyRollTarget = -this.steeringAngle * (Math.abs(this.speed) / spec.topSpeed) * 0.15;
    const bodyPitchTarget = (this.throttleInput - this.brakeInput) * (Math.abs(this.speed) / spec.topSpeed) * 0.05;

    this.suspensionOffset = MathUtils.lerp(this.suspensionOffset, targetOffset, 8 * dt);
    this.bodyRoll = MathUtils.lerp(this.bodyRoll, bodyRollTarget, 6 * dt);
    this.bodyPitch = MathUtils.lerp(this.bodyPitch, bodyPitchTarget, 5 * dt);
  }

  _updatePosition(dt) {
    const { spec } = this;

    // Yaw change from steering (Ackermann model)
    if (Math.abs(this.speed) > 0.2) {
      const wheelbase = spec.wheelbase;
      const yawRate = (this.speed * Math.tan(this.steeringAngle)) / wheelbase;
      this.rotation += yawRate * dt;
    }

    // Apply drift momentum
    const driftAngleOffset = this.isDrifting
      ? (this.steeringAngle > 0 ? 0.4 : -0.4) * this.driftFactor
      : 0;

    const moveAngle = this.rotation + driftAngleOffset;
    this.position.x += Math.sin(moveAngle) * this.speed * dt;
    this.position.z += Math.cos(moveAngle) * this.speed * dt;
  }

  _updateNitro(dt, input) {
    if (input.nitro && this.nitroAmount > 0) {
      this.isNitroActive = true;
      this.nitroAmount = Math.max(0, this.nitroAmount - 20 * dt);
    } else {
      this.isNitroActive = false;
    }
    // Recharge slowly when not in use
    if (!this.isNitroActive) {
      this.nitroAmount = Math.min(100, this.nitroAmount + 5 * dt);
    }
  }

  _updateFuel(dt) {
    // Fuel consumption based on RPM and throttle
    const consumption = (this.rpm / this.spec.redlineRPM) * this.throttleInput * this.spec.fuelConsumption * dt;
    this.fuel = Math.max(0, this.fuel - consumption);
  }

  _updateWheels(dt) {
    const speed = Math.abs(this.speed);
    for (let i = 0; i < 4; i++) {
      this.wheelSpin[i] += speed * dt * 2;
    }
  }

  _updateDisplay() {
    this.speedKmh = Math.abs(this.speed) * 3.6;
  }

  /** Apply collision response (external call from collision system) */
  applyCollision(normalX, normalZ, restitution = 0.4) {
    // Reflect velocity along collision normal
    const dot = Math.sin(this.rotation) * normalX + Math.cos(this.rotation) * normalZ;
    this.speed *= -(restitution);
    this.position.x += normalX * 1.5;
    this.position.z += normalZ * 1.5;
    this.damage = Math.min(100, this.damage + Math.abs(dot) * 8);
  }

  /** Teleport car to position/rotation */
  setTransform(x, z, rot = 0) {
    this.position.x = x;
    this.position.z = z;
    this.rotation = rot;
    this.speed = 0;
    this.rpm = this.spec.idleRPM;
  }
}

/* ============================================================
 *  VEHICLE SPECIFICATIONS
 * ============================================================ */
export const VEHICLE_SPECS = {
  sports: {
    name: 'Sports Car',
    image: 'sportscar.png',
    color: 0xe8142a,
    mass: 1200,
    topSpeed: 85,          // m/s ≈ 306 km/h
    maxReverseSpeed: 15,
    maxTorque: 480,
    idleRPM: 900,
    peakTorqueRPM: 4500,
    redlineRPM: 8000,
    shiftUpRPM: 7200,
    shiftDownRPM: 2000,
    gearRatios: [0, 3.2, 2.1, 1.5, 1.1, 0.85, 0.68], // idx 0 unused
    finalDrive: 3.7,
    wheelRadius: 0.33,
    wheelbase: 2.5,
    brakeForce: 12000,
    handbrakeForce: 8000,
    engineBraking: 1500,
    dragCoeff: 0.28,
    rollingResistance: 150,
    gripThreshold: 8,
    maxSteerAngle: 0.55,
    steerSpeed: 7,
    steerReturn: 5,
    driftBuildup: 1.8,
    driftDecay: 2.5,
    suspensionStiffness: 28000,
    nitroForce: 8000,
    fuelConsumption: 0.4,
    price: 0,
    unlocked: true,
    model: 'free_1975_porsche_911_930_turbo/scene.gltf',
  },

  muscle: {
    name: 'Muscle Car',
    image: 'muscularcar.png',
    color: 0x1a3de8,
    mass: 1650,
    topSpeed: 70,
    maxReverseSpeed: 12,
    maxTorque: 620,
    idleRPM: 700,
    peakTorqueRPM: 3800,
    redlineRPM: 6500,
    shiftUpRPM: 5800,
    shiftDownRPM: 1800,
    gearRatios: [0, 2.9, 2.1, 1.6, 1.25, 1.0, 0.8],
    finalDrive: 3.9,
    wheelRadius: 0.36,
    wheelbase: 2.9,
    brakeForce: 9000,
    handbrakeForce: 10000,
    engineBraking: 1800,
    dragCoeff: 0.36,
    rollingResistance: 200,
    gripThreshold: 6,
    maxSteerAngle: 0.48,
    steerSpeed: 5,
    steerReturn: 4,
    driftBuildup: 2.5,
    driftDecay: 1.8,
    suspensionStiffness: 22000,
    nitroForce: 10000,
    fuelConsumption: 0.7,
    price: 8000,
    unlocked: false,
    model: null,
  },

  racing: {
    name: 'Racing Car',
    image: 'racingcar.png',
    color: 0xf5d500,
    mass: 950,
    topSpeed: 110,
    maxReverseSpeed: 10,
    maxTorque: 520,
    idleRPM: 4000,
    peakTorqueRPM: 9000,
    redlineRPM: 14000,
    shiftUpRPM: 12500,
    shiftDownRPM: 5000,
    gearRatios: [0, 2.7, 2.0, 1.55, 1.2, 0.95, 0.78],
    finalDrive: 4.2,
    wheelRadius: 0.31,
    wheelbase: 2.4,
    brakeForce: 15000,
    handbrakeForce: 7000,
    engineBraking: 2200,
    dragCoeff: 0.23,
    rollingResistance: 120,
    gripThreshold: 11,
    maxSteerAngle: 0.58,
    steerSpeed: 9,
    steerReturn: 7,
    driftBuildup: 1.2,
    driftDecay: 3.5,
    suspensionStiffness: 38000,
    nitroForce: 6000,
    fuelConsumption: 0.9,
    price: 15000,
    unlocked: false,
    model: null,
  },

  suv: {
    name: 'SUV',
    image: 'suv.png',
    color: 0x1e8a3b,
    mass: 2100,
    topSpeed: 50,
    maxReverseSpeed: 12,
    maxTorque: 540,
    idleRPM: 750,
    peakTorqueRPM: 2800,
    redlineRPM: 5500,
    shiftUpRPM: 4800,
    shiftDownRPM: 1500,
    gearRatios: [0, 3.5, 2.4, 1.7, 1.3, 1.0, 0.82],
    finalDrive: 3.5,
    wheelRadius: 0.4,
    wheelbase: 2.85,
    brakeForce: 11000,
    handbrakeForce: 9000,
    engineBraking: 2000,
    dragCoeff: 0.42,
    rollingResistance: 280,
    gripThreshold: 7,
    maxSteerAngle: 0.42,
    steerSpeed: 4,
    steerReturn: 3.5,
    driftBuildup: 1.0,
    driftDecay: 3.0,
    suspensionStiffness: 26000,
    nitroForce: 7000,
    fuelConsumption: 0.6,
    price: 6000,
    unlocked: false,
    model: null,
  },

  truck: {
    name: 'Truck',
    image: 'truck.png',
    color: 0xff7a00,
    mass: 3500,
    topSpeed: 40,
    maxReverseSpeed: 8,
    maxTorque: 1200,
    idleRPM: 600,
    peakTorqueRPM: 1800,
    redlineRPM: 3500,
    shiftUpRPM: 3000,
    shiftDownRPM: 1000,
    gearRatios: [0, 5.0, 3.5, 2.5, 1.8, 1.4, 1.1],
    finalDrive: 4.5,
    wheelRadius: 0.5,
    wheelbase: 3.8,
    brakeForce: 18000,
    handbrakeForce: 12000,
    engineBraking: 3000,
    dragCoeff: 0.6,
    rollingResistance: 500,
    gripThreshold: 5,
    maxSteerAngle: 0.38,
    steerSpeed: 3,
    steerReturn: 2.5,
    driftBuildup: 0.7,
    driftDecay: 2.0,
    suspensionStiffness: 40000,
    nitroForce: 5000,
    fuelConsumption: 1.2,
    price: 4000,
    unlocked: false,
    model: null,
  },
};

export const VEHICLE_LIST = Object.entries(VEHICLE_SPECS).map(([key, spec]) => ({ key, ...spec }));
