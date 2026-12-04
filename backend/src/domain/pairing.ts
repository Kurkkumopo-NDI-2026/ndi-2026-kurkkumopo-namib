import type { RandomBytes } from "./ports.js";

/** 32 symbols easy to read on the Minitel and to type: no I, O, 0 or 1. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

/** A fresh pairing code. 256 is a multiple of 32, so each symbol is drawn without bias. */
export function pairingCode(random: RandomBytes): string {
  return Array.from(random(CODE_LENGTH), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/** A code as typed by someone: case and surrounding spaces do not matter. */
export function normalizeCode(text: string): string {
  return text.trim().toUpperCase();
}
