import type { BlackjackRoundState } from "@/domain/games/blackjack/roundState";
import {
  type ChinchiroRoundState,
  getChinchiroTurnPlayerId,
} from "@/domain/games/chinchiro/roundState";

export type ActiveRound =
  | { readonly gameType: "chinchiro"; readonly state: ChinchiroRoundState }
  | { readonly gameType: "blackjack"; readonly state: BlackjackRoundState };

export function isActiveRoundSettled(round: ActiveRound): boolean {
  return round.state.phase === "SETTLED";
}

export function getActiveRoundParentId(round: ActiveRound): string {
  return round.state.parentId;
}

export function getActiveRoundTurnPlayerId(round: ActiveRound): string | null {
  if (round.state.phase === "SETTLED") {
    return null;
  }
  if (round.gameType === "chinchiro") {
    return getChinchiroTurnPlayerId(round.state);
  }
  return round.state.childIds[round.state.activeChildIndex] ?? null;
}

export function getActiveRoundChipDeltas(round: ActiveRound): Readonly<Record<string, number>> {
  return round.state.chipDeltas;
}
