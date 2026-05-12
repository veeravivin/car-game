/**
 * SaveSystem - Persistent game state using localStorage
 * Saves: car, upgrades, money, missions, settings, controls, graphics quality
 */
export class SaveSystem {
  static SAVE_KEY = 'ets_car_edition_v2';

  static defaultState() {
    return {
      selectedCar: 0,
      money: 5000,
      xp: 0,
      level: 1,
      unlockedCars: [0],
      upgrades: {},
      missions: { completed: [], active: null },
      settings: {
        graphics: 'high',
        sfxVolume: 0.8,
        musicVolume: 0.5,
        trafficDensity: 'medium',
      },
      achievements: [],
      odometer: 0,
      driftScore: 0,
      bestSpeed: 0,
    };
  }

  static save(state) {
    try {
      localStorage.setItem(this.SAVE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.warn('[SaveSystem] Failed to save:', e);
      return false;
    }
  }

  static load() {
    try {
      const raw = localStorage.getItem(this.SAVE_KEY);
      if (!raw) return this.defaultState();
      const saved = JSON.parse(raw);
      // Merge with defaults in case new keys were added
      return Object.assign({}, this.defaultState(), saved);
    } catch (e) {
      console.warn('[SaveSystem] Corrupt save, resetting:', e);
      return this.defaultState();
    }
  }

  static reset() {
    localStorage.removeItem(this.SAVE_KEY);
    return this.defaultState();
  }

  static updateField(key, value) {
    const state = this.load();
    state[key] = value;
    this.save(state);
  }
}
