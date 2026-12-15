import { describe, expect, it } from "vitest";
import { satisfiesAllCutinPromises } from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  type CutinKind,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
} from "@/domain/games/chinchiro/cutin.data";
import { isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import { DEFAULT_SINGLE_BAND_PLACEMENT } from "@/domain/games/chinchiro/cutinStack";
import type { Rng } from "@/domain/games/chinchiro/probability";
import { type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  evaluateVitaMissed,
  resolveVitaTarget,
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

function runThreeStops(
  firstReel: 0 | 1,
  secondReel: 0 | 1,
  config: SlotSpinConfig,
  seed: number,
  observedFace?: DieValue,
): SlotSpinState {
  const rng = createSeededRng(seed);
  let { state } = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: firstReel }, config, rng));
  ({ state } = transitionSlotSpin(
    state,
    { type: "REEL_STOP", reelIndex: secondReel },
    config,
    rng,
  ));
  ({ state } = transitionSlotSpin(
    state,
    { type: "REEL_STOP", reelIndex: 2, observedFace },
    config,
    rng,
  ));
  return state;
}

describe("slotSession order independence and reroll invariants", () => {
  it("0→1押しと1→0押しで同一乱数列から完全一致の停止順出目・再抽選・カットイン・リーチを得る", () => {
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 0.7,
      firstStopRerollRate: 0.5,
      secondStopRerollRate: 0.5,
    };

    for (let seed = 1; seed <= 120; seed++) {
      const forward = runThreeStops(0, 1, config, seed);
      const reverse = runThreeStops(1, 0, config, seed);

      expect(forward.plannedSequence).toEqual(reverse.plannedSequence);
      expect(forward.stoppedReels[0]).toBe(reverse.stoppedReels[1]);
      expect(forward.stoppedReels[1]).toBe(reverse.stoppedReels[0]);
      expect(forward.stoppedReels[2]).toBe(reverse.stoppedReels[2]);
      expect(forward.activeCutins).toEqual(reverse.activeCutins);
      expect(forward.latestCutin).toEqual(reverse.latestCutin);
      expect(forward.reach).toBe(reverse.reach);
      expect(forward.vita).toEqual(reverse.vita);
      expect(forward.finalHand).toEqual(reverse.finalHand);
    }
  });

  it("1停止目・2停止目の再抽選は既停止リールを変えず、既出カットインの約束を一切破らない", () => {
    const config: SlotSpinConfig = {
      allowVita: false,
      vitaTriggerRate: 0,
      firstStopRerollRate: 1,
      secondStopRerollRate: 1,
    };

    let cutinSpins = 0;
    let multiStepCutinSpins = 0;

    for (let seed = 1; seed <= 400; seed++) {
      const rng = createSeededRng(seed);
      let { state } = transitionSlotSpin(
        createInitialSlotSpinState(),
        { type: "SPIN_START" },
        config,
        rng,
      );

      const first = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: 0 }, config, rng);
      const stoppedFirst = first.state.stoppedReels[0];
      expect(stoppedFirst).not.toBeNull();
      expect(first.state.plannedSequence[0]).toBe(stoppedFirst);
      expect(
        satisfiesAllCutinPromises(
          evaluateHand(first.state.plannedSequence),
          first.state.activeCutins,
        ),
      ).toBe(true);

      const second = transitionSlotSpin(
        first.state,
        { type: "REEL_STOP", reelIndex: 1 },
        config,
        rng,
      );
      expect(second.state.stoppedReels[0]).toBe(stoppedFirst);
      const stoppedSecond = second.state.stoppedReels[1];
      expect(stoppedSecond).not.toBeNull();
      expect(second.state.plannedSequence[0]).toBe(stoppedFirst);
      expect(second.state.plannedSequence[1]).toBe(stoppedSecond);
      expect(
        satisfiesAllCutinPromises(
          evaluateHand(second.state.plannedSequence),
          second.state.activeCutins,
        ),
      ).toBe(true);

      const third = transitionSlotSpin(
        second.state,
        { type: "REEL_STOP", reelIndex: 2 },
        config,
        rng,
      );
      state = third.state;
      expect(state.phase).toBe("completed");
      expect(state.finalHand).not.toBeNull();
      if (state.finalHand !== null) {
        expect(satisfiesAllCutinPromises(state.finalHand, state.activeCutins)).toBe(true);
      }

      if (state.activeCutins.length > 0) cutinSpins += 1;
      if (state.activeCutins.length >= 2) multiStepCutinSpins += 1;
    }

    expect(cutinSpins).toBeGreaterThan(50);
    expect(multiStepCutinSpins).toBeGreaterThan(5);
  });

  it("全3タイミング（spin_start / after_first_stop / after_second_stop）でカットインが発生し得る", () => {
    const config: SlotSpinConfig = {
      allowVita: false,
      vitaTriggerRate: 0,
      firstStopRerollRate: 0.35,
      secondStopRerollRate: 0.35,
    };
    const seenTimings = new Set<CutinTiming>();

    for (let seed = 1; seed <= 300; seed++) {
      const state = runThreeStops(0, 1, config, seed);
      for (const cue of state.cues) {
        if (cue.type === "CUT_IN") {
          seenTimings.add(cue.timing);
        }
      }
    }

    expect(seenTimings.has("spin_start")).toBe(true);
    expect(seenTimings.has("after_first_stop")).toBe(true);
    expect(seenTimings.has("after_second_stop")).toBe(true);
  });
});

