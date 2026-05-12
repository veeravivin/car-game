/**
 * ObjectPool - Generic reusable object pool to minimize GC pressure
 * Used for particles, AI vehicles, and other frequently created/destroyed objects
 */
export class ObjectPool {
  constructor(createFn, resetFn, maxSize = 200) {
    this._create = createFn;
    this._reset = resetFn;
    this._pool = [];
    this._active = new Set();
    this._maxSize = maxSize;

    // Pre-warm the pool
    for (let i = 0; i < Math.min(20, maxSize); i++) {
      this._pool.push(this._create());
    }
  }

  /** Acquire an object from the pool */
  acquire(...args) {
    let obj;
    if (this._pool.length > 0) {
      obj = this._pool.pop();
    } else if (this._active.size < this._maxSize) {
      obj = this._create();
    } else {
      return null; // Pool exhausted
    }
    this._reset(obj, ...args);
    this._active.add(obj);
    return obj;
  }

  /** Release object back to pool */
  release(obj) {
    if (!this._active.has(obj)) return;
    this._active.delete(obj);
    this._pool.push(obj);
  }

  /** Get all active objects */
  get active() {
    return this._active;
  }

  /** Release all active objects */
  releaseAll() {
    for (const obj of this._active) {
      this._pool.push(obj);
    }
    this._active.clear();
  }

  get stats() {
    return { active: this._active.size, pooled: this._pool.length };
  }
}
