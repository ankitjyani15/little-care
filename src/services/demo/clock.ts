import type { Clock } from '../contracts.ts';

export class SystemClock implements Clock { now(): Date { return new Date(); } }

/** Controllable clock for isolated development simulator and deterministic tests. */
export class ManualClock implements Clock {
  private instant: number;
  constructor(initial: Date) { this.instant = initial.getTime(); if (!Number.isFinite(this.instant)) throw new Error('Invalid simulator time.'); }
  now(): Date { return new Date(this.instant); }
  set(next: Date): void {
    const value = next.getTime();
    if (!Number.isFinite(value) || value < this.instant) throw new Error('Simulator time must move forward. Reset the simulator to start over.');
    this.instant = value;
  }
  advanceMinutes(minutes: number): void { this.set(new Date(this.instant + minutes * 60_000)); }
  reset(next: Date): void { if (!Number.isFinite(next.getTime())) throw new Error('Invalid simulator time.'); this.instant = next.getTime(); }
}
