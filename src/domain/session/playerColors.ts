import { PLAYER_COLOR_PALETTE, type PlayerColorToken } from "@/domain/session/playerColors.data";

export interface PlayerColorSeatLike {
  readonly seatOrder?: number;
}

export interface PlayerColorParticipantLike {
  readonly id: string;
  readonly seatOrder?: number;
}

export function resolvePlayerColorBySeatIndex(seatIndex: number): PlayerColorToken {
  if (!Number.isFinite(seatIndex)) {
    return PLAYER_COLOR_PALETTE[0];
  }
  const paletteSize = PLAYER_COLOR_PALETTE.length;
  const normalizedIndex = ((Math.trunc(seatIndex) % paletteSize) + paletteSize) % paletteSize;
  return PLAYER_COLOR_PALETTE[normalizedIndex] ?? PLAYER_COLOR_PALETTE[0];
}

export function resolveParticipantColor(
  participant: PlayerColorSeatLike,
  fallbackIndex = 0,
): PlayerColorToken {
  const seatIndex =
    typeof participant.seatOrder === "number" &&
    Number.isInteger(participant.seatOrder) &&
    participant.seatOrder >= 0
      ? participant.seatOrder
      : fallbackIndex;
  return resolvePlayerColorBySeatIndex(seatIndex);
}

export function resolveParticipantColorById(
  participants: readonly PlayerColorParticipantLike[],
  participantId: string | null | undefined,
): PlayerColorToken | null {
  if (participantId === null || participantId === undefined) {
    return null;
  }
  const index = participants.findIndex((participant) => participant.id === participantId);
  if (index < 0) {
    return null;
  }
  const participant = participants[index];
  if (!participant) {
    return null;
  }
  return resolveParticipantColor(participant, index);
}
