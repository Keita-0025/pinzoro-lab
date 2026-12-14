import { describe, expect, it } from "vitest";
import {
  INITIAL_LOCAL_SESSION_STATE,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

describe("localSessionReducer BET phase and game switching", () => {
  it("チンチロ開始時はBETフェーズに入り、子全員の個別BET確定後にラウンドが始まる", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー"],
      config: {
        gameType: "chinchiro",
        initialChips: 1000,
        baseBet: 100,
        maxRolls: 3,
        allowVita: false,
        vitaTriggerRate: 0,
      },
    });

    expect(state.betPhase).toEqual({
      parentId: "local-1",
      childIds: ["local-2", "local-3"],
      activeChildIndex: 0,
      bets: {},
    });
    expect(state.activeRound).toBeNull();

    const ignoredRoll = localSessionReducer(state, {
      type: "APPLY_ROLL",
      dice: [1, 1, 1],
    });
    expect(ignoredRoll).toBe(state);

    state = localSessionReducer(state, { type: "CONFIRM_CHILD_BET", amount: 500 });
    expect(state.betPhase?.activeChildIndex).toBe(1);
    expect(state.betPhase?.bets).toEqual({ "local-2": 500 });
    expect(state.activeRound).toBeNull();

    state = localSessionReducer(state, { type: "CONFIRM_CHILD_BET", amount: 200 });
    expect(state.betPhase).toBeNull();
    expect(state.activeRound?.gameType).toBe("chinchiro");
    if (state.activeRound?.gameType === "chinchiro") {
      expect(state.activeRound.state.childBets).toEqual({ "local-2": 500, "local-3": 200 });
    }

    state = localSessionReducer(state, { type: "APPLY_ROLL", dice: [1, 1, 1] });
    expect(state.session?.participants[0]?.currentChips).toBe(4500);
    expect(state.session?.participants[1]?.currentChips).toBe(-1500);
    expect(state.session?.participants[2]?.currentChips).toBe(0);
  });

  it("全員デフォルトBETで即開始し、精算結果と親番を引き継いだままブラックジャックへ切り替えられる", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ"],
      config: {
        gameType: "chinchiro",
        initialChips: 1000,
        baseBet: 100,
        maxRolls: 3,
        allowVita: false,
        vitaTriggerRate: 0,
      },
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
  });
});
