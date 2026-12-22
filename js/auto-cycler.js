/**
 * Non-repeating per-stroke cycler for Auto mode.
 * Guarantees every consecutive brush stroke receives a different sound & color
 * (from the 8 instruments) and a different visual design (from the 6 blooming designs),
 * while keeping the brush ribbon always enabled.
 */

import { AUTO_OBJECT_DESIGNS, INSTRUMENTS } from './config.js';

function shuffleCopy(items, rng = Math.random) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class NonRepeatingBag {
  constructor(items, rng = Math.random) {
    this._items = items.slice();
    this._rng = rng;
    this._bag = [];
    this._last = null;
  }

  next() {
    if (this._items.length === 0) return null;
    if (this._items.length === 1) {
      this._last = this._items[0];
      return this._last;
    }

    if (this._bag.length === 0) {
      this._bag = shuffleCopy(this._items, this._rng);
      // Avoid immediate repeat across bag boundary
      if (this._last !== null && this._bag[this._bag.length - 1] === this._last) {
        const swapIdx = 0;
        const lastIdx = this._bag.length - 1;
        [this._bag[swapIdx], this._bag[lastIdx]] = [
          this._bag[lastIdx],
          this._bag[swapIdx],
        ];
      }
    }

    const picked = this._bag.pop();
    this._last = picked;
    return picked;
  }

  reset() {
    this._bag = [];
    this._last = null;
  }
}

export class AutoStrokeCycler {
  constructor({
    voiceIds = INSTRUMENTS.map((i) => i.id),
    designs = AUTO_OBJECT_DESIGNS,
    rng = Math.random,
  } = {}) {
    this._voiceBag = new NonRepeatingBag(voiceIds, rng);
    this._designBag = new NonRepeatingBag(designs, rng);
  }

  nextStroke() {
    return {
      voiceId: this._voiceBag.next(),
      designType: this._designBag.next(),
      ribbon: true,
    };
  }

  reset() {
    this._voiceBag.reset();
    this._designBag.reset();
  }
}
