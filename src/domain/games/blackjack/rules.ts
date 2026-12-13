import type { PlayingCard } from "@/domain/games/blackjack/cards";

export interface BlackjackHandEvaluation {
  readonly total: number;
  readonly isSoft: boolean;
  readonly isBlackjack: boolean;
  readonly isBust: boolean;
}

export interface BlackjackMatchupResult {
  readonly winner: "DEALER" | "PLAYER" | "DRAW";
  readonly dealerChipDelta: number;
  readonly playerChipDelta: number;
}

export function evaluateBlackjackHand(cards: readonly PlayingCard[]): BlackjackHandEvaluation {
  let total = 0;
  let aceCount = 0;

  for (const card of cards) {
    if (card.rank === 1) {
      total += 11;
      aceCount += 1;
    } else if (card.rank >= 10) {
      total += 10;
    } else {
      total += card.rank;
    }
  }

  let softAces = aceCount;
  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }

  const isBlackjack = cards.length === 2 && total === 21;
  const isBust = total > 21;

  return {
    total,
    isSoft: softAces > 0,
    isBlackjack,
    isBust,
  };
}

export function resolveBlackjackMatchup(
  dealerHand: BlackjackHandEvaluation,
  playerHand: BlackjackHandEvaluation,
  baseBet: number,
): BlackjackMatchupResult {
  if (!Number.isInteger(baseBet) || baseBet <= 0) {
    throw new Error("基本ベットは正の整数である必要があります");
  }

  if (playerHand.isBust) {
    return {
      winner: "DEALER",
      dealerChipDelta: baseBet,
      playerChipDelta: -baseBet,
    };
  }

  if (playerHand.isBlackjack && !dealerHand.isBlackjack) {
    const blackjackPayout = Math.floor(baseBet * 1.5);
    return {
      winner: "PLAYER",
      dealerChipDelta: -blackjackPayout,
      playerChipDelta: blackjackPayout,
    };
  }

  if (dealerHand.isBlackjack && !playerHand.isBlackjack) {
    return {
      winner: "DEALER",
      dealerChipDelta: baseBet,
      playerChipDelta: -baseBet,
    };
  }

  if (dealerHand.isBust) {
    return {
      winner: "PLAYER",
      dealerChipDelta: -baseBet,
      playerChipDelta: baseBet,
    };
  }

  if (playerHand.total > dealerHand.total) {
    return {
      winner: "PLAYER",
      dealerChipDelta: -baseBet,
      playerChipDelta: baseBet,
    };
  }

  if (playerHand.total < dealerHand.total) {
    return {
      winner: "DEALER",
      dealerChipDelta: baseBet,
      playerChipDelta: -baseBet,
    };
  }

  return {
    winner: "DRAW",
    dealerChipDelta: 0,
    playerChipDelta: 0,
  };
}
