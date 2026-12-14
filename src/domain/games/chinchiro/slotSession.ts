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

export interface VitaTargetSpec {
  readonly mode: VitaRuleMode;
  readonly faces: readonly DieValue[];
  readonly reach: ReachType;
}

export interface SlotVitaState {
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

const DEFAULT_FIRST_STOP_REROLL_RATE = 0.35;
const DEFAULT_SECOND_STOP_REROLL_RATE = 0.35;
const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

function createInactiveVitaState(): SlotVitaState {
  return { active: false, msPerFace: DEFAULT_VITA_MS_PER_FACE, target: null, missed: false };
}

function noOp(state: SlotSpinState): SlotSpinTransitionResult {
  return { state, emittedCues: [] };
}

export function createInitialSlotSpinState(): SlotSpinState {
  return {
    phase: "idle",
    plannedSequence: [1, 1, 1],
    stoppedReels: [null, null, null],
    stopOrder: [],
    activeCutins: [],
    latestCutin: null,
    reach: "NONE",
    vita: createInactiveVitaState(),
    finalDice: null,
    finalHand: null,
    cues: [],
  };
}

function shouldTriggerRate(rate: number, rng: Rng): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  return rng() < rate;
}

function setStoppedReel(
  stoppedReels: StoppedReels,
  reelIndex: ReelIndex,
  value: DieValue | null,
): StoppedReels {
  if (reelIndex === 0) return [value, stoppedReels[1], stoppedReels[2]];
  if (reelIndex === 1) return [stoppedReels[0], value, stoppedReels[2]];
  return [stoppedReels[0], stoppedReels[1], value];
}

function applyCutinCheck(
  timing: CutinTiming,
  stoppedReels: StoppedReels,
  plannedSequence: DiceRoll,
  prev: CutinSnapshot,
  emittedCues: PresentationCue[],
  rng: Rng,
): CutinSnapshot {
  const cutin = rollCutinForTiming(
    timing,
    stoppedReels,
    evaluateHand(plannedSequence),
    prev.activeCutins,
    rng,
  );
  if (cutin === null) {
    return { activeCutins: prev.activeCutins, latestCutin: prev.latestCutin };
  }
  emittedCues.push({ type: "CUT_IN", ...cutin });
  return { activeCutins: [...prev.activeCutins, cutin.kind], latestCutin: cutin };
}

function tryRerollInternalDice(
  stoppedSequence: readonly DieValue[],
  activeCutins: readonly CutinKind[],
  mode: RerollConstraintMode,
  rng: Rng = Math.random,
): DiceRoll | null {
  const fixed = mode === "override_stopped" ? [] : stoppedSequence;
  const stopped: StoppedReels = [fixed[0] ?? null, fixed[1] ?? null, fixed[2] ?? null];
  const compatible = enumeratePossibleRolls(stopped).filter((roll) =>
    satisfiesAllCutinPromises(evaluateHand(roll), activeCutins),
  );
  return compatible.length === 0 ? null : pickBayesianCompatibleRoll(compatible, activeCutins, rng);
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
  if (latestKind === undefined || CUTIN_DEFINITIONS[latestKind].track !== "positive") {
    return null;
  }

  const faces = ALL_DIE_VALUES.filter((face) => {
    const hand = evaluateHand([d0, d1, face]);
    return hand.rank >= 11 && satisfiesAllCutinPromises(hand, activeCutins);
  });
  if (faces.length === 0 || faces.length === ALL_DIE_VALUES.length) return null;
  return { mode: "hit", faces, reach };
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
      phase: "spinning",
      plannedSequence,
      stoppedReels,
      stopOrder: [],
      ...cutin,
      reach: "NONE",
      vita: createInactiveVitaState(),
      finalDice: null,
      finalHand: null,
      cues: emittedCues,
    },
    emittedCues,
  };
}

function handleFirstStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  config: SlotSpinConfig,
  rng: Rng,
): SlotSpinTransitionResult {
  if (reelIndex === 2 || state.stoppedReels[reelIndex] !== null) return noOp(state);

  const value = state.plannedSequence[0];
  const nextStoppedReels = setStoppedReel(state.stoppedReels, reelIndex, value);
  const emittedCues: PresentationCue[] = [
    { type: "REEL_STOP", reelIndex, value, stopOrderIndex: 0 },
  ];

  const rerollRate = config.firstStopRerollRate ?? DEFAULT_FIRST_STOP_REROLL_RATE;
  const nextPlanned = shouldTriggerRate(rerollRate, rng)
    ? (tryRerollInternalDice([value], state.activeCutins, "preserve_stopped", rng) ??
      state.plannedSequence)
    : state.plannedSequence;

  const cutin = applyCutinCheck(
    "after_first_stop",
    nextStoppedReels,
    nextPlanned,
    state,
    emittedCues,
    rng,
  );

  return {
    state: {
      ...state,
      plannedSequence: nextPlanned,
      stoppedReels: nextStoppedReels,
      stopOrder: [reelIndex],
      ...cutin,
      cues: [...state.cues, ...emittedCues],
    },
    emittedCues,
  };
}

function maybeActivateVita(
  firstTwo: readonly [DieValue, DieValue],
  plannedThird: DieValue,
  cutin: CutinSnapshot,
  config: SlotSpinConfig,
  emittedCues: PresentationCue[],
  rng: Rng,
): SlotVitaState {
  const target = resolveVitaTarget(firstTwo, plannedThird, cutin.activeCutins);
  if (!config.allowVita || target === null || !shouldTriggerRate(config.vitaTriggerRate, rng)) {
    return createInactiveVitaState();
  }

  const cutinKind = cutin.latestCutin?.kind ?? null;
  const msPerFace = resolveVitaSpinMsPerFace(cutinKind, rng);
  emittedCues.push({
    type: "VITA_CHANCE",
    reach: target.reach,
    msPerFace,
    mode: target.mode,
    targetFaces: target.faces,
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
  if (reelIndex === 2 || state.stoppedReels[reelIndex] !== null) return noOp(state);

  const [firstValue, secondValue] = state.plannedSequence;
  const nextStoppedReels = setStoppedReel(state.stoppedReels, reelIndex, secondValue);
  const emittedCues: PresentationCue[] = [
    { type: "REEL_STOP", reelIndex, value: secondValue, stopOrderIndex: 1 },
  ];

  const rerollRate = config.secondStopRerollRate ?? DEFAULT_SECOND_STOP_REROLL_RATE;
  const nextPlanned = shouldTriggerRate(rerollRate, rng)
    ? (tryRerollInternalDice(
        [firstValue, secondValue],
        state.activeCutins,
        "preserve_stopped",
        rng,
      ) ?? state.plannedSequence)
    : state.plannedSequence;

  const cutin = applyCutinCheck(
    "after_second_stop",
    nextStoppedReels,
    nextPlanned,
    state,
    emittedCues,
    rng,
  );

  const reach = detectReach(firstValue, secondValue);
  if (reach !== "NONE") emittedCues.push({ type: "REACH_ALERT", reach });

  const nextVita = maybeActivateVita(
    [firstValue, secondValue],
    nextPlanned[2],
    cutin,
    config,
    emittedCues,
    rng,
  );

  return {
    state: {
      ...state,
      plannedSequence: nextPlanned,
      stoppedReels: nextStoppedReels,
      stopOrder: [...state.stopOrder, reelIndex],
      ...cutin,
      reach,
      vita: nextVita,
      cues: [...state.cues, ...emittedCues],
    },
    emittedCues,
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
    for (const idx of effectiveIndices) {
      nextStoppedReels = setStoppedReel(nextStoppedReels, idx, null);
    }
    nextStopOrder = state.stopOrder.filter((idx) => !unlockSet.has(idx));
  }

  const fixed = nextStopOrder
    .map((idx) => nextStoppedReels[idx])
    .filter((val): val is DieValue => val !== null);

  const nextPlanned = tryRerollInternalDice(fixed, state.activeCutins, "preserve_stopped", rng);
  if (nextPlanned === null) return noOp(state);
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
      vita: isCompleted ? state.vita : createInactiveVitaState(),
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
  if (event.type === "SPIN_START") {
    return state.phase === "spinning" ? noOp(state) : handleSpinStart(rng);
  }
  if (event.type === "REEL_RESPIN") {
    return handleReelRespin(state, event.reelIndices, event.reason, event.mode, rng);
  }
  if (state.phase !== "spinning") return noOp(state);
  if (state.stopOrder.length === 0) return handleFirstStop(state, event.reelIndex, config, rng);
  if (state.stopOrder.length === 1) return handleSecondStop(state, event.reelIndex, config, rng);
  if (state.stopOrder.length === 2)
    return handleThirdStop(state, event.reelIndex, event.observedFace);
  return noOp(state);
}
