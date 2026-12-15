import {
  type CutinObservation,
  type CutinSequenceSignature,
  type CutinTrigger,
  isVipCutinKind,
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
import {
  createFreezeTriggerCues,
  type FreezeTrigger,
  isFreezeTargetRoll,
  resolveRespinPlan,
  rollFreezeForTiming,
  rollFreezeSafeRerollDice,
} from "@/domain/games/chinchiro/freeze";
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

interface SlotFreezeState {
  readonly triggered: boolean;
  readonly trigger: FreezeTrigger | null;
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
  readonly usedCutinMessages: readonly string[];
  readonly latestCutin: CutinTrigger | null;
  readonly reach: ReachType;
  readonly vita: SlotVitaState;
  readonly freeze: SlotFreezeState;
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
      readonly targetDice?: DiceRoll;
    };

export interface SlotSpinTransitionResult {
  readonly state: SlotSpinState;
  readonly emittedCues: readonly PresentationCue[];
}

interface CutinSnapshot {
  readonly activeCutins: readonly CutinKind[];
  readonly usedCutinMessages: readonly string[];
  readonly latestCutin: CutinTrigger | null;
}

const DEFAULT_REROLL_RATE = 0.35;
const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
const ALL_REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];

export function clampVitaTriggerRate(rate: number): number {
  return Number.isNaN(rate) || rate <= 0 ? 0 : Math.min(MAX_VITA_TRIGGER_RATE, rate);
}

const INACTIVE_VITA_STATE: SlotVitaState = {
  active: false,
  msPerFace: DEFAULT_VITA_MS_PER_FACE,
  target: null,
  missed: false,
};

const INITIAL_FREEZE_STATE: SlotFreezeState = { triggered: false, trigger: null };

const INITIAL_SLOT_SPIN_STATE: SlotSpinState = {
  phase: "idle",
  plannedSequence: [1, 1, 1],
  stoppedReels: [null, null, null],
  stopOrder: [],
  activeCutins: [],
  usedCutinMessages: [],
  latestCutin: null,
  reach: "NONE",
  vita: INACTIVE_VITA_STATE,
  freeze: INITIAL_FREEZE_STATE,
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

function resolveFirstStoppedValue(state: SlotSpinState): DieValue {
  const idx = state.stopOrder[0];
  return idx !== undefined
    ? (state.stoppedReels[idx] ?? state.plannedSequence[0])
    : state.plannedSequence[0];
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
    new Set(prev.usedCutinMessages),
  );
  if (cutin === null)
    return {
      activeCutins: prev.activeCutins,
      usedCutinMessages: prev.usedCutinMessages,
      latestCutin: prev.latestCutin,
    };
  emittedCues.push({ type: "CUT_IN", ...cutin });
  return {
    activeCutins: [...prev.activeCutins, ...cutin.steps.map((step) => step.kind)],
    usedCutinMessages: [...prev.usedCutinMessages, ...cutin.steps.map((step) => step.message)],
    latestCutin: cutin,
  };
}

function applyFreezeTrigger(
  state: SlotSpinState,
  trigger: FreezeTrigger,
): SlotSpinTransitionResult {
  const emittedCues = createFreezeTriggerCues(trigger, ALL_REEL_INDICES);
  return {
    state: {
      ...state,
      phase: "spinning",
      plannedSequence: trigger.targetDice,
      stoppedReels: [null, null, null],
      stopOrder: [],
      reach: "NONE",
      vita: INACTIVE_VITA_STATE,
      finalDice: null,
      finalHand: null,
      freeze: { triggered: true, trigger },
      cues: [...state.cues, ...emittedCues],
    },
    emittedCues,
  };
}

function advanceFrozenStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  stopOrderIndex: 0 | 1,
): SlotSpinTransitionResult {
  const value = state.plannedSequence[stopOrderIndex];
  const stoppedReels = setStoppedReel(state.stoppedReels, reelIndex, value);
  const stopOrder: readonly ReelIndex[] = [...state.stopOrder, reelIndex];
  const emittedCues: PresentationCue[] = [{ type: "REEL_STOP", reelIndex, value, stopOrderIndex }];
  const reach =
    stopOrderIndex === 1 ? detectReach(resolveFirstStoppedValue(state), value) : state.reach;
  if (stopOrderIndex === 1 && reach !== "NONE") emittedCues.push({ type: "REACH_ALERT", reach });
  return {
    state: { ...state, stoppedReels, stopOrder, reach, cues: [...state.cues, ...emittedCues] },
    emittedCues,
  };
}

