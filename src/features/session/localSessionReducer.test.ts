import { describe, expect, it } from "vitest";
import {
  INITIAL_LOCAL_SESSION_STATE,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

const BASE_CHINCHIRO_CONFIG = {
  gameType: "chinchiro" as const,
  initialChips: 1000,
  baseBet: 100,
  maxRolls: 3,
  allowVita: false,
  vitaTriggerRate: 0,
};

describe("localSessionReducer BET phase and game switching", () => {
  it("チンチロ開始時はBETフェーズに入り、子全員の個別BET確定後にラウンドが始まる", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー"],
      config: BASE_CHINCHIRO_CONFIG,
    });

    expect(state.betPhase).toEqual({
      parentId: "local-1",
      childIds: ["local-2", "local-3"],
      activeChildIndex: 0,
      bets: {},
    });
    expect(state.activeRound).toBeNull();

    expect(localSessionReducer(state, { type: "APPLY_ROLL", dice: [1, 1, 1] })).toBe(state);
    expect(localSessionReducer(state, { type: "NEXT_ROUND" })).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-2",
        roundIndex: 0,
        amount: 0,
      }),
    ).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-2",
        roundIndex: 0,
        amount: -100,
      }),
    ).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-2",
        roundIndex: 0,
        amount: 1.5,
      }),
    ).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-2",
        roundIndex: 0,
        amount: Number.NaN,
      }),
    ).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-3",
        roundIndex: 0,
        amount: 500,
      }),
    ).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-2",
        roundIndex: 1,
        amount: 500,
      }),
    ).toBe(state);

    state = localSessionReducer(state, {
      type: "CONFIRM_CHILD_BET",
      childId: "local-2",
      roundIndex: 0,
      amount: 500,
    });
    expect(state.betPhase?.activeChildIndex).toBe(1);
    expect(state.betPhase?.bets).toEqual({ "local-2": 500 });
    expect(state.activeRound).toBeNull();

    const duplicateConfirm = localSessionReducer(state, {
      type: "CONFIRM_CHILD_BET",
      childId: "local-2",
      roundIndex: 0,
      amount: 500,
    });
    expect(duplicateConfirm).toBe(state);
    expect(duplicateConfirm.betPhase?.activeChildIndex).toBe(1);
    expect(duplicateConfirm.betPhase?.bets).toEqual({ "local-2": 500 });
    expect(duplicateConfirm.activeRound).toBeNull();

    state = localSessionReducer(state, {
      type: "CONFIRM_CHILD_BET",
      childId: "local-3",
      roundIndex: 0,
      amount: 200,
    });
    expect(state.betPhase).toBeNull();
    expect(state.activeRound?.gameType).toBe("chinchiro");
    if (state.activeRound?.gameType === "chinchiro") {
      expect(state.activeRound.state.childBets).toEqual({ "local-2": 500, "local-3": 200 });
    }

    expect(localSessionReducer(state, { type: "NEXT_ROUND" })).toBe(state);
    expect(
      localSessionReducer(state, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-3",
        roundIndex: 0,
        amount: 100,
      }),
    ).toBe(state);

    state = localSessionReducer(state, { type: "APPLY_ROLL", dice: [1, 1, 1] });
    expect(state.session?.participants[0]?.currentChips).toBe(4500);
    expect(state.session?.participants[1]?.currentChips).toBe(-1500);
    expect(state.session?.participants[2]?.currentChips).toBe(0);

    const nextRoundState = localSessionReducer(state, { type: "NEXT_ROUND" });
    expect(nextRoundState.activeRound).toBeNull();
    expect(nextRoundState.betPhase).toEqual({
      parentId: "local-2",
      childIds: ["local-1", "local-3"],
      activeChildIndex: 0,
      bets: {},
    });
    expect(
      localSessionReducer(nextRoundState, {
        type: "CONFIRM_CHILD_BET",
        childId: "local-1",
        roundIndex: 0,
        amount: 300,
      }),
    ).toBe(nextRoundState);
  });

  it("一部プレイヤーがBET確定後にデフォルトBET即開始しても確定済みBETを保持する", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー"],
      config: BASE_CHINCHIRO_CONFIG,
    });

    state = localSessionReducer(state, {
      type: "CONFIRM_CHILD_BET",
      childId: "local-2",
      roundIndex: 0,
      amount: 1000,
    });
    state = localSessionReducer(state, {
      type: "ADD_CHIPS",
      participantId: "local-2",
      amount: 500,
    });
    expect(state.betPhase?.bets).toEqual({ "local-2": 1000 });
    expect(state.session?.participants[1]?.currentChips).toBe(1500);

    state = localSessionReducer(state, { type: "SKIP_BET_PHASE_WITH_DEFAULT" });
    expect(state.betPhase).toBeNull();
    expect(state.activeRound?.gameType).toBe("chinchiro");
    if (state.activeRound?.gameType === "chinchiro") {
      expect(state.activeRound.state.childBets).toEqual({ "local-2": 1000, "local-3": 100 });
    }
  });

  it("同一ゲームの再選択は進行中BETやラウンドを破棄せず、別ゲーム切替と終了・リセットが整合する", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー"],
      config: BASE_CHINCHIRO_CONFIG,
    });

    state = localSessionReducer(state, {
      type: "CONFIRM_CHILD_BET",
      childId: "local-2",
      roundIndex: 0,
      amount: 500,
    });
    const sameGameState = localSessionReducer(state, {
      type: "SWITCH_GAME",
      gameType: "chinchiro",
    });
    expect(sameGameState).toBe(state);

    const finishedDuringBet = localSessionReducer(state, { type: "FINISH_SESSION" });
    expect(finishedDuringBet.betPhase).toBeNull();
    expect(finishedDuringBet.activeRound).toBeNull();
    expect(finishedDuringBet.summary).toHaveLength(3);
    expect(finishedDuringBet.summary.every((entry) => entry.netProfit === 0)).toBe(true);

    const resetState = localSessionReducer(state, { type: "RESET" });
    expect(resetState).toEqual(INITIAL_LOCAL_SESSION_STATE);
  });

  it("全員デフォルトBETで即開始し、精算結果と親番を引き継いだままブラックジャックとチンチロを往復できる", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ"],
      config: BASE_CHINCHIRO_CONFIG,
    });

    state = localSessionReducer(state, { type: "SKIP_BET_PHASE_WITH_DEFAULT" });
    expect(state.betPhase).toBeNull();
    expect(state.activeRound?.gameType).toBe("chinchiro");

    state = localSessionReducer(state, {
      type: "APPLY_ROLL",
      dice: [1, 1, 1],
    });

    expect(state.session?.participants[0]?.currentChips).toBe(1500);
    expect(state.session?.participants[1]?.currentChips).toBe(500);
    expect(state.session?.currentParentIndex).toBe(1);
    expect(state.session?.rounds[0]?.gameType).toBe("chinchiro");

    state = localSessionReducer(state, {
      type: "SWITCH_GAME",
      gameType: "blackjack",
    });

    expect(state.config.gameType).toBe("blackjack");
    expect(state.betPhase).toBeNull();
    expect(state.activeRound?.gameType).toBe("blackjack");
    expect(state.activeRound?.state.parentId).toBe("local-2");
    expect(state.session?.participants[0]?.currentChips).toBe(1500);
    expect(state.session?.participants[1]?.currentChips).toBe(500);

    if (
      state.activeRound?.gameType === "blackjack" &&
      state.activeRound.state.phase !== "SETTLED"
    ) {
      state = localSessionReducer(state, {
        type: "APPLY_BLACKJACK_ACTION",
        action: "STAND",
      });
    }

    expect(state.activeRound?.state.phase).toBe("SETTLED");
    expect(state.session?.rounds).toHaveLength(2);
    expect(state.session?.rounds[1]?.gameType).toBe("blackjack");

    const backToChinchiro = localSessionReducer(state, {
      type: "SWITCH_GAME",
      gameType: "chinchiro",
    });
    expect(backToChinchiro.config.gameType).toBe("chinchiro");
    expect(backToChinchiro.activeRound).toBeNull();
    expect(backToChinchiro.betPhase).not.toBeNull();
  });
});
