export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export type DiceRoll = readonly [DieValue, DieValue, DieValue];

export type ChinchiroHand =
  | { readonly kind: "PINZORO"; readonly rank: 100; readonly multiplier: 5 }
  | {
      readonly kind: "ARASHI";
      readonly value: 2 | 3 | 4 | 5 | 6;
      readonly rank: number;
      readonly multiplier: 3;
    }
  | { readonly kind: "SHIGORO"; readonly rank: 50; readonly multiplier: 2 }
  | {
      readonly kind: "POINT";
      readonly value: DieValue;
      readonly rank: number;
      readonly multiplier: 1;
    }
  | { readonly kind: "MENASHI"; readonly rank: 0; readonly multiplier: 1 }
  | { readonly kind: "HIFUMI"; readonly rank: -10; readonly multiplier: 2 };

export interface MatchupResult {
  readonly winner: "parent" | "child" | "draw";
  readonly childChipDelta: number;
  readonly parentChipDelta: number;
}

export function evaluateHand(dice: DiceRoll): ChinchiroHand {
  const [a, b, c] = [...dice].sort((x, y) => x - y) as [DieValue, DieValue, DieValue];

  if (a === 1 && b === 1 && c === 1) {
    return { kind: "PINZORO", rank: 100, multiplier: 5 };
  }
  if (a === b && b === c) {
    return { kind: "ARASHI", value: a as 2 | 3 | 4 | 5 | 6, rank: 70 + a, multiplier: 3 };
  }
  if (a === 4 && b === 5 && c === 6) {
    return { kind: "SHIGORO", rank: 50, multiplier: 2 };
  }
  if (a === 1 && b === 2 && c === 3) {
    return { kind: "HIFUMI", rank: -10, multiplier: 2 };
  }
  if (a === b) {
    return { kind: "POINT", value: c, rank: 10 + c, multiplier: 1 };
  }
  if (b === c) {
    return { kind: "POINT", value: a, rank: 10 + a, multiplier: 1 };
  }
  return { kind: "MENASHI", rank: 0, multiplier: 1 };
}

export function resolveMatchup(
  parentHand: ChinchiroHand,
  childHand: ChinchiroHand,
  baseBet: number,
): MatchupResult {
  if (parentHand.rank === childHand.rank) {
    return { winner: "draw", childChipDelta: 0, parentChipDelta: 0 };
  }

  if (parentHand.rank > childHand.rank) {
    const multiplier =
      childHand.kind === "HIFUMI"
        ? Math.max(parentHand.multiplier, childHand.multiplier)
        : parentHand.multiplier;
    const transfer = baseBet * multiplier;
    return { winner: "parent", childChipDelta: -transfer, parentChipDelta: transfer };
  }

  const multiplier =
    parentHand.kind === "HIFUMI"
      ? Math.max(parentHand.multiplier, childHand.multiplier)
      : childHand.multiplier;
  const transfer = baseBet * multiplier;
  return { winner: "child", childChipDelta: transfer, parentChipDelta: -transfer };
}
