import { describe, expect, it } from "vitest";
import { isThrowStyleAvailable } from "@/domain/chips/betMotion";
import {
  ALL_THROW_STYLES,
  type StageModeId,
  type ThrowStyleId,
} from "@/domain/chips/betMotion.data";
import {
  clearBetConfirmGuard,
  createBetConfirmGuardState,
  createBetStageResetInput,
  evaluateBetConfirmGuard,
  isSameBetStageResetInput,
  normalizeBetStageTurnKey,
  resolveInitialBetAmount,
  resolveInitialStageMode,
  syncBetConfirmGuardTurn,
  tryConfirmBetTurn,
  tryQuickStartTurn,
} from "@/domain/chips/betStageState";

function createDeterministicRng(seed = 424242): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe("betStageState", () => {
  it("初期BET金額と初期モード、リセット入力比較を境界値を含めて正しく解決する", () => {
    expect(resolveInitialBetAmount(undefined)).toBe(5000);
    expect(resolveInitialBetAmount(0)).toBe(5000);
    expect(resolveInitialBetAmount(-100)).toBe(5000);
    expect(resolveInitialBetAmount(100.5)).toBe(5000);
    expect(resolveInitialBetAmount(1_000_001)).toBe(5000);
    expect(resolveInitialBetAmount(Number.NaN)).toBe(5000);
    expect(resolveInitialBetAmount(Number.POSITIVE_INFINITY)).toBe(5000);
    expect(resolveInitialBetAmount(1)).toBe(1);
    expect(resolveInitialBetAmount(100)).toBe(100);
    expect(resolveInitialBetAmount(777)).toBe(777);
    expect(resolveInitialBetAmount(1_000_000)).toBe(1_000_000);

    expect(resolveInitialStageMode(5000, true)).toBe("opening");

    const rng = createDeterministicRng(7777);
    const seenModes = new Set<StageModeId>();
    let previousMode: StageModeId = "opening";
    for (let step = 0; step < 24; step += 1) {
      const nextMode = resolveInitialStageMode(5000, false, previousMode, new Map(), rng);
      expect(nextMode).not.toBe("opening");
      expect(nextMode).not.toBe(previousMode);
      expect(ALL_THROW_STYLES).toContain(nextMode as ThrowStyleId);
      seenModes.add(nextMode);
      previousMode = nextMode;
    }
    expect(seenModes.size).toBeGreaterThan(1);

    const smallAmountMode = resolveInitialStageMode(1000, true, "stack", new Map(), rng);
    expect(smallAmountMode).not.toBe("opening");
    expect(smallAmountMode).not.toBe("stack");
    expect(isThrowStyleAvailable(1000, smallAmountMode as ThrowStyleId)).toBe(true);

    for (const smallAmount of [1, 50]) {
      let prev: StageModeId = "opening";
      const bags = new Map<number, ThrowStyleId[]>();
      for (let step = 0; step < 20; step += 1) {
        const mode = resolveInitialStageMode(smallAmount, false, prev, bags, rng);
        expect(mode).not.toBe("opening");
        expect(mode).not.toBe(prev);
        expect(mode.startsWith("drop")).toBe(false);
        expect(isThrowStyleAvailable(smallAmount, mode as ThrowStyleId)).toBe(true);
        prev = mode;
      }
    }

    expect(normalizeBetStageTurnKey(undefined)).toBe("__default__");
    expect(normalizeBetStageTurnKey("0-1-local-3")).toBe("0-1-local-3");

    const base = createBetStageResetInput("0-0-local-2", 100, false);
    expect(isSameBetStageResetInput(null, base)).toBe(false);
    expect(
      isSameBetStageResetInput(base, createBetStageResetInput("0-0-local-2", 100, false)),
    ).toBe(true);
    expect(
      isSameBetStageResetInput(base, createBetStageResetInput("0-1-local-3", 100, false)),
    ).toBe(false);
    expect(
      isSameBetStageResetInput(base, createBetStageResetInput("0-0-local-2", 500, false)),
    ).toBe(false);
    expect(isSameBetStageResetInput(base, createBetStageResetInput("0-0-local-2", 100, true))).toBe(
      false,
    );
    expect(
      isSameBetStageResetInput(
        createBetStageResetInput("a:100", 500, false),
        createBetStageResetInput("a", 100, false),
      ),
    ).toBe(false);
  });

  it("1人目の確定直後の二重確定とクイックスタート連打をブロックし、2人目遷移時は同期前でも即座にガード状態に入る", () => {
    const initial = createBetConfirmGuardState("0-0-local-2", 0);
    expect(evaluateBetConfirmGuard(initial, "0-0-local-2", 0)).toEqual({
      isConfirming: false,
      isConfirmGuarded: false,
      isConfirmDisabled: false,
      isQuickStartDisabled: false,
    });

    const firstConfirm = tryConfirmBetTurn(initial, "0-0-local-2", 0);
    expect(firstConfirm.accepted).toBe(true);
    expect(evaluateBetConfirmGuard(firstConfirm.nextState, "0-0-local-2", 0)).toEqual({
      isConfirming: true,
      isConfirmGuarded: false,
      isConfirmDisabled: true,
      isQuickStartDisabled: true,
    });

    const duplicateConfirm = tryConfirmBetTurn(firstConfirm.nextState, "0-0-local-2", 0);
    expect(duplicateConfirm.accepted).toBe(false);

    const quickStartAfterConfirm = tryQuickStartTurn(firstConfirm.nextState, "0-0-local-2", 0);
    expect(quickStartAfterConfirm.accepted).toBe(false);

    expect(evaluateBetConfirmGuard(firstConfirm.nextState, "0-1-local-3", 400)).toEqual({
      isConfirming: false,
      isConfirmGuarded: true,
      isConfirmDisabled: true,
      isQuickStartDisabled: false,
    });
    expect(tryConfirmBetTurn(firstConfirm.nextState, "0-1-local-3", 400).accepted).toBe(false);
  });

  it("最大8人（子7人）の連続遷移で毎回400msガードが再適用され、古いターンや別時間の解除通知では次ターンが解除されない", () => {
    let state = createBetConfirmGuardState("0-0-local-2", 0);
    const first = tryConfirmBetTurn(state, "0-0-local-2", 0);
    expect(first.accepted).toBe(true);
    state = first.nextState;

    for (let childIndex = 1; childIndex < 7; childIndex += 1) {
      const turnKey = `0-${childIndex}-local-${childIndex + 2}`;
      const previousTurnKey = `0-${childIndex - 1}-local-${childIndex + 1}`;

      expect(evaluateBetConfirmGuard(state, turnKey, 400).isConfirmGuarded).toBe(true);
      expect(tryConfirmBetTurn(state, turnKey, 400).accepted).toBe(false);

      state = syncBetConfirmGuardTurn(state, turnKey, 400);
      expect(evaluateBetConfirmGuard(state, turnKey, 400).isConfirmDisabled).toBe(true);

      const afterStaleTurnTimer = clearBetConfirmGuard(state, previousTurnKey, 400);
      expect(evaluateBetConfirmGuard(afterStaleTurnTimer, turnKey, 400).isConfirmGuarded).toBe(
        true,
      );

      const afterStaleDurationTimer = clearBetConfirmGuard(afterStaleTurnTimer, turnKey, 600);
      expect(evaluateBetConfirmGuard(afterStaleDurationTimer, turnKey, 400).isConfirmGuarded).toBe(
        true,
      );

      state = clearBetConfirmGuard(afterStaleDurationTimer, turnKey, 400);
      expect(evaluateBetConfirmGuard(state, turnKey, 400)).toEqual({
        isConfirming: false,
        isConfirmGuarded: false,
        isConfirmDisabled: false,
        isQuickStartDisabled: false,
      });

      const confirmed = tryConfirmBetTurn(state, turnKey, 400);
      expect(confirmed.accepted).toBe(true);
      state = confirmed.nextState;
      expect(tryConfirmBetTurn(state, turnKey, 400).accepted).toBe(false);
    }
  });

  it("同一ターンでガード時間が変わった場合や非有限値・クイックスタート・ターン再訪を安全に扱う", () => {
    let state = createBetConfirmGuardState("turn:1", 400);
    state = clearBetConfirmGuard(state, "turn:1", 400);
    expect(evaluateBetConfirmGuard(state, "turn:1", 400).isConfirmGuarded).toBe(false);
    expect(evaluateBetConfirmGuard(state, "turn:1", 600).isConfirmGuarded).toBe(true);
    expect(evaluateBetConfirmGuard(state, "turn:1", 0).isConfirmGuarded).toBe(false);
    expect(evaluateBetConfirmGuard(state, "turn:1", -100).isConfirmGuarded).toBe(false);
    expect(evaluateBetConfirmGuard(state, "turn:1", Number.NaN).isConfirmGuarded).toBe(false);
    expect(
      evaluateBetConfirmGuard(state, "turn:1", Number.POSITIVE_INFINITY).isConfirmGuarded,
    ).toBe(false);

    const quickStart = tryQuickStartTurn(state, "turn:1", 400);
    expect(quickStart.accepted).toBe(true);
    expect(tryQuickStartTurn(quickStart.nextState, "turn:1", 400).accepted).toBe(false);
    expect(tryConfirmBetTurn(quickStart.nextState, "turn:1", 400).accepted).toBe(false);

    const movedToNext = syncBetConfirmGuardTurn(quickStart.nextState, "turn:2", 400);
    const revisited = syncBetConfirmGuardTurn(movedToNext, "turn:1", 400);
    expect(evaluateBetConfirmGuard(revisited, "turn:1", 400)).toEqual({
      isConfirming: false,
      isConfirmGuarded: true,
      isConfirmDisabled: true,
      isQuickStartDisabled: false,
    });
  });
});
