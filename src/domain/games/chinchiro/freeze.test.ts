import { describe, expect, it } from "vitest";
import { satisfiesAllCutinPromises } from "@/domain/games/chinchiro/cutin";
import { CUTIN_DEFINITIONS } from "@/domain/games/chinchiro/cutin.data";
import {
  getFreezeConditionalRate,
  getFreezeTotalRate,
  isFreezeTargetRoll,
  resolveEffectiveSilentDelayMs,
  resolveFreezeAutoStopSchedule,
  resolveFreezeDurationMs,
  resolveFreezeRespinStartDelayMs,
  resolveFreezeTargetDieValue,
  rollFreezeForTiming,
  rollFreezePattern,
  rollFreezeSilentDelayMs,
} from "@/domain/games/chinchiro/freeze";
import {
  FREEZE_PATTERNS,
  FREEZE_RESPIN_MS_PER_FACE,
  FREEZE_SILENT_DELAY_MAX_MS,
  FREEZE_SILENT_DELAY_MIN_MS,
  FREEZE_TARGET_DIE_VALUES,
  FREEZE_TIMING_WEIGHTS,
  FREEZE_TIMINGS,
  type FreezePattern,
  type FreezeTiming,
} from "@/domain/games/chinchiro/freeze.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
import { type DiceRoll, evaluateHand } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";

