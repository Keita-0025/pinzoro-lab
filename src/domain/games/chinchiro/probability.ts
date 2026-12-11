import type { DiceRoll, DieValue } from "@/domain/games/chinchiro/rules";

export type Rng = () => number;

export type ReachType = "PINZORO" | "ARASHI" | "SHIGORO" | "HIFUMI" | "NONE";

export interface VitaConfig {
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
}

export function rollDie(rng: Rng = Math.random): DieValue {
  const value = Math.floor(rng() * 6) + 1;
  if (value <= 1) return 1;
  if (value >= 6) return 6;
  return value as DieValue;
}

export function rollThreeDice(rng: Rng = Math.random): DiceRoll {
  return [rollDie(rng), rollDie(rng), rollDie(rng)];
}

export function detectReach(first: DieValue, second: DieValue): ReachType {
  if (first === 1 && second === 1) return "PINZORO";
  if (first === second) return "ARASHI";

  const low = Math.min(first, second);
  const high = Math.max(first, second);

  if (low >= 4 && high <= 6) return "SHIGORO";
  if (low >= 1 && high <= 3) return "HIFUMI";
  return "NONE";
}

export function shouldTriggerVitaChance(
  reach: ReachType,
  config: VitaConfig,
  rng: Rng = Math.random,
): boolean {
  if (!config.allowVita) return false;
  if (reach === "NONE") return false;
  return rng() < config.vitaTriggerRate;
}
