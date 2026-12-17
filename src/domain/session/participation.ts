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
      readonly continuationLineup: RoundLineup | null;
      readonly shortageParticipantIds: readonly string[];
      readonly requiredBet: number;
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    };

export type ParticipantTableStatus = "active" | "spectating" | "pending_return" | "bet_shortage";

export function isFixedBetShortageAmount(currentChips: number, baseBet: number): boolean {
  return currentChips > 0 && currentChips < baseBet;
}

export function pruneShortageSpectatorIds(input: {
  readonly participants: readonly Pick<RoomMemberChipSnapshot, "id" | "currentChips">[];
  readonly baseBet: number;
  readonly acknowledgedIds: readonly string[];
}): readonly string[] {
  const acknowledgedSet = new Set(input.acknowledgedIds);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const participant of input.participants) {
    if (
      seen.has(participant.id) ||
      !acknowledgedSet.has(participant.id) ||
      !isFixedBetShortageAmount(participant.currentChips, input.baseBet)
    ) {
      continue;
    }
    seen.add(participant.id);
    result.push(participant.id);
  }

  return result;
}

export function mergeShortageSpectatorIds(input: {
  readonly participants: readonly Pick<RoomMemberChipSnapshot, "id" | "currentChips">[];
  readonly baseBet: number;
  readonly existingIds: readonly string[];
  readonly newlyAcknowledgedIds: readonly string[];
}): readonly string[] {
  return pruneShortageSpectatorIds({
    participants: input.participants,
    baseBet: input.baseBet,
    acknowledgedIds: [...input.existingIds, ...input.newlyAcknowledgedIds],
  });
}

export function findRejoinChoiceCandidateIds(input: {
  readonly participants: readonly Pick<RoomMemberChipSnapshot, "id" | "currentChips">[];
  readonly betMode: "custom" | "fixed";
  readonly baseBet: number;
  readonly acknowledgedShortageSpectatorIds: readonly string[];
}): readonly string[] {
  const acknowledgedShortageIds = new Set(
    input.betMode === "fixed"
      ? pruneShortageSpectatorIds({
          participants: input.participants,
          baseBet: input.baseBet,
          acknowledgedIds: input.acknowledgedShortageSpectatorIds,
        })
      : [],
  );
  const seen = new Set<string>();
  const result: string[] = [];
  for (const participant of input.participants) {
    if (seen.has(participant.id)) continue;
    if (participant.currentChips <= 0 || acknowledgedShortageIds.has(participant.id)) {
      seen.add(participant.id);
      result.push(participant.id);
    }
  }
  return result;
}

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

function buildLineup(
  sorted: readonly RoomMemberChipSnapshot[],
  readyEligible: readonly RoomMemberChipSnapshot[],
  lastRound: RoundParentRecord | null,
): RoundLineup | null {
  const firstEligible = readyEligible[0];
  if (readyEligible.length < 2 || !firstEligible) {
    return null;
  }

  const { parent, cycleNo } = selectNextParent(sorted, readyEligible, firstEligible, lastRound);
  const childIds = readyEligible
    .filter((participant) => participant.id !== parent.id)
    .map((participant) => participant.id);

  return {
    parentId: parent.id,
    childIds,
    cycleNo,
  };
}

function planCustomBetRound(
  sorted: readonly RoomMemberChipSnapshot[],
  lastRound: RoundParentRecord | null,
  policy?: ParticipationPolicyContext,
): RoundPlanResult {
  const eligible: RoomMemberChipSnapshot[] = [];
  const spectating: RoomMemberChipSnapshot[] = [];

  for (const participant of sorted) {
    if (evaluateParticipantEligibility(participant, policy).eligible) {
      eligible.push(participant);
    } else {
      spectating.push(participant);
    }
  }

  const eligibleParticipantIds = eligible.map((participant) => participant.id);
  const spectatingParticipantIds = spectating.map((participant) => participant.id);
  const lineup = buildLineup(sorted, eligible, lastRound);

  if (!lineup) {
    return {
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds,
      spectatingParticipantIds,
    };
  }

  return {
    status: "ready",
    lineup,
    eligibleParticipantIds,
    spectatingParticipantIds,
  };
}

