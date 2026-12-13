import { describe, expect, it } from "vitest";
import { createStandardDeck, shuffleDeck } from "@/domain/games/blackjack/cards";

describe("blackjack cards", () => {
  it("標準52枚の重複しないデッキを生成する", () => {
    const deck = createStandardDeck();
    expect(deck).toHaveLength(52);
    const uniqueKeys = new Set(deck.map((c) => `${c.suit}-${c.rank}`));
    expect(uniqueKeys.size).toBe(52);
  });

  it("シャッフルは元デッキを破壊せず全52枚を保持する", () => {
    const original = createStandardDeck();
    const shuffled = shuffleDeck(original, () => 0.25);

    expect(shuffled).toHaveLength(52);
    expect(original[0]).toEqual({ suit: "spades", rank: 1 });
    expect(shuffled).not.toEqual(original);
    const uniqueKeys = new Set(shuffled.map((c) => `${c.suit}-${c.rank}`));
    expect(uniqueKeys.size).toBe(52);
  });
});