export function resolveVitaTarget(
  firstTwo: readonly [DieValue, DieValue],
  _plannedThird: DieValue,
  activeCutins: readonly CutinKind[],
): VitaTargetSpec | null {
  const [d0, d1] = firstTwo;
  const reach = detectReach(d0, d1);
  const hasGuaranteedPositive = activeCutins.some(
    (kind) => CUTIN_DEFINITIONS[kind].category === "positive_fixed",
  );
  if (reach === "HIFUMI" && !hasGuaranteedPositive)
    return { mode: "avoid", faces: [(6 - d0 - d1) as DieValue], reach };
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
  const freeze = rollFreezeForTiming("spin_start", plannedSequence, false, rng);
  if (freeze !== null) return applyFreezeTrigger(INITIAL_SLOT_SPIN_STATE, freeze);
  const stoppedReels: StoppedReels = [null, null, null];
  const emittedCues: PresentationCue[] = [];
  const emptyCutins: CutinSnapshot = { activeCutins: [], usedCutinMessages: [], latestCutin: null };
  const cutin = applyCutinCheck(
    "spin_start",
    stoppedReels,
    plannedSequence,
    emptyCutins,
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

function maybeActivateVita(
  firstTwo: readonly [DieValue, DieValue],
  plannedThird: DieValue,
  reach: ReachType,
  cutin: CutinSnapshot,
  config: SlotSpinConfig,
  emittedCues: PresentationCue[],
  rng: Rng,
): SlotVitaState {
  if (!config.allowVita || !shouldTriggerRate(clampVitaTriggerRate(config.vitaTriggerRate), rng))
    return INACTIVE_VITA_STATE;
  const cutinKind = cutin.latestCutin?.kind ?? null;
  const msPerFace = resolveVitaSpinMsPerFace(cutinKind, rng);
  const { activeCutins } = cutin;
  const guaranteed =
    activeCutins.includes("rainbow") ||
    (activeCutins.includes("blood") && activeCutins.some(isVipCutinKind));
  if (
    guaranteed &&
    ALL_DIE_VALUES.some(
      (face) => !satisfiesAllCutinPromises(evaluateHand([...firstTwo, face]), activeCutins),
    )
  )
    return INACTIVE_VITA_STATE;

  const target = resolveVitaTarget(firstTwo, plannedThird, activeCutins);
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

function findCutinSignatureAtTiming(
  cues: readonly PresentationCue[],
  timing: CutinTiming,
): CutinSequenceSignature | null {
  for (let i = cues.length - 1; i >= 0; i -= 1) {
    const cue = cues[i];
    if (cue && cue.type === "CUT_IN" && cue.timing === timing)
      return { steps: cue.steps.map((step) => step.kind), progressionMode: cue.progressionMode };
  }
  return null;
}

function buildCutinObservationsForReroll(
  state: SlotSpinState,
  stopOrderIndex: 0 | 1,
): readonly CutinObservation[] {
  const spinStartCutin = findCutinSignatureAtTiming(state.cues, "spin_start");
  const observations: CutinObservation[] = [
    { timing: "spin_start", stoppedReels: [null, null, null], triggered: spinStartCutin },
  ];
  if (stopOrderIndex === 1) {
    const afterFirstCutin = findCutinSignatureAtTiming(state.cues, "after_first_stop");
    observations.push({
      timing: "after_first_stop",
      stoppedReels: state.stoppedReels,
      triggered: afterFirstCutin,
    });
  }
  return observations;
}

function handleEarlyStop(
  state: SlotSpinState,
  reelIndex: ReelIndex,
  stopOrderIndex: 0 | 1,
  config: SlotSpinConfig,
  rng: Rng,
): SlotSpinTransitionResult {
  if (state.stoppedReels[reelIndex] !== null) return noOp(state);
  if (state.freeze.triggered) return advanceFrozenStop(state, reelIndex, stopOrderIndex);
  const freezeTiming = stopOrderIndex === 0 ? "first_stop" : "second_stop";
  const freeze = rollFreezeForTiming(freezeTiming, state.plannedSequence, false, rng);
  if (freeze !== null) return applyFreezeTrigger(state, freeze);

  const value = state.plannedSequence[stopOrderIndex];
  const stoppedReels = setStoppedReel(state.stoppedReels, reelIndex, value);
  const stopOrder: readonly ReelIndex[] = [...state.stopOrder, reelIndex];
  const emittedCues: PresentationCue[] = [{ type: "REEL_STOP", reelIndex, value, stopOrderIndex }];
  const rerollRate =
    (stopOrderIndex === 0 ? config.firstStopRerollRate : config.secondStopRerollRate) ??
    DEFAULT_REROLL_RATE;
  const canReroll =
    !isFreezeTargetRoll(state.plannedSequence) && shouldTriggerRate(rerollRate, rng);
  const observations = canReroll
    ? buildCutinObservationsForReroll(state, stopOrderIndex)
    : undefined;
  const plannedSequence = canReroll
    ? (rollFreezeSafeRerollDice(
        stoppedReels,
        stopOrder,
        state.activeCutins,
        true,
        rng,
        observations,
      ) ?? state.plannedSequence)
    : state.plannedSequence;
  const cutinTiming: CutinTiming = stopOrderIndex === 0 ? "after_first_stop" : "after_second_stop";
  const cutin = applyCutinCheck(
    cutinTiming,
    stoppedReels,
    plannedSequence,
    state,
    emittedCues,
    rng,
  );

  let reach = state.reach;
  let vita = state.vita;
  if (stopOrderIndex === 1) {
    const firstValue = resolveFirstStoppedValue(state);
    reach = detectReach(firstValue, value);
    if (reach !== "NONE") emittedCues.push({ type: "REACH_ALERT", reach });
    vita = maybeActivateVita(
      [firstValue, value],
      plannedSequence[2],
      reach,
      cutin,
      config,
      emittedCues,
      rng,
    );
  }
  return {
    state: {
      ...state,
      plannedSequence,
      stoppedReels,
      stopOrder,
      ...cutin,
      reach,
      vita,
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
  const { target } = state.vita;
  const missed =
    state.vita.active && target !== null ? evaluateVitaMissed(target, actualFace) : false;
  if (missed && target !== null) {
    emittedCues.push({
      type: "VITA_MISS",
      actualFace,
      targetFaces: target.faces,
      mode: target.mode,
    });
  }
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
  event: Extract<SlotSpinEvent, { readonly type: "REEL_RESPIN" }>,
  rng: Rng,
): SlotSpinTransitionResult {
  if (state.phase === "idle") return noOp(state);
  const plan = resolveRespinPlan({
    plannedSequence: state.plannedSequence,
    stoppedReels: state.stoppedReels,
    stopOrder: state.stopOrder,
    activeCutins: state.activeCutins,
    reelIndices: event.reelIndices,
    reason: event.reason,
    mode: event.mode,
    targetDice: event.targetDice,
    rng,
  });
  if (plan === null) return noOp(state);

  const isCompleted = plan.nextStopOrder.length === 3;
  const emittedCues: PresentationCue[] = [plan.cue];
  return {
    state: {
      ...state,
      phase: isCompleted ? "completed" : "spinning",
      plannedSequence: plan.nextPlanned,
      stoppedReels: plan.nextStoppedReels,
      stopOrder: plan.nextStopOrder,
      reach: plan.reach,
      vita: isCompleted ? state.vita : INACTIVE_VITA_STATE,
      freeze: plan.isFreezeOverride
        ? { triggered: true, trigger: state.freeze.trigger }
        : state.freeze,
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
  if (event.type === "REEL_RESPIN") return handleReelRespin(state, event, rng);
  if (state.phase !== "spinning") return noOp(state);
  if (state.stopOrder.length === 0 || state.stopOrder.length === 1)
    return handleEarlyStop(state, event.reelIndex, state.stopOrder.length, config, rng);
  if (state.stopOrder.length === 2)
    return handleThirdStop(state, event.reelIndex, event.observedFace);
  return noOp(state);
}