function classifyFixedBetParticipants(
  sorted: readonly RoomMemberChipSnapshot[],
  baseBet: number,
  acknowledgedSet: ReadonlySet<string>,
  policy?: ParticipationPolicyContext,
): {
  readonly readyEligible: readonly RoomMemberChipSnapshot[];
  readonly spectating: readonly RoomMemberChipSnapshot[];
  readonly unacknowledgedShortage: readonly RoomMemberChipSnapshot[];
} {
  const readyEligible: RoomMemberChipSnapshot[] = [];
  const spectating: RoomMemberChipSnapshot[] = [];
  const unacknowledgedShortage: RoomMemberChipSnapshot[] = [];

  for (const participant of sorted) {
    if (!evaluateParticipantEligibility(participant, policy).eligible) {
      spectating.push(participant);
      continue;
    }
    if (participant.currentChips < baseBet) {
      if (acknowledgedSet.has(participant.id)) {
        spectating.push(participant);
      } else {
        unacknowledgedShortage.push(participant);
      }
      continue;
    }
    readyEligible.push(participant);
  }

  return { readyEligible, spectating, unacknowledgedShortage };
}

export function planNextRound(input: {
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly betMode: "custom" | "fixed";
  readonly baseBet: number;
  readonly policy?: ParticipationPolicyContext;
  readonly acknowledgedShortageSpectatorIds?: readonly string[];
}): RoundPlanResult {
  const sorted = sortParticipantsBySeat(input.participants);

  if (input.betMode === "custom") {
    return planCustomBetRound(sorted, input.lastRound, input.policy);
  }

  const { readyEligible, spectating, unacknowledgedShortage } = classifyFixedBetParticipants(
    sorted,
    input.baseBet,
    new Set(input.acknowledgedShortageSpectatorIds),
    input.policy,
  );
  const eligibleParticipantIds = readyEligible.map((participant) => participant.id);
  const spectatingParticipantIds = spectating.map((participant) => participant.id);

  if (unacknowledgedShortage.length > 0) {
    return {
      status: "blocked",
      reason: "fixed_bet_shortage",
      continuationLineup: buildLineup(sorted, readyEligible, input.lastRound),
      shortageParticipantIds: unacknowledgedShortage.map((participant) => participant.id),
      requiredBet: input.baseBet,
      eligibleParticipantIds,
      spectatingParticipantIds,
    };
  }

  const lineup = buildLineup(sorted, readyEligible, input.lastRound);
  if (!lineup) {
    return {
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds,
      spectatingParticipantIds,
    };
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
  readonly acknowledgedShortageSpectatorIds?: readonly string[];
  readonly betMode?: "custom" | "fixed";
  readonly baseBet?: number;
}): ParticipantTableStatus {
  const eligible = isParticipantEligible(input.participant, input.policy);
  const isAcknowledgedSpectator =
    input.betMode === "fixed" &&
    input.baseBet !== undefined &&
    isFixedBetShortageAmount(input.participant.currentChips, input.baseBet) &&
    Boolean(input.acknowledgedShortageSpectatorIds?.includes(input.participant.id));

  if (input.activeLineup !== null) {
    const inLineup =
      input.activeLineup.parentId === input.participant.id ||
      input.activeLineup.childIds.includes(input.participant.id);
    if (inLineup) {
      return "active";
    }
    return !eligible || isAcknowledgedSpectator ? "spectating" : "pending_return";
  }

  if (!eligible || isAcknowledgedSpectator) {
    return "spectating";
  }
  if (input.fixedBetShortageIds?.includes(input.participant.id)) {
    return "bet_shortage";
  }
  return "active";
}