function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const ALL_STOP_ORDERS: readonly (readonly [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

function runStopPass(
  initialState: SlotSpinState,
  config: SlotSpinConfig,
  rng: Rng,
  stopOnFreezeReset: boolean,
  stopOrder: readonly (0 | 1 | 2)[],
): { readonly state: SlotSpinState; readonly thirdStopEmittedFreeze: boolean } {
  let state = initialState;
  let thirdStopEmittedFreeze = false;
  for (const reelIndex of stopOrder) {
    const wasThird = state.stopOrder.length === 2;
    const res = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng);
    state = res.state;
    if (wasThird && res.emittedCues.some((cue) => cue.type === "FREEZE")) {
      thirdStopEmittedFreeze = true;
    }
    if (stopOnFreezeReset && state.freeze.triggered && state.stopOrder.length === 0) break;
  }
  return { state, thirdStopEmittedFreeze };
}

function runCompleteSpin(
  config: SlotSpinConfig,
  rng: Rng,
  manualOrder: readonly (0 | 1 | 2)[],
): { readonly state: SlotSpinState; readonly thirdStopEmittedFreeze: boolean } {
  const started = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  if (started.state.freeze.triggered) {
    return runStopPass(started.state, config, rng, false, [0, 1, 2]);
  }
  const firstPass = runStopPass(started.state, config, rng, true, manualOrder);
  if (firstPass.state.phase === "completed") return firstPass;
  const secondPass = runStopPass(firstPass.state, config, rng, false, [0, 1, 2]);
  return {
    state: secondPass.state,
    thirdStopEmittedFreeze: firstPass.thirdStopEmittedFreeze || secondPass.thirdStopEmittedFreeze,
  };
}

interface MonteCarloStats {
  readonly rollCounts: Map<string, number>;
  readonly freezeByRoll: Map<string, number>;
  readonly timingCounts: Record<FreezeTiming, number>;
  readonly patternCounts: Record<FreezePattern, number>;
  totalFreezes: number;
  nonTargetFreezes: number;
  silentDelayCount: number;
  incompleteSpins: number;
  thirdStopFreezes: number;
  duplicateFreezes: number;
  promiseViolations: number;
  invalidFreezeCues: number;
}

function recordSpinFreezeStats(stats: MonteCarloStats, state: SlotSpinState, key: string): void {
  const freezeCues = state.cues.filter((cue) => cue.type === "FREEZE");
  if (freezeCues.length > 1) stats.duplicateFreezes += 1;
  const cue = freezeCues[0];
  if (cue === undefined || cue.type !== "FREEZE" || state.finalDice === null) return;

  stats.totalFreezes += 1;
  stats.timingCounts[cue.timing] += 1;
  stats.patternCounts[cue.pattern] += 1;
  const diceMatch =
    cue.targetDice[0] === state.finalDice[0] &&
    cue.targetDice[1] === state.finalDice[1] &&
    cue.targetDice[2] === state.finalDice[2];
  if (!diceMatch || cue.respinMsPerFace !== FREEZE_RESPIN_MS_PER_FACE) {
    stats.invalidFreezeCues += 1;
  }
  if (cue.silentDelayMs > 0) {
    if (
      cue.silentDelayMs < FREEZE_SILENT_DELAY_MIN_MS ||
      cue.silentDelayMs > FREEZE_SILENT_DELAY_MAX_MS
    ) {
      stats.invalidFreezeCues += 1;
    }
    stats.silentDelayCount += 1;
  }
  if (isFreezeTargetRoll(state.finalDice)) {
    stats.freezeByRoll.set(key, (stats.freezeByRoll.get(key) ?? 0) + 1);
  } else {
    stats.nonTargetFreezes += 1;
  }
}

function collectMonteCarloStats(spinCount: number, seed: number): MonteCarloStats {
  const rng = createSeededRng(seed);
  const config: SlotSpinConfig = { allowVita: false, vitaTriggerRate: 0 };
  const stats: MonteCarloStats = {
    rollCounts: new Map<string, number>(),
    freezeByRoll: new Map<string, number>(),
    timingCounts: { spin_start: 0, first_stop: 0, second_stop: 0 },
    patternCounts: { signature_kiss: 0, shatter: 0, hip_signature: 0 },
    totalFreezes: 0,
    nonTargetFreezes: 0,
    silentDelayCount: 0,
    incompleteSpins: 0,
    thirdStopFreezes: 0,
    duplicateFreezes: 0,
    promiseViolations: 0,
    invalidFreezeCues: 0,
  };

  for (let i = 0; i < spinCount; i += 1) {
    const manualOrder = ALL_STOP_ORDERS[i % ALL_STOP_ORDERS.length] ?? [0, 1, 2];
    const { state, thirdStopEmittedFreeze } = runCompleteSpin(config, rng, manualOrder);
    if (thirdStopEmittedFreeze) stats.thirdStopFreezes += 1;
    if (state.phase !== "completed" || state.finalDice === null || state.finalHand === null) {
      stats.incompleteSpins += 1;
      continue;
    }
    if (!satisfiesAllCutinPromises(state.finalHand, state.activeCutins)) {
      stats.promiseViolations += 1;
    }
    const key = state.finalDice.join(",");
    stats.rollCounts.set(key, (stats.rollCounts.get(key) ?? 0) + 1);
    recordSpinFreezeStats(stats, state, key);
  }
  return stats;
}

describe("freeze domain rules and conditional probabilities", () => {
  it("対象4役と対象外役を厳密に区別し総発生率を返す", () => {
    expect(resolveFreezeTargetDieValue([1, 1, 1])).toBe(1);
    expect(resolveFreezeTargetDieValue([4, 4, 4])).toBe(4);
    expect(resolveFreezeTargetDieValue([5, 5, 5])).toBe(5);
    expect(resolveFreezeTargetDieValue([6, 6, 6])).toBe(6);

    expect(getFreezeTotalRate([1, 1, 1])).toBe(0.25);
    expect(getFreezeTotalRate([4, 4, 4])).toBe(0.11);
    expect(getFreezeTotalRate([5, 5, 5])).toBe(0.11);
    expect(getFreezeTotalRate([6, 6, 6])).toBe(0.11);

    const nonTargets: readonly DiceRoll[] = [
      [2, 2, 2],
      [3, 3, 3],
      [4, 5, 6],
      [2, 2, 5],
      [1, 3, 5],
      [1, 2, 3],
    ];
    for (const roll of nonTargets) {
      expect(resolveFreezeTargetDieValue(roll)).toBeNull();
      expect(isFreezeTargetRoll(roll)).toBe(false);
      expect(getFreezeTotalRate(roll)).toBe(0);
      for (const timing of FREEZE_TIMINGS) {
        expect(getFreezeConditionalRate(roll, timing)).toBe(0);
      }
    }
  });

  it("3段階の条件付き確率が理論総確率と各タイミング重みに厳密一致する", () => {
    for (const die of FREEZE_TARGET_DIE_VALUES) {
      const dice: DiceRoll = [die, die, die];
      const total = getFreezeTotalRate(dice);
      const q0 = getFreezeConditionalRate(dice, "spin_start");
      const q1 = getFreezeConditionalRate(dice, "first_stop");
      const q2 = getFreezeConditionalRate(dice, "second_stop");

      const p0 = q0;
      const p1 = (1 - q0) * q1;
      const p2 = (1 - q0) * (1 - q1) * q2;

      expect(p0).toBeCloseTo(total * FREEZE_TIMING_WEIGHTS.spin_start, 12);
      expect(p1).toBeCloseTo(total * FREEZE_TIMING_WEIGHTS.first_stop, 12);
      expect(p2).toBeCloseTo(total * FREEZE_TIMING_WEIGHTS.second_stop, 12);
      expect(p0 + p1 + p2).toBeCloseTo(total, 12);
    }
  });

  it("既発動または非対象役では乱数を消費せずにnullを返す", () => {
    let calls = 0;
    const countingRng: Rng = () => {
      calls += 1;
      return 0;
    };

    expect(rollFreezeForTiming("spin_start", [1, 1, 1], true, countingRng)).toBeNull();
    expect(rollFreezeForTiming("first_stop", [2, 2, 2], false, countingRng)).toBeNull();
    expect(rollFreezeForTiming("second_stop", [4, 5, 6], false, countingRng)).toBeNull();
    expect(calls).toBe(0);
  });

  it("FREEZE_RESPIN_MS_PER_FACE が現行最遅vip_mposeより遅い185〜195ms/faceである", () => {
    const vipSpeed = CUTIN_DEFINITIONS.vip_mpose.speed;
    expect(vipSpeed.kind).toBe("fixed");
    if (vipSpeed.kind === "fixed") {
      expect(FREEZE_RESPIN_MS_PER_FACE).toBeGreaterThan(vipSpeed.msPerFace);
    }
    expect(FREEZE_RESPIN_MS_PER_FACE).toBeGreaterThanOrEqual(185);
    expect(FREEZE_RESPIN_MS_PER_FACE).toBeLessThanOrEqual(195);
  });

  it("無反応ディレイの範囲とReduced Motion省略・自動停止スケジュール単調性を満たす", () => {
    expect(rollFreezeSilentDelayMs(() => 0.99)).toBe(0);
    const seqMin = [0.0, 0.0];
    let idxMin = 0;
    expect(rollFreezeSilentDelayMs(() => seqMin[idxMin++] ?? 0)).toBe(FREEZE_SILENT_DELAY_MIN_MS);
    const seqMax = [0.0, 0.999999];
    let idxMax = 0;
    expect(rollFreezeSilentDelayMs(() => seqMax[idxMax++] ?? 0)).toBe(FREEZE_SILENT_DELAY_MAX_MS);

    expect(resolveEffectiveSilentDelayMs(1400, false)).toBe(1400);
    expect(resolveEffectiveSilentDelayMs(1400, true)).toBe(0);
    expect(resolveEffectiveSilentDelayMs(0, false)).toBe(0);

    for (const pattern of FREEZE_PATTERNS) {
      for (const reducedMotion of [false, true]) {
        const schedule = resolveFreezeAutoStopSchedule(pattern, reducedMotion);
        expect(schedule.overlayDurationMs).toBe(resolveFreezeDurationMs(pattern, reducedMotion));
        expect(schedule.respinStartDelayMs).toBe(
          resolveFreezeRespinStartDelayMs(pattern, reducedMotion),
        );
        expect(schedule.respinStartDelayMs).toBeGreaterThanOrEqual(0);
        expect(schedule.stopDelaysMs[0]).toBeGreaterThan(schedule.respinStartDelayMs);
        expect(schedule.stopDelaysMs[1]).toBeGreaterThan(schedule.stopDelaysMs[0]);
        expect(schedule.stopDelaysMs[2]).toBeGreaterThan(schedule.stopDelaysMs[1]);
        expect(schedule.completionHoldMs).toBeGreaterThan(0);

        if (pattern === "shatter") {
          expect(schedule.respinStartDelayMs).toBeLessThan(schedule.overlayDurationMs);
        } else {
          expect(schedule.respinStartDelayMs).toBe(schedule.overlayDurationMs);
        }
      }
    }
  });

  it("パターン抽選と無反応ディレイ単体サンプリングが仕様分布に一致する", () => {
    const rng = createSeededRng(20261214);
    const patternCounts: Record<FreezePattern, number> = {
      signature_kiss: 0,
      shatter: 0,
      hip_signature: 0,
    };
    let silentCount = 0;
    const samples = 12000;

    for (let i = 0; i < samples; i += 1) {
      patternCounts[rollFreezePattern(rng)] += 1;
      const delay = rollFreezeSilentDelayMs(rng);
      if (delay > 0) {
        expect(delay).toBeGreaterThanOrEqual(FREEZE_SILENT_DELAY_MIN_MS);
        expect(delay).toBeLessThanOrEqual(FREEZE_SILENT_DELAY_MAX_MS);
        expect(Number.isInteger(delay)).toBe(true);
        silentCount += 1;
      }
    }

    for (const pattern of FREEZE_PATTERNS) {
      const share = patternCounts[pattern] / samples;
      expect(share).toBeGreaterThan(0.3);
      expect(share).toBeLessThan(0.37);
    }
    const silentRate = silentCount / samples;
    expect(silentRate).toBeGreaterThan(0.21);
    expect(silentRate).toBeLessThan(0.27);
  });
});

function assertUniform216RollDistribution(
  rollCounts: ReadonlyMap<string, number>,
  spinCount: number,
): void {
  const expectedSingleRollRate = 1 / 216;
  const expectedCount = spinCount * expectedSingleRollRate;
  expect(rollCounts.size).toBe(216);

  let chiSquare = 0;
  for (let d1 = 1; d1 <= 6; d1 += 1) {
    for (let d2 = 1; d2 <= 6; d2 += 1) {
      for (let d3 = 1; d3 <= 6; d3 += 1) {
        const key = `${d1},${d2},${d3}`;
        const count = rollCounts.get(key) ?? 0;
        const rate = count / spinCount;
        expect(rate).toBeGreaterThan(expectedSingleRollRate * 0.8);
        expect(rate).toBeLessThan(expectedSingleRollRate * 1.2);
        const diff = count - expectedCount;
        chiSquare += (diff * diff) / expectedCount;
      }
    }
  }
  expect(chiSquare).toBeLessThan(285);
}

describe("freeze integration with slotSession and Monte Carlo verification", () => {
  it("既停止リールが別目でもfreeze_overrideで全3リール解除し対象4役で完走できる", () => {
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 1,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };

    const mismatchedState: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [3, 4, 2],
      stoppedReels: [3, null, null],
      stopOrder: [0],
    };

    const respin = transitionSlotSpin(
      mismatchedState,
      {
        type: "REEL_RESPIN",
        reelIndices: [0, 1, 2],
        reason: "freeze_override",
        mode: "override_stopped",
        targetDice: [6, 6, 6],
      },
      config,
    );
    expect(respin.state.phase).toBe("spinning");
    expect(respin.state.stoppedReels).toEqual([null, null, null]);
    expect(respin.state.stopOrder).toEqual([]);
    expect(respin.state.plannedSequence).toEqual([6, 6, 6]);
    expect(respin.state.freeze.triggered).toBe(true);
    expect(respin.emittedCues).toEqual([
      {
        type: "REEL_RESPIN",
        reelIndices: [0, 1, 2],
        reason: "freeze_override",
        nextPlannedDice: [6, 6, 6],
        msPerFace: FREEZE_RESPIN_MS_PER_FACE,
      },
    ]);

    let current = respin.state;
    for (const reelIndex of [0, 1, 2] as const) {
      ({ state: current } = transitionSlotSpin(
        current,
        { type: "REEL_STOP", reelIndex },
        config,
        () => 0,
      ));
    }
    expect(current.phase).toBe("completed");
    expect(current.finalDice).toEqual([6, 6, 6]);
    expect(current.finalHand).toEqual(evaluateHand([6, 6, 6]));
    expect(current.vita.active).toBe(false);
    expect(current.cues.filter((cue) => cue.type === "FREEZE")).toHaveLength(0);

    const rejectedNonTarget = transitionSlotSpin(
      mismatchedState,
      {
        type: "REEL_RESPIN",
        reelIndices: [0, 1, 2],
        reason: "freeze_override",
        mode: "override_stopped",
        targetDice: [2, 2, 2],
      },
      config,
    );
    expect(rejectedNonTarget.state).toBe(mismatchedState);
    expect(rejectedNonTarget.emittedCues).toEqual([]);

    const secondStopMismatch: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [5, 5, 5],
      stoppedReels: [3, null, null],
      stopOrder: [0],
    };
    const triggered = transitionSlotSpin(
      secondStopMismatch,
      { type: "REEL_STOP", reelIndex: 1 },
      config,
      () => 0.001,
    );
    expect(triggered.state.freeze.triggered).toBe(true);
    expect(triggered.state.freeze.trigger?.timing).toBe("second_stop");
    expect(triggered.state.stoppedReels).toEqual([null, null, null]);
    expect(triggered.state.stopOrder).toEqual([]);
    expect(triggered.state.plannedSequence).toEqual([5, 5, 5]);
    expect(triggered.emittedCues.map((cue) => cue.type)).toEqual(["FREEZE", "REEL_RESPIN"]);

    let autoState = triggered.state;
    for (const reelIndex of [0, 1, 2] as const) {
      ({ state: autoState } = transitionSlotSpin(
        autoState,
        { type: "REEL_STOP", reelIndex },
        config,
        () => 0,
      ));
    }
    expect(autoState.phase).toBe("completed");
    expect(autoState.finalDice).toEqual([5, 5, 5]);
    expect(autoState.cues.filter((cue) => cue.type === "FREEZE")).toHaveLength(1);
  });

  it("80,000スピンのモンテカルロ検証で1/216不変・対象4役フリーズ率・3段階/3パターン・重複0・第3停止非発火を満たす", () => {
    const spinCount = 80000;
    const stats = collectMonteCarloStats(spinCount, 7772026);
    expect(stats.incompleteSpins).toBe(0);
    expect(stats.thirdStopFreezes).toBe(0);
    expect(stats.duplicateFreezes).toBe(0);
    expect(stats.promiseViolations).toBe(0);
    expect(stats.invalidFreezeCues).toBe(0);
    expect(stats.nonTargetFreezes).toBe(0);

    assertUniform216RollDistribution(stats.rollCounts, spinCount);

    const pinzoroRate =
      (stats.freezeByRoll.get("1,1,1") ?? 0) / (stats.rollCounts.get("1,1,1") ?? 1);
    expect(pinzoroRate).toBeGreaterThan(0.2);
    expect(pinzoroRate).toBeLessThan(0.31);

    let highArashiHits = 0;
    let highArashiFreezes = 0;
    for (const key of ["4,4,4", "5,5,5", "6,6,6"]) {
      const hits = stats.rollCounts.get(key) ?? 0;
      const freezes = stats.freezeByRoll.get(key) ?? 0;
      highArashiHits += hits;
      highArashiFreezes += freezes;
      expect(freezes / hits).toBeGreaterThan(0.065);
      expect(freezes / hits).toBeLessThan(0.165);
    }
    expect(highArashiFreezes / highArashiHits).toBeGreaterThan(0.085);
    expect(highArashiFreezes / highArashiHits).toBeLessThan(0.135);

    expect(stats.totalFreezes).toBeGreaterThan(160);
    for (const timing of FREEZE_TIMINGS) expect(stats.timingCounts[timing]).toBeGreaterThan(25);
    for (const pattern of FREEZE_PATTERNS) {
      const share = stats.patternCounts[pattern] / stats.totalFreezes;
      expect(share).toBeGreaterThan(0.24);
      expect(share).toBeLessThan(0.43);
    }

    const silentShare = stats.silentDelayCount / stats.totalFreezes;
    expect(silentShare).toBeGreaterThan(0.16);
    expect(silentShare).toBeLessThan(0.33);
  }, 20000);
});
