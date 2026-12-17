import {
  type LocalSessionStoreState,
  localSessionReducer,
} from "@/features/session/localSessionReducer";

export function keepSpectatingAll(state: LocalSessionStoreState): LocalSessionStoreState {
  return state.rejoinChoice.pendingIds.reduce(
    (current, participantId) =>
      localSessionReducer(current, { type: "KEEP_SPECTATING", participantId }),
    state,
  );
}