describe("slotSession vita mode, online mode, and cutin speed linkage", () => {
  it("ビタ押し発動時は3リール目がobservedFaceを採用し、成否でVITA_MISSとvita.missedを切り替える", () => {
    const baseState: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [1, 1, 1],
      stoppedReels: [1, 1, null],
      stopOrder: [0, 1],
      activeCutins: ["rainbow"],
      latestCutin: singleCutin("rainbow", "after_second_stop"),
      reach: "PINZORO",
      vita: {
        active: true,
        msPerFace: 142,
        target: { mode: "hit", faces: [1], reach: "PINZORO" },
        missed: false,
      },
    };
    const config: SlotSpinConfig = { allowVita: true, vitaTriggerRate: 1 };

    const missedRes = transitionSlotSpin(
      baseState,
      { type: "REEL_STOP", reelIndex: 2, observedFace: 4 },
      config,
    );
    expect(missedRes.state.finalDice).toEqual([1, 1, 4]);
    expect(missedRes.state.finalHand).toEqual(evaluateHand([1, 1, 4]));
    expect(missedRes.state.vita.missed).toBe(true);
    expect(missedRes.emittedCues.some((cue) => cue.type === "VITA_MISS")).toBe(true);

    const hitRes = transitionSlotSpin(
      baseState,
      { type: "REEL_STOP", reelIndex: 2, observedFace: 1 },
      config,
    );
    expect(hitRes.state.finalDice).toEqual([1, 1, 1]);
    expect(hitRes.state.finalHand?.kind).toBe("PINZORO");
    expect(hitRes.state.vita.missed).toBe(false);
    expect(hitRes.emittedCues.some((cue) => cue.type === "VITA_MISS")).toBe(false);
    expect(hitRes.emittedCues.some((cue) => cue.type === "FREEZE")).toBe(false);
  });

  it("虹でも狙える正役がない12はヒフミ回避とし、実測した3を上書きしない", () => {
    const config = {
      allowVita: true,
      vitaTriggerRate: 0.4,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };
    const before: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [1, 2, 3],
      stoppedReels: [1, null, null],
      stopOrder: [0],
      activeCutins: ["rainbow"],
      latestCutin: singleCutin("rainbow", "spin_start"),
    };
    const values = [0.999, 0.2];
    const second = transitionSlotSpin(
      before,
      { type: "REEL_STOP", reelIndex: 1 },
      config,
      () => values.shift() ?? 0.999,
    );
    expect(second.state.vita.target).toEqual({ mode: "avoid", faces: [3], reach: "HIFUMI" });
    const third = transitionSlotSpin(
      second.state,
      { type: "REEL_STOP", reelIndex: 2, observedFace: 3 },
      config,
    );
    expect(third.state.finalDice).toEqual([1, 2, 3]);
    expect(third.state.vita.missed).toBe(true);
    expect(third.emittedCues.some((c) => c.type === "VITA_MISS")).toBe(true);
    expect(resolveVitaTarget([1, 3], 1, ["rainbow"])).toEqual({
      mode: "hit",
      faces: [1],
      reach: "HIFUMI",
    });
  });

  it("ヒフミリーチのビタ押しはavoidモードで危険目を踏むとVITA_MISS、回避で成功となる", () => {
    const target = resolveVitaTarget([1, 2], 3, ["blood"]);
    expect(target).toEqual({ mode: "avoid", faces: [3], reach: "HIFUMI" });
    if (target !== null) {
      expect(evaluateVitaMissed(target, 3)).toBe(true);
      expect(evaluateVitaMissed(target, 5)).toBe(false);
    }

    const nonReachWithCutin = resolveVitaTarget([1, 5], 1, ["rainbow"]);
    expect(nonReachWithCutin).toEqual({ mode: "hit", faces: [1], reach: "NONE" });

    const nonReachWithoutCutin = resolveVitaTarget([1, 5], 1, []);
    expect(nonReachWithoutCutin).toBeNull();
  });

  it("ビタ押し速度は最新カットインの固定速度・負の系レンジ・デフォルト速度を反映する", () => {
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 1,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };

    const cases: readonly {
      readonly cutin: CutinKind | null;
      readonly expectedMin: number;
      readonly expectedMax: number;
    }[] = [
      { cutin: null, expectedMin: DEFAULT_VITA_MS_PER_FACE, expectedMax: DEFAULT_VITA_MS_PER_FACE },
      { cutin: "red", expectedMin: 130, expectedMax: 130 },
      { cutin: "vip_mpose", expectedMin: 158, expectedMax: 158 },
      { cutin: "blood", expectedMin: 76, expectedMax: 90 },
    ];

    for (const item of cases) {
      const preSecond: SlotSpinState = {
        ...createInitialSlotSpinState(),
        phase: "spinning",
        plannedSequence: [1, 2, 3],
        stoppedReels: [1, null, null],
        stopOrder: [0],
        activeCutins: item.cutin === null ? [] : [item.cutin],
        latestCutin: item.cutin === null ? null : singleCutin(item.cutin, "spin_start"),
      };
      const rngSeq = [0.99, 0.39, 0.99];
      let rngIdx = 0;
      const res = transitionSlotSpin(
        preSecond,
        { type: "REEL_STOP", reelIndex: 1 },
        config,
        () => rngSeq[rngIdx++] ?? 0.99,
      );
      expect(res.state.latestCutin).toBe(preSecond.latestCutin);
      expect(res.state.vita.active).toBe(true);
      if (item.cutin === "blood") expect(res.state.vita.msPerFace).toBe(90);
      expect(res.state.vita.msPerFace).toBeGreaterThanOrEqual(item.expectedMin);
      expect(res.state.vita.msPerFace).toBeLessThanOrEqual(item.expectedMax);
    }
  });

  it("オンラインモード（allowVita=false）ではPINZORO/HIFUMIリーチでもビタ押しが発動しない", () => {
    const config: SlotSpinConfig = {
      allowVita: false,
      vitaTriggerRate: 1,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };
    const cases: readonly {
      readonly expectedReach: "PINZORO" | "HIFUMI";
      readonly rngVals: readonly number[];
    }[] = [
      { expectedReach: "PINZORO", rngVals: [0.01, 0.01, 0.4, 0.99, 0.99, 0.99] },
      { expectedReach: "HIFUMI", rngVals: [0.01, 0.2, 0.6, 0.99, 0.99, 0.99] },
    ];

    for (const item of cases) {
      let idx = 0;
      const rng: Rng = () => item.rngVals[idx++] ?? 0.99;
      let { state } = transitionSlotSpin(
        createInitialSlotSpinState(),
        { type: "SPIN_START" },
        config,
        rng,
      );
      ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: 0 }, config, rng));
      ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: 1 }, config, rng));
      expect(state.reach).toBe(item.expectedReach);
      expect(state.vita.active).toBe(false);
      expect(state.cues.some((cue) => cue.type === "VITA_CHANCE")).toBe(false);
    }
  });
});

