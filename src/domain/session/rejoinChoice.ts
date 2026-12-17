import {
  findRejoinChoiceCandidateIds,
  type ParticipationPolicyContext,
  type RoomMemberChipSnapshot,
} from "@/domain/session/participation";

type ChipHolder = Pick<RoomMemberChipSnapshot, "id" | "currentChips">;
type BetMode = "custom" | "fixed";

export interface RejoinChoiceState {
  readonly pendingIds: readonly string[];
  readonly keepSpectatingIds: readonly string[];
}

export const EMPTY_REJOIN_CHOICE: RejoinChoiceState = { pendingIds: [], keepSpectatingIds: [] };

export function requiredChipsToRejoin(betMode: BetMode, baseBet: number): number {
  return betMode === "fixed" ? baseBet : 1;
}

export function openRejoinChoice(input: {
  readonly participants: readonly ChipHolder[];
  readonly betMode: BetMode;
  readonly baseBet: number;
  readonly acknowledgedShortageSpectatorIds: readonly string[];
}): RejoinChoiceState {
  return { pendingIds: findRejoinChoiceCandidateIds(input), keepSpectatingIds: [] };
}

export function applyChipsToRejoinChoice(
  choice: RejoinChoiceState,
  input: {
    readonly participantId: string;
    readonly currentChips: number;
    readonly requiredChips: number;
  },
): RejoinChoiceState {
  if (input.currentChips < input.requiredChips) {
    return choice;
  }
  return {
    pendingIds: choice.pendingIds.filter((id) => id !== input.participantId),
    keepSpectatingIds: choice.keepSpectatingIds.filter((id) => id !== input.participantId),
  };
}

export function chooseKeepSpectating(
  choice: RejoinChoiceState,
  participantId: string,
): RejoinChoiceState {
  if (!choice.pendingIds.includes(participantId)) {
    return choice;
  }
  return {
    pendingIds: choice.pendingIds.filter((id) => id !== participantId),
    keepSpectatingIds: [...choice.keepSpectatingIds, participantId],
  };
}

export function hasPendingRejoinChoice(choice: RejoinChoiceState): boolean {
  return choice.pendingIds.length > 0;
}

export function toKeepSpectatingPolicy(
  choice: RejoinChoiceState,
): ParticipationPolicyContext | undefined {
  if (choice.keepSpectatingIds.length === 0) {
    return undefined;
  }
  const keepSpectatingIds = new Set(choice.keepSpectatingIds);
  return { isConsentGranted: (participantId) => !keepSpectatingIds.has(participantId) };
}
