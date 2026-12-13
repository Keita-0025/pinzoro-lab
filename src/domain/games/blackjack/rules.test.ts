import { describe, expect, it } from "vitest";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import { evaluateBlackjackHand, resolveBlackjackMatchup } from "@/domain/games/blackjack/rules";

const card = (rank: PlayingCard["rank"], suit: PlayingCard["suit"] = "spades"): PlayingCard => ({
  suit,
  rank,
});

describe("evaluateBlackjackHand", () => {
  it("2枚で21はナチュラルブラックジャックと判定する", () => {
    const hand = evaluateBlackjackHand([card(1), card(13)]);
    expect(hand).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: true,
      isBust: false,
    });
  });

  it("3枚で21はナチュラルブラックジャックにならない", () => {
    const hand = evaluateBlackjackHand([card(7), card(7), card(7)]);
    expect(hand).toEqual({
      total: 21,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
  });

  it("複数のエースをバーストしない最大の合計に調整する", () => {
    const hand = evaluateBlackjackHand([card(1), card(1), card(9)]);
    expect(hand).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });

    const bustedAdjusted = evaluateBlackjackHand([card(1), card(1), card(10), card(5)]);
    expect(bustedAdjusted).toEqual({
      total: 17,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });
  });

  it("22以上はバーストと判定する", () => {
    const hand = evaluateBlackjackHand([card(10), card(8), card(5)]);
    expect(hand.total).toBe(23);
    expect(hand.isBust).toBe(true);
  });
});

describe("resolveBlackjackMatchup", () => {
  it("子のナチュラルBJは1.5倍配当で子の勝ち", () => {
    const dealer = evaluateBlackjackHand([card(10), card(10)]);
    const player = evaluateBlackjackHand([card(1), card(12)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "PLAYER",
      dealerChipDelta: -150,
      playerChipDelta: 150,
    });
  });

  it("両者ナチュラルBJは引き分け", () => {
    const dealer = evaluateBlackjackHand([card(1), card(13)]);
    const player = evaluateBlackjackHand([card(1), card(11)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "DRAW",
      dealerChipDelta: 0,
      playerChipDelta: 0,
    });
  });

  it("子がバーストした場合は親がバーストしていても親の勝ち", () => {
    const dealer = evaluateBlackjackHand([card(10), card(6), card(8)]);
    const player = evaluateBlackjackHand([card(10), card(9), card(5)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "DEALER",
      dealerChipDelta: 100,
      playerChipDelta: -100,
    });
  });

  it("親のみバーストした場合は子の勝ち", () => {
    const dealer = evaluateBlackjackHand([card(10), card(6), card(9)]);
    const player = evaluateBlackjackHand([card(10), card(7)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "PLAYER",
      dealerChipDelta: -100,
      playerChipDelta: 100,
    });
  });

  it("親のナチュラルBJは子の3枚21に勝つ", () => {
    const dealer = evaluateBlackjackHand([card(1), card(10)]);
    const player = evaluateBlackjackHand([card(7), card(7), card(7)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "DEALER",
      dealerChipDelta: 100,
      playerChipDelta: -100,
    });
  });

  it("同点の通常手は引き分け", () => {
    const dealer = evaluateBlackjackHand([card(10), card(8)]);
    const player = evaluateBlackjackHand([card(9), card(9)]);
    expect(resolveBlackjackMatchup(dealer, player, 100)).toEqual({
      winner: "DRAW",
      dealerChipDelta: 0,
      playerChipDelta: 0,
    });
  });
});