describe("slotSession REEL_RESPIN extension point", () => {
  it("override_stopped で指定リールを解放し約束を守った再抽選後に完走できる", () => {
    const config: SlotSpinConfig = {
      allowVita: false,
      vitaTriggerRate: 0,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };
    const rng = createSeededRng(42);

    const midState: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [4, 4, 5],
      stoppedReels: [4, 4, null],
      stopOrder: [0, 1],
      activeCutins: ["rainbow"],
      latestCutin: singleCutin("rainbow", "after_first_stop"),
      reach: "ARASHI",
    };

    const respin = transitionSlotSpin(
      midState,
      {
        type: "REEL_RESPIN",
        reelIndices: [1],
        reason: "reversal",
        mode: "override_stopped",
      },
      config,
      rng,
    );

    expect(respin.state.phase).toBe("spinning");
    expect(respin.state.stoppedReels).toEqual([4, null, null]);
    expect(respin.state.stopOrder).toEqual([0]);
    expect(respin.state.reach).toBe("NONE");
    expect(respin.state.vita.active).toBe(false);
    expect(
      satisfiesAllCutinPromises(
        evaluateHand(respin.state.plannedSequence),
        respin.state.activeCutins,
      ),
    ).toBe(true);
    expect(respin.emittedCues).toEqual([
      {
        type: "REEL_RESPIN",
        reelIndices: [1],
        reason: "reversal",
        nextPlannedDice: respin.state.plannedSequence,
      },
    ]);

    const afterSecond = transitionSlotSpin(
      respin.state,
      { type: "REEL_STOP", reelIndex: 1 },
      config,
      rng,
    );
    const afterThird = transitionSlotSpin(
      afterSecond.state,
      { type: "REEL_STOP", reelIndex: 2 },
      config,
      rng,
    );

    expect(afterThird.state.phase).toBe("completed");
    expect(afterThird.state.finalHand).not.toBeNull();
    if (afterThird.state.finalHand !== null) {
      expect(
        satisfiesAllCutinPromises(afterThird.state.finalHand, afterThird.state.activeCutins),
      ).toBe(true);
    }
  });

  it("idle状態でのREEL_RESPINは何も変更せず安全に無視する", () => {
    const initial = createInitialSlotSpinState();
    const res = transitionSlotSpin(
      initial,
      {
        type: "REEL_RESPIN",
        reelIndices: [2],
        reason: "upgrade",
        mode: "override_stopped",
      },
      { allowVita: true, vitaTriggerRate: 1 },
    );

    expect(res.state).toBe(initial);
    expect(res.emittedCues).toEqual([]);
  });

  it("赤でも[1,2]停止ではヒフミだけを回避する", () => {
    const target = resolveVitaTarget([1, 2], 1, ["red"]);
    expect(target).toEqual({ mode: "avoid", faces: [3], reach: "HIFUMI" });
    if (target !== null) {
      expect(evaluateVitaMissed(target, 1)).toBe(false);
      expect(evaluateVitaMissed(target, 2)).toBe(false);
      expect(evaluateVitaMissed(target, 3)).toBe(true);
      expect(evaluateVitaMissed(target, 4)).toBe(false);
    }

    const dangerTarget = resolveVitaTarget([1, 2], 3, ["blood"]);
    expect(dangerTarget).toEqual({ mode: "avoid", faces: [3], reach: "HIFUMI" });
    if (dangerTarget !== null) {
      expect(evaluateVitaMissed(dangerTarget, 4)).toBe(false);
      expect(evaluateVitaMissed(dangerTarget, 3)).toBe(true);
    }

    expect(resolveVitaTarget([5, 3], 5, ["black"])).toBeNull();
    expect(resolveVitaTarget([1, 4], 4, ["gray"])).toBeNull();
    expect(resolveVitaTarget([2, 5], 2, ["blue", "blood"])).toBeNull();
  });

  it("REEL_RESPINのpreserve_stoppedは既停止リールを除外し全停止済みならnoOpにする", () => {
    const rng = createSeededRng(42);
    const config: SlotSpinConfig = { allowVita: false, vitaTriggerRate: 0 };
    const started = transitionSlotSpin(
      createInitialSlotSpinState(),
      { type: "SPIN_START" },
      config,
      rng,
    );
    const afterFirst = transitionSlotSpin(
      started.state,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
      rng,
    );
    const partialRespin = transitionSlotSpin(
      afterFirst.state,
      { type: "REEL_RESPIN", reelIndices: [0, 1], reason: "upgrade", mode: "preserve_stopped" },
      config,
      rng,
    );
    expect(partialRespin.state.stoppedReels[0]).toBe(afterFirst.state.stoppedReels[0]);
    expect(partialRespin.emittedCues).toHaveLength(1);
    expect(partialRespin.emittedCues[0]).toMatchObject({ type: "REEL_RESPIN", reelIndices: [1] });

    const onlyStoppedRespin = transitionSlotSpin(
      afterFirst.state,
      { type: "REEL_RESPIN", reelIndices: [0], reason: "upgrade", mode: "preserve_stopped" },
      config,
      rng,
    );
    expect(onlyStoppedRespin.state).toBe(afterFirst.state);
    expect(onlyStoppedRespin.emittedCues).toEqual([]);
  });

  it("既発カットイン公約を満たす候補がないREEL_RESPINは状態とキューを変更せず拒否する", () => {
    const completedWithBloodMiss: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "completed",
      plannedSequence: [1, 1, 1],
      stoppedReels: [1, 1, 5],
      stopOrder: [0, 1, 2],
      activeCutins: ["vip_hip", "blood"],
      reach: "PINZORO",
      finalDice: [1, 1, 5],
      finalHand: evaluateHand([1, 1, 5]),
    };

    const rejected = transitionSlotSpin(
      completedWithBloodMiss,
      { type: "REEL_RESPIN", reelIndices: [0], reason: "reversal", mode: "override_stopped" },
      { allowVita: false, vitaTriggerRate: 0 },
    );

    expect(rejected.state).toBe(completedWithBloodMiss);
    expect(rejected.emittedCues).toEqual([]);
  });

  it("血とVIPの複合時は公約外の出目が成立し得る2リール目でビタ押しを発動しない", () => {
    const firstStopped: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [1, 2, 3],
      stoppedReels: [1, null, null],
      stopOrder: [0],
      activeCutins: ["blood", "vip_hip"],
      latestCutin: singleCutin("vip_hip", "after_first_stop"),
    };
    const afterSecond = transitionSlotSpin(
      firstStopped,
      { type: "REEL_STOP", reelIndex: 1 },
      { allowVita: true, vitaTriggerRate: 1, firstStopRerollRate: 0, secondStopRerollRate: 0 },
      () => 0,
    );
    expect(afterSecond.state.vita.active).toBe(false);
    expect(afterSecond.emittedCues.some((cue) => cue.type === "VITA_CHANCE")).toBe(false);
  });
});

function singleCutin(kind: CutinKind, timing: CutinTiming) {
  const message = CUTIN_DEFINITIONS[kind].repertoire[0];
  return {
    kind,
    timing,
    message,
    progressionMode: "single",
    steps: [
      { kind, message, placement: isChanceCutinKind(kind) ? DEFAULT_SINGLE_BAND_PLACEMENT : null },
    ],
  } as const;
}
