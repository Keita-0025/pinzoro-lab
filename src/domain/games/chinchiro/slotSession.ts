import {
  type CutinTrigger,
  enumeratePossibleRolls,
  pickBayesianCompatibleRoll,
  resolveVitaSpinMsPerFace,
  rollCutinForTiming,
  type StoppedReels,
  satisfiesAllCutinPromises,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  type CutinKind,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
} from "@/domain/games/chinchiro/cutin.data";
import type {
  PresentationCue,
  ReelIndex,
  ReelRespinReason,
  VitaRuleMode,
} from "@/domain/games/chinchiro/presentation";
import {
  detectReach,
  type ReachType,
  type Rng,
  rollThreeDice,
} from "@/domain/games/chinchiro/probability";
import {
  type ChinchiroHand,
  type DiceRoll,
  type DieValue,
  evaluateHand,
} from "@/domain/games/chinchiro/rules";

type RerollConstraintMode = "preserve_stopped" | "override_stopped";

export const MAX_VITA_TRIGGER_RATE = 0.4;

export interface VitaTargetSpec {
  readonly mode: VitaRuleMode;
  readonly faces: readonly DieValue[];
  readonly reach: ReachType;
}

interface SlotVitaState {
  readonly active: boolean;
  readonly msPerFace: number;
  readonly target: VitaTargetSpec | null;
  readonly missed: boolean;
}

export interface SlotSpinConfig {
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
  readonly firstStopRerollRate?: number;
  readonly secondStopRerollRate?: number;
}

export interface SlotSpinState {
  readonly phase: "idle" | "spinning" | "completed";
  readonly plannedSequence: DiceRoll;
  readonly stoppedReels: StoppedReels;
  readonly stopOrder: readonly ReelIndex[];
  readonly activeCutins: readonly CutinKind[];
  readonly latestCutin: CutinTrigger | null;
  readonly reach: ReachType;
  readonly vita: SlotVitaState;
  readonly finalDice: DiceRoll | null;
  readonly finalHand: ChinchiroHand | null;
  readonly cues: readonly PresentationCue[];
}

export type SlotSpinEvent =
  | { readonly type: "SPIN_START" }
  | { readonly type: "REEL_STOP"; readonly reelIndex: ReelIndex; readonly observedFace?: DieValue }
  | {
      readonly type: "REEL_RESPIN";
      readonly reelIndices: readonly ReelIndex[];
      readonly reason: ReelRespinReason;
      readonly mode: RerollConstraintMode;
    };

export interface SlotSpinTransitionResult {
  readonly state: SlotSpinState;
  readonly emittedCues: readonly PresentationCue[];
}

interface CutinSnapshot {
  readonly activeCutins: readonly CutinKind[];
  readonly latestCutin: CutinTrigger | null;
}

const DEFAULT_REROLL_RATE = 0.35;
const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
const ALL_REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];

export function clampVitaTriggerRate(rate: number): number {
  if (Number.isNaN(rate) || rate <= 0) return 0;
  return Math.min(MAX_VITA_TRIGGER_RATE, rate);
}

const INACTIVE_VITA_STATE: SlotVitaState = {
  active: false,
  msPerFace: DEFAULT_VITA_MS_PER_FACE,
  target: null,
  missed: false,
};

const INITIAL_SLOT_SPIN_STATE: SlotSpinState = {
  phase: "idle",
  plannedSequence: [1, 1, 1],
  stoppedReels: [null, null, null],
  stopOrder: [],
  activeCutins: [],
  latestCutin: null,
  reach: "NONE",
  vita: INACTIVE_VITA_STATE,
  finalDice: null,
  finalHand: null,
  cues: [],
};

export function createInitialSlotSpinState(): SlotSpinState {
  return INITIAL_SLOT_SPIN_STATE;
}

function noOp(state: SlotSpinState): SlotSpinTransitionResult {
  return { state, emittedCues: [] };
}

function shouldTriggerRate(rate: number, rng: Rng): boolean {
  return rate > 0 && (rate >= 1 || rng() < rate);
}

function setStoppedReel(
  stopped: StoppedReels,
  index: ReelIndex,
  value: DieValue | null,
): StoppedReels {
  if (index === 0) return [value, stopped[1], stopped[2]];
  if (index === 1) return [stopped[0], value, stopped[2]];
  return [stopped[0], stopped[1], value];
}

