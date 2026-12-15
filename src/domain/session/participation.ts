export interface RoomMemberChipSnapshot {
  readonly id: string;
  readonly seatOrder: number;
  readonly currentChips: number;
}

export interface RoundParentRecord {
  readonly parentParticipantId: string;
  readonly cycleNo: number;
}

export interface ParticipationPolicyContext {
  readonly isConsentGranted?: (participantId: string) => boolean;
}

export type ParticipationEligibility =
  | { readonly eligible: true }
  | { readonly eligible: false; readonly reason: "non_positive_chips" | "consent_required" };

export interface RoundLineup {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly cycleNo: number;
}

export type RoundPlanResult =
  | {
      readonly status: "ready";
      readonly lineup: RoundLineup;
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    }
  | {
      readonly status: "blocked";
      readonly reason: "insufficient_players";
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    }
  | {
      readonly status: "blocked";
      readonly reason: "fixed_bet_shortage";
      readonly candidateLineup: RoundLineup;
      readonly shortageParticipantIds: readonly string[];
      readonly requiredBet: number;
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    };

export type ParticipantTableStatus = "active" | "spectating" | "pending_return" | "bet_shortage";

export function evaluateParticipantEligibility(
  participant: Pick<RoomMemberChipSnapshot, "id" | "currentChips">,
  policy?: ParticipationPolicyContext,
): ParticipationEligibility {
  if (participant.currentChips <= 0) {
    return { eligible: false, reason: "non_positive_chips" };
  }
  if (policy?.isConsentGranted && !policy.isConsentGranted(participant.id)) {
    return { eligible: false, reason: "consent_required" };
  }
  return { eligible: true };
}

export function isParticipantEligible(
  participant: Pick<RoomMemberChipSnapshot, "id" | "currentChips">,
  policy?: ParticipationPolicyContext,
): boolean {
  return evaluateParticipantEligibility(participant, policy).eligible;
}

export function sortParticipantsBySeat<T extends { readonly seatOrder: number }>(
  participants: readonly T[],
): readonly T[] {
  return [...participants].sort((a, b) => a.seatOrder - b.seatOrder);
}

function selectNextParent(
  sorted: readonly RoomMemberChipSnapshot[],
  eligible: readonly RoomMemberChipSnapshot[],
  firstEligible: RoomMemberChipSnapshot,
  lastRound: RoundParentRecord | null,
): { readonly parent: RoomMemberChipSnapshot; readonly cycleNo: number } {
  if (lastRound === null) {
    return { parent: firstEligible, cycleNo: 1 };
  }

  const prevParent = sorted.find((participant) => participant.id === lastRound.parentParticipantId);
  if (!prevParent) {
    return { parent: firstEligible, cycleNo: lastRound.cycleNo };
  }

  const nextEligible = eligible.find((participant) => participant.seatOrder > prevParent.seatOrder);
  if (nextEligible) {
    return { parent: nextEligible, cycleNo: lastRound.cycleNo };
  }

  return { parent: firstEligible, cycleNo: lastRound.cycleNo + 1 };
}

export function planNextRound(input: {
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly betMode: "custom" | "fixed";
  readonly baseBet: number;
  readonly policy?: ParticipationPolicyContext;
}): RoundPlanResult {
  const sorted = sortParticipantsBySeat(input.participants);
  const eligible: RoomMemberChipSnapshot[] = [];
  const spectating: RoomMemberChipSnapshot[] = [];

  for (const participant of sorted) {
    if (evaluateParticipantEligibility(participant, input.policy).eligible) {
      eligible.push(participant);
    } else {
      spectating.push(participant);
    }
  }

  const eligibleParticipantIds = eligible.map((participant) => participant.id);
  const spectatingParticipantIds = spectating.map((participant) => participant.id);
  const firstEligible = eligible[0];

  if (eligible.length < 2 || !firstEligible) {
    return {
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds,
      spectatingParticipantIds,
    };
  }

  const { parent, cycleNo } = selectNextParent(sorted, eligible, firstEligible, input.lastRound);
  const children = eligible.filter((participant) => participant.id !== parent.id);
  const childIds = children.map((participant) => participant.id);
  const lineup: RoundLineup = {
    parentId: parent.id,
    childIds,
    cycleNo,
  };

  if (input.betMode === "fixed") {
    const shortageParticipantIds = children
      .filter((participant) => participant.currentChips < input.baseBet)
      .map((participant) => participant.id);

    if (shortageParticipantIds.length > 0) {
      return {
        status: "blocked",
        reason: "fixed_bet_shortage",
        candidateLineup: lineup,
        shortageParticipantIds,
        requiredBet: input.baseBet,
        eligibleParticipantIds,
        spectatingParticipantIds,
      };
    }
  }

  return {
    status: "ready",
    lineup,
    eligibleParticipantIds,
    spectatingParticipantIds,
  };
}

export function findDefaultBetShortageChildIds(input: {
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly childIds: readonly string[];
  readonly confirmedBets: Readonly<Record<string, number>>;
  readonly baseBet: number;
}): readonly string[] {
  const participantById = new Map(
    input.participants.map((participant) => [participant.id, participant]),
  );

  return input.childIds.filter((childId) => {
    if (Object.hasOwn(input.confirmedBets, childId) && input.confirmedBets[childId] !== undefined) {
      return false;
    }
    const participant = participantById.get(childId);
    return participant !== undefined && participant.currentChips < input.baseBet;
  });
}

export function canPlaceBetAmount(currentChips: number, amount: number): boolean {
  return Number.isInteger(amount) && amount > 0 && currentChips > 0 && amount <= currentChips;
}

export function resolveParticipantTableStatus(input: {
  readonly participant: RoomMemberChipSnapshot;
  readonly activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null;
  readonly fixedBetShortageIds?: readonly string[];
  readonly policy?: ParticipationPolicyContext;
}): ParticipantTableStatus {
  const eligible = isParticipantEligible(input.participant, input.policy);

  if (input.activeLineup !== null) {
    const inLineup =
      input.activeLineup.parentId === input.participant.id ||
      input.activeLineup.childIds.includes(input.participant.id);
    if (inLineup) {
      return "active";
    }
    return eligible ? "pending_return" : "spectating";
  }

  if (!eligible) {
    return "spectating";
  }
  if (input.fixedBetShortageIds?.includes(input.participant.id)) {
    return "bet_shortage";
  }
  return "active";
}
