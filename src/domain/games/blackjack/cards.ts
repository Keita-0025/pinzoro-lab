export type CardSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type CardRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface PlayingCard {
  readonly suit: CardSuit;
  readonly rank: CardRank;
}

const SUITS: readonly CardSuit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly CardRank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export function createStandardDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

export function shuffleDeck(
  deck: readonly PlayingCard[],
  random: () => number = Math.random,
): PlayingCard[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const current = copy[i];
    const target = copy[j];
    if (current && target) {
      copy[i] = target;
      copy[j] = current;
    }
  }
  return copy;
}
