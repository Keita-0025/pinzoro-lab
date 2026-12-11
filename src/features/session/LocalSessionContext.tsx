import { createContext, type ReactNode, useContext, useMemo, useReducer } from "react";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import {
  INITIAL_LOCAL_SESSION_STATE,
  type LocalSessionConfig,
  type LocalSessionStoreState,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

interface LocalSessionContextValue {
  readonly state: LocalSessionStoreState;
  startSession(playerNames: readonly string[], config: LocalSessionConfig): void;
  applyRoll(dice: DiceRoll): void;
  nextRound(): void;
  addChips(participantId: string, amount: number): void;
  finishSession(): void;
  resetSession(): void;
}

const LocalSessionContext = createContext<LocalSessionContextValue | null>(null);

export function LocalSessionProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(localSessionReducer, INITIAL_LOCAL_SESSION_STATE);

  const value = useMemo<LocalSessionContextValue>(
    () => ({
      state,
      startSession: (playerNames, config) =>
        dispatch({ type: "START_SESSION", playerNames, config }),
      applyRoll: (dice) => dispatch({ type: "APPLY_ROLL", dice }),
      nextRound: () => dispatch({ type: "NEXT_ROUND" }),
      addChips: (participantId, amount) => dispatch({ type: "ADD_CHIPS", participantId, amount }),
      finishSession: () => dispatch({ type: "FINISH_SESSION" }),
      resetSession: () => dispatch({ type: "RESET" }),
    }),
    [state],
  );

  return <LocalSessionContext.Provider value={value}>{children}</LocalSessionContext.Provider>;
}

export function useLocalSession(): LocalSessionContextValue {
  const context = useContext(LocalSessionContext);
  if (!context) {
    throw new Error("useLocalSession は LocalSessionProvider 配下で使用してください");
  }
  return context;
}
