import { describe, expect, it } from "vitest";
import {
  INITIAL_LOCAL_SESSION_STATE,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

describe("localSessionReducer game switching", () => {
  it("チンチロの精算結果と親番を引き継いだままブラックジャックへ切り替えられる", () => {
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
