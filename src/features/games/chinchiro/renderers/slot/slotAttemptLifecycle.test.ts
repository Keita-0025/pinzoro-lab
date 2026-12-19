import { describe, expect, it } from "vitest";
import { FREEZE_RESPIN_MS_PER_FACE } from "@/domain/games/chinchiro/freeze.data";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import {
  hasUncommittedSlotSpin,
  resolveFreezeResumePlan,
  resolveFreezeResumeStopDelaysMs,
  resolveRemainingFreezeReels,
  resolveSlotAttemptLifecycleAction,
  shouldUnlockAbortedVitaReel,
} from "@/features/games/chinchiro/renderers/slot/slotAttemptLifecycle";

function createSpinStateWithSeq(
  seq: readonly number[],
  config: SlotSpinConfig = { allowVita: false },
): SlotSpinState {
  let idx = 0;
  return transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    () => seq[idx++] ?? 0.99,
  ).state;
}

describe("slotAttemptLifecycle", () => {
  it("同一attemptキーの一時disabledでは内部出目・停止状態・演出予定を保持し復帰後に再抽選できない", () => {
    const attemptKey = "round:1:actor:host:roll:0";
    const config: SlotSpinConfig = { allowVita: false };
    const started = createSpinStateWithSeq([0.1, 0.4, 0.7, 0.99, 0.01], config);
    const afterFirstStop = transitionSlotSpin(
      started,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
    ).state;

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: attemptKey,
        inFlightAttemptKey: attemptKey,
        spinState: afterFirstStop,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("keep");

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: false,
        rollAttemptKey: attemptKey,
        inFlightAttemptKey: attemptKey,
        spinState: afterFirstStop,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("keep");

    const retryLever = transitionSlotSpin(
      afterFirstStop,
      { type: "SPIN_START" },
      config,
      () => 0.9,
    );
    expect(retryLever.state).toBe(afterFirstStop);
    expect(retryLever.emittedCues).toEqual([]);

    const afterSecondStop = transitionSlotSpin(
      afterFirstStop,
      { type: "REEL_STOP", reelIndex: 1 },
      config,
    ).state;
    const completed = transitionSlotSpin(
      afterSecondStop,
      { type: "REEL_STOP", reelIndex: 2 },
      config,
    ).state;
    expect(completed.phase).toBe("completed");
    expect(completed.finalDice).toEqual(started.internalDice);
  });

  it("試行キー変更またはキー消滅(ターン終了/SETTLED)時はdisabledに関わらず破棄(reset)を返す", () => {
    const spinning = createSpinStateWithSeq([0.1, 0.2, 0.3, 0.99, 0.01]);

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: "round:1:actor:child1:roll:0",
        inFlightAttemptKey: "round:1:actor:host:roll:0",
        spinState: spinning,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("reset");

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: false,
        rollAttemptKey: "round:1:actor:host:roll:1",
        inFlightAttemptKey: "round:1:actor:host:roll:0",
        spinState: spinning,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("reset");

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: undefined,
        inFlightAttemptKey: "round:1:actor:host:roll:0",
        spinState: spinning,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("reset");

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: undefined,
        inFlightAttemptKey: null,
        spinState: spinning,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("reset");
  });

  it("フリーズ発動中の一時disabledはsuspend_freezeし、同一キー復帰時にresume_freezeで残りリールを完走できる", () => {
    const attemptKey = "round:2:actor:host:roll:0";
    const config: SlotSpinConfig = { allowVita: false };
    const frozenAtStart = createSpinStateWithSeq([0.05, 0.05, 0.05, 0.01, 0.1, 0.1, 0.5], config);
    expect(frozenAtStart.freeze.triggered).toBe(true);
    expect(frozenAtStart.internalDice).toEqual([1, 1, 1]);

    const afterReel0 = transitionSlotSpin(
      frozenAtStart,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
    ).state;

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: attemptKey,
        inFlightAttemptKey: attemptKey,
        spinState: afterReel0,
        isResultCommitted: false,
        isFreezeLocked: true,
      }),
    ).toBe("suspend_freeze");

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: false,
        rollAttemptKey: attemptKey,
        inFlightAttemptKey: attemptKey,
        spinState: afterReel0,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("resume_freeze");

    const remaining = resolveRemainingFreezeReels(afterReel0.stoppedReels);
    expect(remaining).toEqual([1, 2]);
    expect(resolveFreezeResumeStopDelaysMs(remaining.length, false)).toEqual([280, 620]);
    expect(resolveFreezeResumeStopDelaysMs(remaining.length, true)).toEqual([160, 340]);

    let state = afterReel0;
    for (const reelIndex of remaining) {
      state = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config).state;
    }
    expect(state.phase).toBe("completed");
    expect(state.finalDice).toEqual([1, 1, 1]);

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: false,
        rollAttemptKey: attemptKey,
        inFlightAttemptKey: attemptKey,
        spinState: afterReel0,
        isResultCommitted: false,
        isFreezeLocked: true,
      }),
    ).toBe("keep");
  });

  it("確定済みスピンやidleはdisabledでもkeepを返す", () => {
    const idle = createInitialSlotSpinState();
    expect(hasUncommittedSlotSpin(idle, false)).toBe(false);
    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: undefined,
        inFlightAttemptKey: null,
        spinState: idle,
        isResultCommitted: false,
        isFreezeLocked: false,
      }),
    ).toBe("keep");

    const config: SlotSpinConfig = { allowVita: false };
    let state = createSpinStateWithSeq([0.2, 0.5, 0.8, 0.99, 0.01], config);
    for (const reelIndex of [0, 1, 2] as const) {
      state = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config).state;
    }
    expect(hasUncommittedSlotSpin(state, true)).toBe(false);
    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: undefined,
        inFlightAttemptKey: null,
        spinState: state,
        isResultCommitted: true,
        isFreezeLocked: false,
      }),
    ).toBe("keep");
  });

  it("resolveFreezeResumePlanは未停止リールとtriggerの速度を伝搬し、trigger欠損時は既定速度へフォールバックする", () => {
    const config: SlotSpinConfig = { allowVita: false };
    const frozen = createSpinStateWithSeq([0.05, 0.05, 0.05, 0.01, 0.1, 0.1, 0.5], config);
    const afterReel0 = transitionSlotSpin(
      frozen,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
    ).state;

    expect(resolveFreezeResumePlan(afterReel0)).toEqual({
      remainingReels: [1, 2],
      respinMsPerFace: FREEZE_RESPIN_MS_PER_FACE,
    });

    const customTrigger = afterReel0.freeze.trigger
      ? { ...afterReel0.freeze.trigger, respinMsPerFace: 240 }
      : null;
    expect(
      resolveFreezeResumePlan({
        ...afterReel0,
        freeze: { triggered: true, trigger: customTrigger },
      }),
    ).toEqual({
      remainingReels: [1, 2],
      respinMsPerFace: 240,
    });

    expect(
      resolveFreezeResumePlan({
        ...afterReel0,
        freeze: { triggered: true, trigger: null },
      }),
    ).toEqual({
      remainingReels: [1, 2],
      respinMsPerFace: FREEZE_RESPIN_MS_PER_FACE,
    });
  });

  it("shouldUnlockAbortedVitaReelはdisabledやフリーズ競合で未停止ビタ確定が棄却された時のみtrueを返す", () => {
    const config: SlotSpinConfig = { allowVita: true };
    const started = createSpinStateWithSeq([0.05, 0.05, 0.05, 0.99, 0.01, 0.1], config);
    const after1 = transitionSlotSpin(started, { type: "REEL_STOP", reelIndex: 0 }, config).state;
    const after2 = transitionSlotSpin(after1, { type: "REEL_STOP", reelIndex: 1 }, config).state;
    expect(after2.vita.active).toBe(true);

    expect(shouldUnlockAbortedVitaReel(after2, 2, true, false)).toBe(true);
    expect(shouldUnlockAbortedVitaReel(after2, 2, false, true)).toBe(true);
    expect(shouldUnlockAbortedVitaReel(after2, 2, false, false)).toBe(false);
    expect(shouldUnlockAbortedVitaReel(after2, 0, true, false)).toBe(false);

    const completed = transitionSlotSpin(
      after2,
      { type: "REEL_STOP", reelIndex: 2, observedFace: 1 },
      config,
    ).state;
    expect(shouldUnlockAbortedVitaReel(completed, 2, true, false)).toBe(false);

    const frozenSpinning = {
      ...after2,
      freeze: { triggered: true, trigger: after2.freeze.trigger },
    };
    expect(shouldUnlockAbortedVitaReel(frozenSpinning, 2, false, false)).toBe(true);
    expect(shouldUnlockAbortedVitaReel(frozenSpinning, 0, false, false)).toBe(false);
  });

  it("フリーズ第3自動停止コミット後のクールダウン中はdisabledになってもsuspend_freezeせずkeepを返す", () => {
    const config: SlotSpinConfig = { allowVita: false };
    let state = createSpinStateWithSeq([0.05, 0.05, 0.05, 0.01, 0.1, 0.1, 0.5], config);
    expect(state.freeze.triggered).toBe(true);
    for (const reelIndex of [0, 1, 2] as const) {
      state = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config).state;
    }
    expect(state.phase).toBe("completed");
    expect(state.freeze.triggered).toBe(true);

    expect(
      resolveSlotAttemptLifecycleAction({
        disabled: true,
        rollAttemptKey: "round:2:actor:child1:roll:0",
        inFlightAttemptKey: null,
        spinState: state,
        isResultCommitted: true,
        isFreezeLocked: true,
      }),
    ).toBe("keep");
  });
});
