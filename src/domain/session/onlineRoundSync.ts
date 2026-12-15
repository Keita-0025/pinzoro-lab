import type { PlayingCard } from "@/domain/games/blackjack/cards";
import {
  type ApplyVerifiedBlackjackActionResult,
  applyVerifiedBlackjackAction,
  type BlackjackAction,
  type BlackjackActionAttempt,
  createBlackjackRound,
  getBlackjackTurnPlayerId,
} from "@/domain/games/blackjack/roundState";
import {
  resolveTrackedRoundForSnapshot,
  type TrackedActiveRound,
} from "@/domain/games/chinchiro/onlineRollSync";
import { createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import {
  planNextRound,
  type RoomMemberChipSnapshot,
  type RoundParentRecord,
  type RoundPlanResult,
} from "@/domain/session/participation";
import type { GameType } from "@/domain/session/session";

export interface OnlineActiveRoundLineup {
  readonly roundNo: number;
  readonly cycleNo: number;
  readonly gameType: GameType;
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
}

export interface OnlineChinchiroStartEvent {
  readonly roundNo: number;
  readonly cycleNo: number;
  readonly parentId?: string;
  readonly childIds?: readonly string[];
  readonly baseBet?: number;
}

export interface OnlineBlackjackStartEvent {
  readonly roundNo: number;
  readonly cycleNo: number;
  readonly deck: readonly PlayingCard[];
  readonly parentId?: string;
  readonly childIds?: readonly string[];
  readonly baseBet?: number;
}

export interface BlackjackActionAttemptIdentity {
  readonly roundNo: number;
  readonly actorParticipantId: string;
  readonly actionIndex: number;
}

export type ApplyOnlineBlackjackActionEventResult =
  | { readonly accepted: true; readonly trackedRound: TrackedActiveRound }
  | {
      readonly accepted: false;
      readonly reason:
        | "NO_ACTIVE_BLACKJACK"
        | Extract<ApplyVerifiedBlackjackActionResult, { readonly accepted: false }>["reason"];
    };

export function isValidOnlineLineupForParticipants(
  lineup: Pick<OnlineActiveRoundLineup, "parentId" | "childIds">,
  participants: readonly Pick<RoomMemberChipSnapshot, "id">[],
): boolean {
  if (lineup.childIds.length === 0) return false;
  const participantIds = new Set(participants.map((participant) => participant.id));
  if (!participantIds.has(lineup.parentId)) return false;

  const seenChildren = new Set<string>();
  for (const childId of lineup.childIds) {
    if (childId === lineup.parentId) return false;
    if (!participantIds.has(childId)) return false;
    if (seenChildren.has(childId)) return false;
    seenChildren.add(childId);
  }
  return true;
}

function isPositiveInt(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

export function resolveOnlineChinchiroRoundFromSnapshot(input: {
  readonly sessionStatus: "waiting" | "playing" | "finished";
  readonly gameType: GameType;
  readonly roundCount: number;
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly persistedLineup: OnlineActiveRoundLineup | null | undefined;
}): TrackedActiveRound | null {
  if (input.sessionStatus !== "playing" || input.gameType !== "chinchiro") {
    return null;
  }

  const nextRoundNo = input.roundCount + 1;

  if (input.persistedLineup === null) {
    return null;
  }

  if (input.persistedLineup !== undefined) {
    if (
      input.persistedLineup.roundNo !== nextRoundNo ||
      input.persistedLineup.gameType !== "chinchiro" ||
      !isPositiveInt(input.persistedLineup.baseBet) ||
      !isValidOnlineLineupForParticipants(input.persistedLineup, input.participants)
    ) {
      return null;
    }

    return {
      roundNo: input.persistedLineup.roundNo,
      cycleNo: input.persistedLineup.cycleNo,
      round: {
        gameType: "chinchiro",
        state: createChinchiroRound({
          parentId: input.persistedLineup.parentId,
          childIds: input.persistedLineup.childIds,
          baseBet: input.persistedLineup.baseBet,
          maxRolls: input.maxRolls,
        }),
      },
    };
  }

  if (!isPositiveInt(input.baseBet)) {
    return null;
  }

  const plan = planNextRound({
    participants: input.participants,
    lastRound: input.lastRound,
    betMode: "fixed",
    baseBet: input.baseBet,
  });
  if (plan.status !== "ready") {
    return null;
  }

  return {
    roundNo: nextRoundNo,
    cycleNo: plan.lineup.cycleNo,
    round: {
      gameType: "chinchiro",
      state: createChinchiroRound({
        parentId: plan.lineup.parentId,
        childIds: plan.lineup.childIds,
        baseBet: input.baseBet,
        maxRolls: input.maxRolls,
      }),
    },
  };
}

function resolveEventLineup(input: {
  readonly gameType: GameType;
  readonly roundNo: number;
  readonly cycleNo: number;
  readonly eventParentId?: string;
  readonly eventChildIds?: readonly string[];
  readonly eventBaseBet?: number;
  readonly baseBet: number;
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly persistedLineup: OnlineActiveRoundLineup | null | undefined;
}): {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
  readonly cycleNo: number;
} | null {
  if (input.eventParentId && input.eventChildIds) {
    const baseBet = input.eventBaseBet ?? input.baseBet;
    if (
      !isPositiveInt(baseBet) ||
      !isValidOnlineLineupForParticipants(
        { parentId: input.eventParentId, childIds: input.eventChildIds },
        input.participants,
      )
    ) {
      return null;
    }
    return {
      parentId: input.eventParentId,
      childIds: input.eventChildIds,
      baseBet,
      cycleNo: input.cycleNo,
    };
  }

  if (
    input.persistedLineup &&
    input.persistedLineup.roundNo === input.roundNo &&
    input.persistedLineup.gameType === input.gameType
  ) {
    if (
      !isPositiveInt(input.persistedLineup.baseBet) ||
      !isValidOnlineLineupForParticipants(input.persistedLineup, input.participants)
    ) {
      return null;
    }
    return {
      parentId: input.persistedLineup.parentId,
      childIds: input.persistedLineup.childIds,
      baseBet: input.persistedLineup.baseBet,
      cycleNo: input.persistedLineup.cycleNo,
    };
  }

  const baseBet = input.eventBaseBet ?? input.baseBet;
  if (!isPositiveInt(baseBet)) {
    return null;
  }

  const plan = planNextRound({
    participants: input.participants,
    lastRound: input.lastRound,
    betMode: "fixed",
    baseBet,
  });
  if (plan.status !== "ready") {
    return null;
  }

  return {
    parentId: plan.lineup.parentId,
    childIds: plan.lineup.childIds,
    baseBet,
    cycleNo: plan.lineup.cycleNo,
  };
}

export function resolveOnlineChinchiroRoundFromEvent(input: {
  readonly sessionStatus: "waiting" | "playing" | "finished";
  readonly gameType: GameType;
  readonly roundCount: number;
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly persistedLineup: OnlineActiveRoundLineup | null | undefined;
  readonly event: OnlineChinchiroStartEvent;
}): TrackedActiveRound | null {
  if (
    input.sessionStatus !== "playing" ||
    input.gameType !== "chinchiro" ||
    input.roundCount + 1 !== input.event.roundNo
  ) {
    return null;
  }

  const lineup = resolveEventLineup({
    gameType: "chinchiro",
    roundNo: input.event.roundNo,
    cycleNo: input.event.cycleNo,
    eventParentId: input.event.parentId,
    eventChildIds: input.event.childIds,
    eventBaseBet: input.event.baseBet,
    baseBet: input.baseBet,
    participants: input.participants,
    lastRound: input.lastRound,
    persistedLineup: input.persistedLineup,
  });
  if (!lineup) return null;

  return {
    roundNo: input.event.roundNo,
    cycleNo: lineup.cycleNo,
    round: {
      gameType: "chinchiro",
      state: createChinchiroRound({
        parentId: lineup.parentId,
        childIds: lineup.childIds,
        baseBet: lineup.baseBet,
        maxRolls: input.maxRolls,
      }),
    },
  };
}

export function resolveOnlineBlackjackRoundFromEvent(input: {
  readonly sessionStatus: "waiting" | "playing" | "finished";
  readonly gameType: GameType;
  readonly roundCount: number;
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly baseBet: number;
  readonly lastRound: RoundParentRecord | null;
  readonly persistedLineup: OnlineActiveRoundLineup | null | undefined;
  readonly event: OnlineBlackjackStartEvent;
}): TrackedActiveRound | null {
  if (
    input.sessionStatus !== "playing" ||
    input.gameType !== "blackjack" ||
    input.roundCount + 1 !== input.event.roundNo
  ) {
    return null;
  }

  const lineup = resolveEventLineup({
    gameType: "blackjack",
    roundNo: input.event.roundNo,
    cycleNo: input.event.cycleNo,
    eventParentId: input.event.parentId,
    eventChildIds: input.event.childIds,
    eventBaseBet: input.event.baseBet,
    baseBet: input.baseBet,
    participants: input.participants,
    lastRound: input.lastRound,
    persistedLineup: input.persistedLineup,
  });
  if (!lineup) return null;

  const minimumCards = (lineup.childIds.length + 1) * 2;
  if (input.event.deck.length < minimumCards) {
    return null;
  }

  return {
    roundNo: input.event.roundNo,
    cycleNo: lineup.cycleNo,
    round: {
      gameType: "blackjack",
      state: createBlackjackRound({
        parentId: lineup.parentId,
        childIds: lineup.childIds,
        baseBet: lineup.baseBet,
        deck: input.event.deck,
      }),
    },
  };
}

export function resolveSubmittedBlackjackAttempt(input: {
  readonly selfParticipantId: string;
  readonly trackedRound: TrackedActiveRound | null;
}): BlackjackActionAttemptIdentity | null {
  const { selfParticipantId, trackedRound } = input;
  if (
    trackedRound?.round.gameType !== "blackjack" ||
    trackedRound.round.state.phase === "SETTLED"
  ) {
    return null;
  }

  const turnPlayerId = getBlackjackTurnPlayerId(trackedRound.round.state);
  if (turnPlayerId === null || turnPlayerId !== selfParticipantId) {
    return null;
  }

  return {
    roundNo: trackedRound.roundNo,
    actorParticipantId: selfParticipantId,
    actionIndex: trackedRound.round.state.actionCount,
  };
}

export function canActorSubmitBlackjackAction(input: {
  readonly actorParticipantId: string;
  readonly trackedRound: TrackedActiveRound | null;
}): boolean {
  return (
    resolveSubmittedBlackjackAttempt({
      selfParticipantId: input.actorParticipantId,
      trackedRound: input.trackedRound,
    }) !== null
  );
}

export function applyOnlineBlackjackActionEvent(
  trackedRound: TrackedActiveRound | null,
  action: BlackjackAction,
  attempt: BlackjackActionAttempt,
): ApplyOnlineBlackjackActionEventResult {
  if (trackedRound?.round.gameType !== "blackjack") {
    return { accepted: false, reason: "NO_ACTIVE_BLACKJACK" };
  }

  const verified = applyVerifiedBlackjackAction(
    trackedRound.round.state,
    action,
    attempt,
    trackedRound.roundNo,
  );
  if (!verified.accepted) {
    return verified;
  }

  return {
    accepted: true,
    trackedRound: {
      roundNo: trackedRound.roundNo,
      ...(trackedRound.cycleNo !== undefined ? { cycleNo: trackedRound.cycleNo } : {}),
      round: { gameType: "blackjack", state: verified.state },
    },
  };
}

export function resolveOnlinePlanCycleNo(plan: RoundPlanResult | null, fallback: number): number {
  if (plan?.status === "ready") return plan.lineup.cycleNo;
  if (plan?.reason === "fixed_bet_shortage") return plan.candidateLineup.cycleNo;
  return fallback;
}

interface OnlineRoundSnapshotSyncInput {
  readonly sessionStatus: "waiting" | "playing" | "finished";
  readonly gameType: GameType;
  readonly roundCount: number;
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly participants: readonly RoomMemberChipSnapshot[];
  readonly lastRound: RoundParentRecord | null;
  readonly persistedLineup: OnlineActiveRoundLineup | null | undefined;
}

export function reconcileTrackedRoundWithSnapshot(
  prev: TrackedActiveRound | null,
  input: OnlineRoundSnapshotSyncInput,
): TrackedActiveRound | null {
  const persisted = input.persistedLineup;
  const matchingPersisted =
    persisted && persisted.roundNo === input.roundCount + 1 && persisted.gameType === input.gameType
      ? persisted
      : null;

  const builtChinchiro = resolveOnlineChinchiroRoundFromSnapshot(input);

  return resolveTrackedRoundForSnapshot(
    prev,
    {
      sessionStatus: input.sessionStatus,
      gameType: input.gameType,
      roundCount: input.roundCount,
      expectedLineup: matchingPersisted
        ? { parentId: matchingPersisted.parentId, childIds: matchingPersisted.childIds }
        : null,
      isExplicitlyPaused: input.persistedLineup === null,
      nextCycleNo: builtChinchiro?.cycleNo,
    },
    () => builtChinchiro?.round ?? null,
  );
}

export type PendingOnlineRoundStart =
  | ({ readonly type: "NEXT_ROUND_STARTED" } & OnlineChinchiroStartEvent)
  | ({ readonly type: "BLACKJACK_ROUND_STARTED" } & OnlineBlackjackStartEvent);

export type ApplyOnlineRoundStartEventResult =
  | { readonly action: "ignore" }
  | { readonly action: "apply"; readonly trackedRound: TrackedActiveRound }
  | {
      readonly action: "defer";
      readonly pending: PendingOnlineRoundStart;
      readonly clearTracked: boolean;
    };

function matchesCurrentTrackedRoundForEvent(
  currentTracked: TrackedActiveRound | null,
  event: PendingOnlineRoundStart,
): boolean {
  if (!currentTracked) {
    return false;
  }
  const expectedGame: GameType =
    event.type === "BLACKJACK_ROUND_STARTED" ? "blackjack" : "chinchiro";
  if (currentTracked.roundNo !== event.roundNo || currentTracked.round.gameType !== expectedGame) {
    return false;
  }
  if (!event.parentId || !event.childIds) {
    return true;
  }
  const { parentId, childIds } = currentTracked.round.state;
  return (
    parentId === event.parentId &&
    childIds.length === event.childIds.length &&
    childIds.every((childId, index) => childId === event.childIds?.[index])
  );
}

function hasEnoughBlackjackDeckCards(
  event: PendingOnlineRoundStart,
  childCount: number | null,
): boolean {
  if (event.type !== "BLACKJACK_ROUND_STARTED") {
    return true;
  }
  const requiredCards = childCount !== null ? (childCount + 1) * 2 : 4;
  return event.deck.length >= Math.max(4, requiredCards);
}

function hasDistinctLineupMembers(parentId: string, childIds: readonly string[]): boolean {
  if (childIds.length === 0) {
    return false;
  }
  const seen = new Set<string>();
  for (const childId of childIds) {
    if (childId === parentId || seen.has(childId)) {
      return false;
    }
    seen.add(childId);
  }
  return true;
}

function canEventRecoverAfterSnapshotRefresh(
  event: PendingOnlineRoundStart,
  snapshot: OnlineRoundSnapshotSyncInput,
): boolean {
  if (event.baseBet !== undefined && !isPositiveInt(event.baseBet)) {
    return false;
  }
  if (!event.parentId || !event.childIds) {
    const persistedChildCount =
      snapshot.persistedLineup &&
      snapshot.persistedLineup.roundNo === event.roundNo &&
      snapshot.persistedLineup.gameType === "blackjack"
        ? snapshot.persistedLineup.childIds.length
        : null;
    return hasEnoughBlackjackDeckCards(event, persistedChildCount);
  }
  if (
    !hasDistinctLineupMembers(event.parentId, event.childIds) ||
    !hasEnoughBlackjackDeckCards(event, event.childIds.length)
  ) {
    return false;
  }
  const knownIds = new Set(snapshot.participants.map((participant) => participant.id));
  return !knownIds.has(event.parentId) || event.childIds.some((childId) => !knownIds.has(childId));
}

function deferIfNotSuperseded(
  event: PendingOnlineRoundStart,
  currentPending: PendingOnlineRoundStart | null | undefined,
  clearTracked: boolean,
): ApplyOnlineRoundStartEventResult {
  if (currentPending && currentPending.roundNo >= event.roundNo) {
    return { action: "ignore" };
  }
  return {
    action: "defer",
    pending: event,
    clearTracked,
  };
}

function resolvePendingOnlineRoundStart(
  input: OnlineRoundSnapshotSyncInput & { readonly pending: PendingOnlineRoundStart },
): { readonly resolved: TrackedActiveRound | null; readonly consumed: boolean } {
  const { pending } = input;
  if (input.sessionStatus !== "playing") return { resolved: null, consumed: false };
  if (input.roundCount >= pending.roundNo) return { resolved: null, consumed: true };

  const expectedGame: GameType =
    pending.type === "BLACKJACK_ROUND_STARTED" ? "blackjack" : "chinchiro";
  if (input.gameType !== expectedGame || input.roundCount + 1 !== pending.roundNo) {
    return { resolved: null, consumed: false };
  }

  const resolved =
    pending.type === "BLACKJACK_ROUND_STARTED"
      ? resolveOnlineBlackjackRoundFromEvent({ ...input, event: pending })
      : resolveOnlineChinchiroRoundFromEvent({ ...input, event: pending });
  return { resolved, consumed: true };
}

export function applyOnlineRoundStartEvent(input: {
  readonly currentTracked: TrackedActiveRound | null;
  readonly snapshot: OnlineRoundSnapshotSyncInput | null;
  readonly event: PendingOnlineRoundStart;
  readonly currentPending?: PendingOnlineRoundStart | null;
}): ApplyOnlineRoundStartEventResult {
  const { currentTracked, snapshot, event, currentPending } = input;
  if (snapshot === null) {
    return deferIfNotSuperseded(event, currentPending, false);
  }
  if (snapshot.roundCount >= event.roundNo) {
    return { action: "ignore" };
  }
  if (currentTracked && currentTracked.roundNo > event.roundNo) {
    return { action: "ignore" };
  }
  if (currentPending && currentPending.roundNo > event.roundNo) {
    return { action: "ignore" };
  }
  if (matchesCurrentTrackedRoundForEvent(currentTracked, event)) {
    return { action: "ignore" };
  }

  const { resolved, consumed } = resolvePendingOnlineRoundStart({ ...snapshot, pending: event });
  if (resolved) {
    return { action: "apply", trackedRound: resolved };
  }
  if (consumed) {
    if (canEventRecoverAfterSnapshotRefresh(event, snapshot)) {
      return deferIfNotSuperseded(event, currentPending, false);
    }
    return { action: "ignore" };
  }
  return deferIfNotSuperseded(
    event,
    currentPending,
    Boolean(currentTracked && currentTracked.round.state.phase === "SETTLED"),
  );
}

export function reconcilePendingStartOnSnapshot(
  reconciled: TrackedActiveRound | null,
  syncFields: OnlineRoundSnapshotSyncInput,
  pending: PendingOnlineRoundStart | null,
): {
  readonly trackedRound: TrackedActiveRound | null;
  readonly nextPending: PendingOnlineRoundStart | null;
} {
  if (!pending) {
    return { trackedRound: reconciled, nextPending: null };
  }
  if (syncFields.sessionStatus === "finished") {
    return { trackedRound: reconciled, nextPending: null };
  }
  if (matchesCurrentTrackedRoundForEvent(reconciled, pending)) {
    return { trackedRound: reconciled, nextPending: null };
  }
  const { resolved, consumed } = resolvePendingOnlineRoundStart({ ...syncFields, pending });
  if (resolved) {
    return { trackedRound: resolved, nextPending: null };
  }
  if (
    consumed &&
    syncFields.sessionStatus === "playing" &&
    syncFields.roundCount < pending.roundNo &&
    canEventRecoverAfterSnapshotRefresh(pending, syncFields)
  ) {
    return { trackedRound: reconciled, nextPending: pending };
  }
  return {
    trackedRound: reconciled,
    nextPending: consumed ? null : pending,
  };
}

export function createTrackedRoundFromOnlineLineup(input: {
  readonly lineup: OnlineActiveRoundLineup;
  readonly maxRolls: number;
  readonly deck?: readonly PlayingCard[];
}): TrackedActiveRound {
  const { lineup } = input;
  if (lineup.gameType === "blackjack") {
    return {
      roundNo: lineup.roundNo,
      cycleNo: lineup.cycleNo,
      round: {
        gameType: "blackjack",
        state: createBlackjackRound({
          parentId: lineup.parentId,
          childIds: lineup.childIds,
          baseBet: lineup.baseBet,
          deck: input.deck,
        }),
      },
    };
  }
  return {
    roundNo: lineup.roundNo,
    cycleNo: lineup.cycleNo,
    round: {
      gameType: "chinchiro",
      state: createChinchiroRound({
        parentId: lineup.parentId,
        childIds: lineup.childIds,
        baseBet: lineup.baseBet,
        maxRolls: input.maxRolls,
      }),
    },
  };
}
