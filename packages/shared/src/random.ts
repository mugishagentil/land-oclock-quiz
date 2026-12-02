import { CODE_ALPHABET, CODE_LENGTH } from "./constants.js";

/** Uniform random integer in [0, max) from the platform CSPRNG (browser and Node ≥ 19). */
export function randomInt(max: number): number {
  if (max <= 0) throw new RangeError("max must be > 0");
  const limit = Math.floor(0x1_0000_0000 / max) * max; // avoid modulo bias
  const buf = new Uint32Array(1);
  let x: number;
  do {
    globalThis.crypto.getRandomValues(buf);
    x = buf[0]!;
  } while (x >= limit);
  return x % max;
}

/** Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** New 6-character quiz code without look-alike characters. */
export function generateQuizCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}
