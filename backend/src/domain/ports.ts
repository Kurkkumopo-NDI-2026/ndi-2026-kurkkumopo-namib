/** Milliseconds since the epoch, like `Date.now`. */
export type Clock = () => number;

/** Cryptographically random bytes, like `crypto.getRandomValues`. */
export type RandomBytes = (size: number) => Uint8Array;

/** Runs `run` once after `ms` milliseconds, like `setTimeout`; the returned function cancels it. */
export type Schedule = (ms: number, run: () => void) => () => void;
