/** Keys kept before the expired windows are swept, so that counters cannot fill the memory. */
const SWEEP_ABOVE = 1000;

interface Window {
  readonly start: number;
  used: number;
}

/** At most `limit` uses per key in a window of `windowMs`, opened by the first use. */
export class Quota {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Counts one use of `key` at `now`, in milliseconds. False when the key has none left. */
  take(key: string, now: number): boolean {
    const window = this.windows.get(key);
    if (window === undefined || now - window.start >= this.windowMs) {
      this.sweep(now);
      this.windows.set(key, { start: now, used: 1 });
      return this.limit > 0;
    }
    if (window.used >= this.limit) {
      return false;
    }
    window.used += 1;
    return true;
  }

  private sweep(now: number): void {
    if (this.windows.size < SWEEP_ABOVE) {
      return;
    }
    for (const [key, window] of this.windows) {
      if (now - window.start >= this.windowMs) {
        this.windows.delete(key);
      }
    }
  }

  /** Keys counted now, for the tests of the sweep. */
  get size(): number {
    return this.windows.size;
  }
}
