/**
 * Small, fast, serializable PRNG (mulberry32).
 *
 * The whole state is a single uint32, which lets the server replay a game
 * from its seed and validate the client's score.
 */
export function nextRandom(state: number): [value: number, nextState: number] {
  let a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, a];
}

export function randomInt(state: number, maxExclusive: number): [value: number, nextState: number] {
  const [value, nextState] = nextRandom(state);
  return [Math.floor(value * maxExclusive), nextState];
}

export function randomSeed(): number {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    cryptoApi.getRandomValues(buffer);
    return buffer[0]! >>> 0;
  }
  return (Math.random() * 0xffffffff) >>> 0;
}
