export interface OnlineTurnBannerGateState {
  readonly turnKey: string | null;
  readonly acknowledgedParticipantIds: readonly string[];
}

export interface OnlineTurnBannerGateStatus {
  readonly turnKey: string | null;
  readonly requiredCount: number;
  readonly acknowledgedCount: number;
  readonly selfAcknowledged: boolean;
  readonly isReady: boolean;
}

export function createInitialOnlineTurnBannerGateState(): OnlineTurnBannerGateState {
  return {
    turnKey: null,
    acknowledgedParticipantIds: [],
  };
}

export function syncOnlineTurnBannerGate(
  state: OnlineTurnBannerGateState,
  turnKey: string | null,
): OnlineTurnBannerGateState {
  if (state.turnKey === turnKey) {
    return state;
  }
  return {
    turnKey,
    acknowledgedParticipantIds: [],
  };
}

export function recordOnlineTurnBannerAck(
  state: OnlineTurnBannerGateState,
  input: {
    readonly turnKey: string;
    readonly participantId: string;
    readonly requiredParticipantIds: readonly string[];
  },
): OnlineTurnBannerGateState {
  if (state.turnKey !== input.turnKey) {
    return state;
  }
  if (!input.requiredParticipantIds.includes(input.participantId)) {
    return state;
  }
  if (state.acknowledgedParticipantIds.includes(input.participantId)) {
    return state;
  }
  return {
    turnKey: state.turnKey,
    acknowledgedParticipantIds: [...state.acknowledgedParticipantIds, input.participantId],
  };
}

export function resolveOnlineTurnBannerGateStatus(
  state: OnlineTurnBannerGateState,
  input: {
    readonly turnKey: string | null;
    readonly requiredParticipantIds: readonly string[];
    readonly selfParticipantId: string | null | undefined;
    readonly rollsUsed: number;
  },
): OnlineTurnBannerGateStatus {
  const uniqueRequired = Array.from(new Set(input.requiredParticipantIds));
  if (input.turnKey === null || uniqueRequired.length === 0 || input.rollsUsed > 0) {
    return {
      turnKey: input.turnKey,
      requiredCount: uniqueRequired.length,
      acknowledgedCount: uniqueRequired.length,
      selfAcknowledged: true,
      isReady: true,
    };
  }
  if (state.turnKey !== input.turnKey) {
    return {
      turnKey: input.turnKey,
      requiredCount: uniqueRequired.length,
      acknowledgedCount: 0,
      selfAcknowledged: false,
      isReady: false,
    };
  }
  const stateAckedSet = new Set(state.acknowledgedParticipantIds);
  const ackedSet = new Set(uniqueRequired.filter((id) => stateAckedSet.has(id)));
  const acknowledgedCount = ackedSet.size;
  const selfAcknowledged = Boolean(
    input.selfParticipantId && ackedSet.has(input.selfParticipantId),
  );
  return {
    turnKey: input.turnKey,
    requiredCount: uniqueRequired.length,
    acknowledgedCount,
    selfAcknowledged,
    isReady: acknowledgedCount >= uniqueRequired.length,
  };
}

export function formatOnlineTurnBannerWaitingText(
  status: Pick<OnlineTurnBannerGateStatus, "acknowledgedCount" | "requiredCount">,
): string {
  return `他のメンバーの確認待ち（${status.acknowledgedCount}/${status.requiredCount}）`;
}
