import {
  type ChinchiroHand,
  type DiceRoll,
  evaluateHand,
  resolveMatchup,
} from "@/domain/games/chinchiro/rules";

type ChinchiroRoundPhase = "PARENT_TURN" | "CHILD_TURNS" | "SETTLED";

export interface ChinchiroRoundState {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly phase: ChinchiroRoundPhase;
  readonly activeChildIndex: number;
  readonly rollsUsed: number;
  readonly parentHand: ChinchiroHand | null;
  readonly childHands: Readonly<Record<string, ChinchiroHand>>;
  readonly chipDeltas: Readonly<Record<string, number>>;
}

export interface CreateChinchiroRoundInput {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
  readonly maxRolls?: number;
}

export function createChinchiroRound(input: CreateChinchiroRoundInput): ChinchiroRoundState {
  if (input.childIds.length === 0) {
    throw new Error("子プレイヤーは1名以上必要です");
  }
  if (!Number.isInteger(input.baseBet) || input.baseBet <= 0) {
    throw new Error("基本ベットは正の整数である必要があります");
  }

  return {
    parentId: input.parentId,
    childIds: [...input.childIds],
    baseBet: input.baseBet,
    maxRolls: input.maxRolls ?? 3,
    phase: "PARENT_TURN",
    activeChildIndex: 0,
    rollsUsed: 0,
    parentHand: null,
    childHands: {},
    chipDeltas: {},
  };
}

function settleImmediateForParent(
  state: ChinchiroRoundState,
  parentHand: ChinchiroHand,
): ChinchiroRoundState {
  const deltas: Record<string, number> = { [state.parentId]: 0 };
  const parentWon = parentHand.kind === "PINZORO";
  const transferPerChild = state.baseBet * parentHand.multiplier;

  for (const childId of state.childIds) {
    deltas[childId] = parentWon ? -transferPerChild : transferPerChild;
    deltas[state.parentId] =
      (deltas[state.parentId] ?? 0) + (parentWon ? transferPerChild : -transferPerChild);
  }

  return {
    ...state,
    phase: "SETTLED",
    parentHand,
    rollsUsed: 0,
    chipDeltas: deltas,
  };
}

function settleAllChildren(
  state: ChinchiroRoundState,
  parentHand: ChinchiroHand,
  childHands: Readonly<Record<string, ChinchiroHand>>,
): ChinchiroRoundState {
  const deltas: Record<string, number> = { [state.parentId]: 0 };

  for (const childId of state.childIds) {
    const childHand = childHands[childId];
    if (!childHand) continue;
    const result = resolveMatchup(parentHand, childHand, state.baseBet);
    deltas[childId] = result.childChipDelta;
    deltas[state.parentId] = (deltas[state.parentId] ?? 0) + result.parentChipDelta;
  }

  return {
    ...state,
    phase: "SETTLED",
    childHands,
    rollsUsed: 0,
    chipDeltas: deltas,
  };
}

export function applyRollToRound(state: ChinchiroRoundState, dice: DiceRoll): ChinchiroRoundState {
  if (state.phase === "SETTLED") {
    throw new Error("精算済みのラウンドにはロールできません");
  }

  const hand = evaluateHand(dice);
  const nextRollsUsed = state.rollsUsed + 1;

  if (state.phase === "PARENT_TURN") {
    if (hand.kind === "MENASHI" && nextRollsUsed < state.maxRolls) {
      return { ...state, rollsUsed: nextRollsUsed };
    }
    if (hand.kind === "PINZORO" || hand.kind === "HIFUMI" || hand.kind === "MENASHI") {
      return settleImmediateForParent(state, hand);
    }
    return {
      ...state,
      phase: "CHILD_TURNS",
      parentHand: hand,
      activeChildIndex: 0,
      rollsUsed: 0,
    };
  }

  const activeChildId = state.childIds[state.activeChildIndex];
  if (!activeChildId || !state.parentHand) {
    throw new Error("不正なラウンド状態です");
  }

  if (hand.kind === "MENASHI" && nextRollsUsed < state.maxRolls) {
    return { ...state, rollsUsed: nextRollsUsed };
  }

  const nextChildHands: Record<string, ChinchiroHand> = {
    ...state.childHands,
    [activeChildId]: hand,
  };
  const nextChildIndex = state.activeChildIndex + 1;

  if (nextChildIndex >= state.childIds.length) {
    return settleAllChildren(state, state.parentHand, nextChildHands);
  }

  return {
    ...state,
    childHands: nextChildHands,
    activeChildIndex: nextChildIndex,
    rollsUsed: 0,
  };
}
