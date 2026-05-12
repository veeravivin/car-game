/**
 * MathUtils - Shared mathematical helper functions
 */
export const MathUtils = {
  /** Linear interpolation */
  lerp(a, b, t) {
    return a + (b - a) * Math.min(1, Math.max(0, t));
  },

  /** Smooth step interpolation */
  smoothstep(a, b, t) {
    t = Math.min(1, Math.max(0, t));
    t = t * t * (3 - 2 * t);
    return a + (b - a) * t;
  },

  /** Clamp value between min and max */
  clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  },

  /** Convert degrees to radians */
  degToRad(deg) {
    return deg * (Math.PI / 180);
  },

  /** Convert radians to degrees */
  radToDeg(rad) {
    return rad * (180 / Math.PI);
  },

  /** Random float in range [min, max] */
  randomFloat(min, max) {
    return min + Math.random() * (max - min);
  },

  /** Random integer in range [min, max] inclusive */
  randomInt(min, max) {
    return Math.floor(min + Math.random() * (max - min + 1));
  },

  /** Wrap angle to [-PI, PI] */
  wrapAngle(angle) {
    while (angle > Math.PI) angle -= Math.PI * 2;
    while (angle < -Math.PI) angle += Math.PI * 2;
    return angle;
  },

  /** Distance between two 2D points */
  dist2D(ax, az, bx, bz) {
    return Math.sqrt((ax - bx) ** 2 + (az - bz) ** 2);
  },

  /** Map value from one range to another */
  mapRange(val, inMin, inMax, outMin, outMax) {
    return outMin + ((val - inMin) / (inMax - inMin)) * (outMax - outMin);
  },

  /** Exponential moving average */
  ema(prev, current, alpha) {
    return alpha * current + (1 - alpha) * prev;
  }
};
