import { describe, expect, it } from "vitest";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import type { LocalSessionConfig } from "@/features/session/localRoundStart";
import {
  INITIAL_LOCAL_SESSION_STATE,
  type LocalSessionStoreState,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

const CHINCHIRO_CONFIG: LocalSessionConfig = {
  gameType: "chinchiro",
  initialChips: 1000,
  baseBet: 100,
  maxRolls: 3,
  allowVita: false,
  vitaTriggerRate: 0,
};

function playChinchiroRound(
  initial: LocalSessionStoreState,
  bets: readonly (readonly [string, number])[],
  parentDice: DiceRoll,
): LocalSessionStoreState {
  const roundIndex = initial.session?.rounds.length ?? 0;
  const betState = bets.reduce(
    (state, [childId, amount]) =>
      localSessionReducer(state, { type: "CONFIRM_CHILD_BET", childId, roundIndex, amount }),
    initial,
  );
  return localSessionReducer(betState, { type: "APPLY_ROLL", dice: parentDice });
}

function finishBlackjackRound(initial: LocalSessionStoreState): LocalSessionStoreState {
  let state = initial;
  while (
    state.activeRound?.gameType === "blackjack" &&
    state.activeRound.state.phase !== "SETTLED"
  ) {
    state = localSessionReducer(state, { type: "APPLY_BLACKJACK_ACTION", action: "STAND" });
  }
  return state;
}

describe("localSessionReducer rejoin choice", () => {
  it("精算後の観戦者は全員が選ぶまで次局もゲーム切替も進めず、負残高からの基本BET未満の補充では未選択のまま残る", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー", "デイブ"],
      config: CHINCHIRO_CONFIG,
    });
    state = playChinchiroRound(
      state,
      [
        ["local-2", 500],
        ["local-3", 200],
        ["local-4", 100],
      ],
      [1, 1, 1],
    );
    expect(state.session?.participants.map((p) => p.currentChips)).toEqual([5000, -1500, 0, 500]);
    expect(state.rejoinChoice).toEqual({
      pendingIds: ["local-2", "local-3"],
      keepSpectatingIds: [],
    });

    expect(localSessionReducer(state, { type: "NEXT_ROUND" })).toBe(state);
    expect(localSessionReducer(state, { type: "SWITCH_GAME", gameType: "blackjack" })).toBe(state);

    state = localSessionReducer(state, {
      type: "ADD_CHIPS",
      participantId: "local-2",
      amount: 1000,
    });
    expect(state.rejoinChoice.pendingIds).toEqual(["local-2", "local-3"]);

    state = localSessionReducer(state, {
      type: "ADD_CHIPS",
      participantId: "local-2",
      amount: 1000,
    });
    expect(state.rejoinChoice.pendingIds).toEqual(["local-3"]);

    state = localSessionReducer(state, { type: "KEEP_SPECTATING", participantId: "local-3" });
    expect(state.rejoinChoice).toEqual({ pendingIds: [], keepSpectatingIds: ["local-3"] });

    state = localSessionReducer(state, { type: "NEXT_ROUND" });
    expect(state.betPhase?.parentId).toBe("local-2");
    expect(state.betPhase?.childIds).toEqual(["local-1", "local-4"]);
    expect(state.rejoinChoice).toEqual({ pendingIds: [], keepSpectatingIds: [] });
  });

  it("未選択の観戦者がいる精算後に終了して再開しても選択待ちが復元され、次局へ進めない", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー"],
      config: CHINCHIRO_CONFIG,
    });
    state = playChinchiroRound(
      state,
      [
        ["local-2", 200],
        ["local-3", 100],
      ],
      [1, 1, 1],
    );
    const choiceBeforeFinish = state.rejoinChoice;
    expect(choiceBeforeFinish.pendingIds).toEqual(["local-2"]);

    state = localSessionReducer(state, { type: "FINISH_SESSION" });
    expect(state.rejoinChoice.pendingIds).toEqual([]);

    const resumed = localSessionReducer(state, { type: "RESUME_SESSION" });
    expect(resumed.rejoinChoice).toEqual(choiceBeforeFinish);
    expect(localSessionReducer(resumed, { type: "NEXT_ROUND" })).toBe(resumed);
  });

  it("BJで観戦を続けるを選んだ基本BET未満の正残高メンバーは、チンチロへ切り替えた次局でも編成に入らない", () => {
    let state = localSessionReducer(INITIAL_LOCAL_SESSION_STATE, {
      type: "START_SESSION",
      playerNames: ["アリス", "ボブ", "チャーリー", "デイブ"],
      config: CHINCHIRO_CONFIG,
    });
    state = playChinchiroRound(
      state,
      [
        ["local-2", 375],
        ["local-3", 50],
        ["local-4", 50],
      ],
      [1, 2, 3],
    );
    expect(state.session?.participants[0]?.currentChips).toBe(50);

    state = localSessionReducer(state, { type: "SWITCH_GAME", gameType: "blackjack" });
    expect(state.roundBlock?.reason).toBe("fixed_bet_shortage");
    state = localSessionReducer(state, { type: "CONTINUE_WITH_SHORTAGE_SPECTATORS" });
    state = finishBlackjackRound(state);
    expect(state.rejoinChoice.pendingIds).toEqual(["local-1"]);

    state = localSessionReducer(state, { type: "KEEP_SPECTATING", participantId: "local-1" });
    state = localSessionReducer(state, { type: "SWITCH_GAME", gameType: "chinchiro" });
    expect(state.betPhase).not.toBeNull();
    expect([state.betPhase?.parentId, ...(state.betPhase?.childIds ?? [])]).not.toContain(
      "local-1",
    );
  });
});
