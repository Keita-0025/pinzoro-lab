import {
  CUTIN_DEFINITIONS,
  type CutinKind,
  type CutinProgressionMode,
  type CutinStepMode,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
} from "@/domain/games/chinchiro/cutin.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import type { Rng } from "@/domain/games/chinchiro/probability";
import type { DiceRoll, DieValue } from "@/domain/games/chinchiro/rules";

export type StoppedReels = readonly [DieValue | null, DieValue | null, DieValue | null];

interface CutinStep {
  readonly mode?: CutinStepMode;
  readonly kind: CutinKind;
  readonly message: string;
  readonly placement: CutinBandPlacement | null;
}

export interface CutinTrigger {
  readonly progressionMode: CutinProgressionMode;
  readonly steps: readonly CutinStep[];
  readonly kind: CutinKind;
  readonly timing: CutinTiming;
  readonly message: string;
}

const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

export function enumeratePossibleRolls(stoppedReels: StoppedReels): readonly DiceRoll[] {
  const slot0 = stoppedReels[0] === null ? ALL_DIE_VALUES : [stoppedReels[0]];
  const slot1 = stoppedReels[1] === null ? ALL_DIE_VALUES : [stoppedReels[1]];
  const slot2 = stoppedReels[2] === null ? ALL_DIE_VALUES : [stoppedReels[2]];

  const rolls: DiceRoll[] = [];
  for (const d0 of slot0) {
    for (const d1 of slot1) {
      for (const d2 of slot2) {
        rolls.push([d0, d1, d2]);
      }
    }
  }
  return rolls;
}

export function pickCutinMessage(
  kind: CutinKind,
  rng: Rng = Math.random,
  used?: ReadonlySet<string>,
): string | null {
  const pool = CUTIN_DEFINITIONS[kind].repertoire.filter((msg) => !used?.has(msg));
  const message = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))];
  return message ?? null;
}

export function resolveVitaSpinMsPerFace(kind: CutinKind | null, rng: Rng = Math.random): number {
  if (kind === null) {
    return DEFAULT_VITA_MS_PER_FACE;
  }

  const speed = CUTIN_DEFINITIONS[kind].speed;
  if (speed.kind === "fixed") {
    return speed.msPerFace;
  }

  const span = speed.maxMsPerFace - speed.minMsPerFace + 1;
  const offset = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
  return speed.minMsPerFace + offset;
}
