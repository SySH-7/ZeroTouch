export type ViewMode = 'arcade' | 'immersive';
export type PlayState = 'menu' | 'playing' | 'paused' | 'result';
export type Target = { x: number; y: number; z: number; radius: number; rearm: number; slot: number };

export const emitters = [
  { name: 'ARC / 脉冲', capacity: 12, recharge: 1.12 },
  { name: 'PRISM / 棱镜', capacity: 7, recharge: 1.12 },
] as const;

const slots = [
  [-4.15, 2.13, -12.9], [-1.91, 2.88, -16.32], [0.1, 1.70, -12.8],
  [2.70, 2.80, -14.7], [4.64, 2.24, -16.9], [-3.65, 1.50, -18.8],
  [0.15, 3.55, -18.0], [3.8, 1.36, -11.3], [-2.95, 3.56, -19.9],
  [2.12, 1.59, -20.7],
] as const;

export class RangeGame {
  state: PlayState = 'menu';
  view: ViewMode = 'arcade';
  hits = 0;
  shots = 0;
  streak = 0;
  best = 0;
  emitterIndex = 0;
  ammo = emitters.map(item => Number(item.capacity));
  targets: Target[] = [];
  time = 0;
  #readyAt = 0;
  #toolAction = false;
  #pendingCharge: number | null = null;

  get emitter() { return emitters[this.emitterIndex]; }
  get remaining() { return this.ammo[this.emitterIndex]; }
  get accuracy() { return this.shots ? this.hits / this.shots : null; }
  get busy() { return this.#readyAt > this.time; }

  start() {
    this.state = 'playing';
    this.time = 0;
    this.#readyAt = 0;
    this.#toolAction = false;
    this.#pendingCharge = null;
    this.ammo = emitters.map(item => Number(item.capacity));
    this.emitterIndex = 0;
    this.resetStats();
    this.targets = [0, 1, 2, 3, 4].map(slot => this.#target(slot, 0));
  }

  resetStats() { this.shots = this.hits = this.streak = this.best = 0; }

  step(dt: number) {
    if (this.state !== 'playing') return;
    this.time += dt;
    if (this.#pendingCharge !== null && !this.busy) {
      const index = this.#pendingCharge;
      this.ammo[index] = emitters[index].capacity;
      this.#pendingCharge = null;
    }
  }

  shot(trace: () => Target | undefined): 'dry' | 'blocked' | 'hit' | 'miss' {
    if (this.state !== 'playing' || this.busy) return 'blocked';
    if (!this.remaining) return 'dry';
    this.#toolAction = false;
    this.#readyAt = this.time + (this.emitterIndex === 0 ? 0.17 : 0.31);
    this.ammo[this.emitterIndex]--;
    this.shots++;
    const hit = trace();
    if (!hit) {
      this.streak = 0;
      return 'miss';
    }
    this.hits++;
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    const occupied = new Set(this.targets.map(target => target.slot));
    const available = slots.map((_, i) => i).filter(index => !occupied.has(index));
    const nextSlot = available[Math.floor(Math.random() * available.length)];
    this.targets[this.targets.indexOf(hit)] = this.#target(nextSlot, this.time + 0.42);
    return 'hit';
  }

  reload() {
    // Accept reload during the brief post-shot cooldown, while other actions remain exclusive.
    if (this.state !== 'playing' || this.#pendingCharge !== null || (this.busy && this.#toolAction) || this.remaining === this.emitter.capacity) return false;
    this.#pendingCharge = this.emitterIndex;
    this.#readyAt = this.time + this.emitter.recharge;
    return true;
  }

  switch() {
    if (this.state !== 'playing' || this.busy) return false;
    this.emitterIndex = (this.emitterIndex + 1) % emitters.length;
    this.#toolAction = true;
    this.#readyAt = this.time + 0.56;
    return true;
  }

  inspect() {
    if (this.state !== 'playing' || this.busy) return false;
    this.#toolAction = true;
    this.#readyAt = this.time + 1.18;
    return true;
  }

  #target(slot: number, rearm: number): Target {
    const [x, y, z] = slots[slot];
    return { x, y, z, rearm, radius: 0.42, slot };
  }
}
