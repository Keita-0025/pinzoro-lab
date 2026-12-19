import type { Rng } from "@/domain/games/chinchiro/probability";

export const PRESENTATION_FREQUENCY_E2E_FLOW = "presentation-frequency";

const PRESENTATION_FREQUENCY_E2E_SEED = 99;

function createSeededSlotRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isPresentationFrequencyE2eFlow(
  raw: string | readonly string[] | undefined,
  isDev: boolean = typeof __DEV__ !== "undefined" && __DEV__,
): boolean {
  if (!isDev) return false;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === PRESENTATION_FREQUENCY_E2E_FLOW;
}

export function createPresentationFrequencyE2eRng(
  raw: string | readonly string[] | undefined,
  isDev: boolean = typeof __DEV__ !== "undefined" && __DEV__,
): Rng | undefined {
  if (!isPresentationFrequencyE2eFlow(raw, isDev)) {
    return undefined;
  }
  return createSeededSlotRng(PRESENTATION_FREQUENCY_E2E_SEED);
}