function alignPlannedToStopOrder(roll: DiceRoll, stopOrder: readonly ReelIndex[]): DiceRoll {
  const ordered: DieValue[] = [];
  for (const idx of stopOrder) ordered.push(roll[idx]);
  for (const idx of ALL_REEL_INDICES) {
    if (!stopOrder.includes(idx)) ordered.push(roll[idx]);
  }
  return [ordered[0] ?? roll[0], ordered[1] ?? roll[1], ordered[2] ?? roll[2]];
}

function applyCutinCheck(
  timing: CutinTiming,
  stoppedReels: StoppedReels,
  planned: DiceRoll,
  prev: CutinSnapshot,
  emittedCues: PresentationCue[],
  rng: Rng,
): CutinSnapshot {
  const cutin = rollCutinForTiming(
    timing,
    stoppedReels,
    evaluateHand(planned),
    prev.activeCutins,
    rng,
  );
  if (cutin === null) return { activeCutins: prev.activeCutins, latestCutin: prev.latestCutin };
  emittedCues.push({ type: "CUT_IN", ...cutin });
  return { activeCutins: [...prev.activeCutins, cutin.kind], latestCutin: cutin };
}

function tryRerollInternalDice(
  stoppedReels: StoppedReels,
  stopOrder: readonly ReelIndex[],
  activeCutins: readonly CutinKind[],
  rng: Rng = Math.random,
): DiceRoll | null {
  const compatible = enumeratePossibleRolls(stoppedReels).filter((roll) =>
    satisfiesAllCutinPromises(evaluateHand(roll), activeCutins),
  );
  if (compatible.length === 0) return null;
  const picked = pickBayesianCompatibleRoll(compatible, activeCutins, rng);
  return alignPlannedToStopOrder(picked, stopOrder);
}

export function resolveVitaTarget(
  firstTwo: readonly [DieValue, DieValue],
  _plannedThird: DieValue,
  activeCutins: readonly CutinKind[],
): VitaTargetSpec | null {
  const [d0, d1] = firstTwo;
  const reach = detectReach(d0, d1);
  const hasGuaranteedPositive = activeCutins.some((kind) => kind === "red" || kind === "rainbow");
  if (reach === "HIFUMI" && !hasGuaranteedPositive) {
    return { mode: "avoid", faces: [(6 - d0 - d1) as DieValue], reach };
  }
  if (reach === "PINZORO") return { mode: "hit", faces: [1], reach };
  if (reach === "ARASHI") return { mode: "hit", faces: [d0], reach };
  if (reach === "SHIGORO") return { mode: "hit", faces: [(15 - d0 - d1) as DieValue], reach };

  const latestKind = activeCutins[activeCutins.length - 1];
  if (latestKind === undefined || CUTIN_DEFINITIONS[latestKind].track !== "positive") return null;

  const faces = ALL_DIE_VALUES.filter((face) => {
    const hand = evaluateHand([d0, d1, face]);
    return hand.rank >= 11 && satisfiesAllCutinPromises(hand, activeCutins);
  });
  return faces.length === 0 || faces.length === ALL_DIE_VALUES.length
    ? null
    : { mode: "hit", faces, reach };
}

export function evaluateVitaMissed(target: VitaTargetSpec, actualFace: DieValue): boolean {
  return target.mode === "avoid"
    ? target.faces.includes(actualFace)
    : !target.faces.includes(actualFace);
}

function handleSpinStart(rng: Rng): SlotSpinTransitionResult {
  const plannedSequence = rollThreeDice(rng);
  const stoppedReels: StoppedReels = [null, null, null];
  const emittedCues: PresentationCue[] = [];
  const cutin = applyCutinCheck(
    "spin_start",
    stoppedReels,
    plannedSequence,
    { activeCutins: [], latestCutin: null },
    emittedCues,
    rng,
  );
  return {
    state: {
      ...INITIAL_SLOT_SPIN_STATE,
      phase: "spinning",
      plannedSequence,
      stoppedReels,
      ...cutin,
      cues: emittedCues,
    },
    emittedCues,
  };
}

function advanceEarlyStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  stopOrderIndex: 0 | 1,
  value: DieValue,
  rerollRate: number,
  timing: CutinTiming,
  rng: Rng,
) {
  const stoppedReels = setStoppedReel(state.stoppedReels, reelIndex, value);
  const stopOrder: readonly ReelIndex[] = [...state.stopOrder, reelIndex];
  const emittedCues: PresentationCue[] = [{ type: "REEL_STOP", reelIndex, value, stopOrderIndex }];
  const plannedSequence = shouldTriggerRate(rerollRate, rng)
    ? (tryRerollInternalDice(stoppedReels, stopOrder, state.activeCutins, rng) ??
      state.plannedSequence)
    : state.plannedSequence;
  const cutin = applyCutinCheck(timing, stoppedReels, plannedSequence, state, emittedCues, rng);
  return { stoppedReels, stopOrder, plannedSequence, cutin, emittedCues };
}

function handleFirstStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  config: SlotSpinConfig,
  rng: Rng,
): SlotSpinTransitionResult {
  if (state.stoppedReels[reelIndex] !== null) return noOp(state);
  const step = advanceEarlyStop(
    state,
    reelIndex,
    0,
    state.plannedSequence[0],
    config.firstStopRerollRate ?? DEFAULT_REROLL_RATE,
    "after_first_stop",
    rng,
  );
  return {
    state: {
      ...state,
      plannedSequence: step.plannedSequence,
      stoppedReels: step.stoppedReels,
      stopOrder: step.stopOrder,
      ...step.cutin,
      cues: [...state.cues, ...step.emittedCues],
    },
    emittedCues: step.emittedCues,
  };
}

function maybeActivateVita(
  firstTwo: readonly [DieValue, DieValue],
  plannedThird: DieValue,
  reach: ReachType,
  cutin: CutinSnapshot,
  config: SlotSpinConfig,
  emittedCues: PresentationCue[],
  rng: Rng,
): SlotVitaState {
  if (!config.allowVita || !shouldTriggerRate(clampVitaTriggerRate(config.vitaTriggerRate), rng)) {
    return INACTIVE_VITA_STATE;
  }
  const target = resolveVitaTarget(firstTwo, plannedThird, cutin.activeCutins);
  const cutinKind = cutin.latestCutin?.kind ?? null;
  const msPerFace = resolveVitaSpinMsPerFace(cutinKind, rng);
  emittedCues.push({
    type: "VITA_CHANCE",
    reach: target?.reach ?? reach,
    msPerFace,
    mode: target?.mode ?? "hit",
    targetFaces: target?.faces ?? [],
    cutinKind,
  });
  return { active: true, msPerFace, target, missed: false };
}

function handleSecondStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  config: SlotSpinConfig,
  rng: Rng,
): SlotSpinTransitionResult {
  if (state.stoppedReels[reelIndex] !== null) return noOp(state);
  const firstIndex = state.stopOrder[0];
  const firstValue =
    firstIndex !== undefined
      ? (state.stoppedReels[firstIndex] ?? state.plannedSequence[0])
      : state.plannedSequence[0];
  const secondValue = state.plannedSequence[1];
  const step = advanceEarlyStop(
    state,
    reelIndex,
    1,
    secondValue,
    config.secondStopRerollRate ?? DEFAULT_REROLL_RATE,
    "after_second_stop",
    rng,
  );
  const reach = detectReach(firstValue, secondValue);
  if (reach !== "NONE") step.emittedCues.push({ type: "REACH_ALERT", reach });
  const vita = maybeActivateVita(
    [firstValue, secondValue],
    step.plannedSequence[2],
    reach,
    step.cutin,
    config,
    step.emittedCues,
    rng,
  );
  return {
    state: {
      ...state,
      plannedSequence: step.plannedSequence,
      stoppedReels: step.stoppedReels,
      stopOrder: step.stopOrder,
      ...step.cutin,
      reach,
      vita,
      cues: [...state.cues, ...step.emittedCues],
    },
    emittedCues: step.emittedCues,
  };
}

function handleThirdStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  observedFace: DieValue | undefined,
): SlotSpinTransitionResult {
  if (state.stoppedReels[reelIndex] !== null) return noOp(state);
  const actualFace = state.vita.active
    ? (observedFace ?? state.plannedSequence[2])
    : state.plannedSequence[2];
  const nextStoppedReels = setStoppedReel(state.stoppedReels, reelIndex, actualFace);
  const finalDice: DiceRoll = [
    nextStoppedReels[0] ?? actualFace,
    nextStoppedReels[1] ?? actualFace,
    nextStoppedReels[2] ?? actualFace,
  ];
  const finalHand = evaluateHand(finalDice);
  const emittedCues: PresentationCue[] = [
    { type: "REEL_STOP", reelIndex, value: actualFace, stopOrderIndex: 2 },
  ];
  const missed =
    state.vita.active && state.vita.target !== null
      ? evaluateVitaMissed(state.vita.target, actualFace)
      : false;
  if (missed && state.vita.target !== null) {
    emittedCues.push({
      type: "VITA_MISS",
      actualFace,
      targetFaces: state.vita.target.faces,
      mode: state.vita.target.mode,
    });
  }
  if (finalHand.kind === "PINZORO") emittedCues.push({ type: "FREEZE" });
  emittedCues.push({ type: "HAND_BANNER", hand: finalHand });
  return {
    state: {
      ...state,
      phase: "completed",
      stoppedReels: nextStoppedReels,
      stopOrder: [...state.stopOrder, reelIndex],
      vita: { ...state.vita, missed },
      finalDice,
      finalHand,
      cues: [...state.cues, ...emittedCues],
    },
    emittedCues,
  };
}

function handleReelRespin(
  state: SlotSpinState,
  reelIndices: readonly ReelIndex[],
  reason: ReelRespinReason,
  mode: RerollConstraintMode,
  rng: Rng,
): SlotSpinTransitionResult {
  if (state.phase === "idle" || reelIndices.length === 0) return noOp(state);
  const uniqueIndices = Array.from(new Set(reelIndices));
  const effectiveIndices =
    mode === "override_stopped"
      ? uniqueIndices
      : uniqueIndices.filter((idx) => state.stoppedReels[idx] === null);
  if (effectiveIndices.length === 0) return noOp(state);

  const unlockSet = new Set<ReelIndex>(effectiveIndices);
  let nextStoppedReels = state.stoppedReels;
  let nextStopOrder = state.stopOrder;
  if (mode === "override_stopped") {
    for (const idx of effectiveIndices)
      nextStoppedReels = setStoppedReel(nextStoppedReels, idx, null);
    nextStopOrder = state.stopOrder.filter((idx) => !unlockSet.has(idx));
  }

  const nextPlanned = tryRerollInternalDice(
    nextStoppedReels,
    nextStopOrder,
    state.activeCutins,
    rng,
  );
  if (nextPlanned === null) return noOp(state);

  const fixed = nextStopOrder
    .map((idx) => nextStoppedReels[idx])
    .filter((val): val is DieValue => val !== null);
  const reach: ReachType =
    fixed[0] !== undefined && fixed[1] !== undefined ? detectReach(fixed[0], fixed[1]) : "NONE";
  const isCompleted = nextStopOrder.length === 3;
  const emittedCues: PresentationCue[] = [
    { type: "REEL_RESPIN", reelIndices: effectiveIndices, reason, nextPlannedDice: nextPlanned },
  ];
  return {
    state: {
      ...state,
      phase: isCompleted ? "completed" : "spinning",
      plannedSequence: nextPlanned,
      stoppedReels: nextStoppedReels,
      stopOrder: nextStopOrder,
      reach,
      vita: isCompleted ? state.vita : INACTIVE_VITA_STATE,
      finalDice: isCompleted ? state.finalDice : null,
      finalHand: isCompleted ? state.finalHand : null,
      cues: [...state.cues, ...emittedCues],
    },
    emittedCues,
  };
}

export function transitionSlotSpin(
  state: SlotSpinState,
  event: SlotSpinEvent,
  config: SlotSpinConfig,
  rng: Rng = Math.random,
): SlotSpinTransitionResult {
  if (event.type === "SPIN_START")
    return state.phase === "spinning" ? noOp(state) : handleSpinStart(rng);
  if (event.type === "REEL_RESPIN")
    return handleReelRespin(state, event.reelIndices, event.reason, event.mode, rng);
  if (state.phase !== "spinning") return noOp(state);
  if (state.stopOrder.length === 0) return handleFirstStop(state, event.reelIndex, config, rng);
  if (state.stopOrder.length === 1) return handleSecondStop(state, event.reelIndex, config, rng);
  if (state.stopOrder.length === 2)
    return handleThirdStop(state, event.reelIndex, event.observedFace);
  return noOp(state);
}
