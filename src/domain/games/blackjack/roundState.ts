import { createStandardDeck, type PlayingCard, shuffleDeck } from "@/domain/games/blackjack/cards";
import { evaluateBlackjackHand, resolveBlackjackMatchup } from "@/domain/games/blackjack/rules";

type BlackjackRoundPhase = "CHILD_TURNS" | "SETTLED";
export type BlackjackChildStatus = "PLAYING" | "STOOD" | "BUST" | "BLACKJACK";
export type BlackjackAction = "HIT" | "STAND";

export interface BlackjackRoundState {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
  readonly phase: BlackjackRoundPhase;
  readonly activeChildIndex: number;
  readonly deck: readonly PlayingCard[];
  readonly dealerCards: readonly PlayingCard[];
  readonly childCards: Readonly<Record<string, readonly PlayingCard[]>>;
  readonly childStatuses: Readonly<Record<string, BlackjackChildStatus>>;
  readonly chipDeltas: Readonly<Record<string, number>>;
}

export interface CreateBlackjackRoundInput {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly baseBet: number;
  readonly deck?: readonly PlayingCard[];
}

function drawCard(deck: readonly PlayingCard[]): {
  readonly card: PlayingCard;
  readonly nextDeck: readonly PlayingCard[];
} {
  const card = deck[0];
  if (!card) {
    throw new Error("山札が不足しています");
  }
  return { card, nextDeck: deck.slice(1) };
}

function findNextPlayingChildIndex(
  childIds: readonly string[],
  childStatuses: Readonly<Record<string, BlackjackChildStatus>>,
  startIndex: number,
): number {
  for (let i = startIndex; i < childIds.length; i += 1) {
    const childId = childIds[i];
    if (childId && childStatuses[childId] === "PLAYING") {
      return i;
    }
  }
  return -1;
}

function settleDealerAndChildren(state: BlackjackRoundState): BlackjackRoundState {
  const hasLiveChild = state.childIds.some((childId) => {
    const status = state.childStatuses[childId];
    return status === "STOOD" || status === "BLACKJACK";
  });

  let dealerCards = [...state.dealerCards];
  let nextDeck = state.deck;

  if (hasLiveChild) {
    while (evaluateBlackjackHand(dealerCards).total < 17) {
      const drawn = drawCard(nextDeck);
      dealerCards = [...dealerCards, drawn.card];
      nextDeck = drawn.nextDeck;
    }
  }

  const dealerHand = evaluateBlackjackHand(dealerCards);
  const chipDeltas: Record<string, number> = { [state.parentId]: 0 };

  for (const childId of state.childIds) {
    const cards = state.childCards[childId] ?? [];
    const childHand = evaluateBlackjackHand(cards);
    const result = resolveBlackjackMatchup(dealerHand, childHand, state.baseBet);
    chipDeltas[childId] = result.playerChipDelta;
    chipDeltas[state.parentId] = (chipDeltas[state.parentId] ?? 0) + result.dealerChipDelta;
  }

  return {
    ...state,
    phase: "SETTLED",
    activeChildIndex: state.childIds.length,
    deck: nextDeck,
    dealerCards,
    chipDeltas,
  };
}

export function createBlackjackRound(input: CreateBlackjackRoundInput): BlackjackRoundState {
  if (input.childIds.length === 0) {
    throw new Error("子プレイヤーは1名以上必要です");
  }
  if (!Number.isInteger(input.baseBet) || input.baseBet <= 0) {
    throw new Error("基本ベットは正の整数である必要があります");
  }

  let deck: readonly PlayingCard[] = input.deck
    ? [...input.deck]
    : shuffleDeck(createStandardDeck());

  const childCards: Record<string, PlayingCard[]> = {};
  for (const childId of input.childIds) {
    childCards[childId] = [];
  }
  const dealerCards: PlayingCard[] = [];

  for (let deal = 0; deal < 2; deal += 1) {
    for (const childId of input.childIds) {
      const drawn = drawCard(deck);
      childCards[childId]?.push(drawn.card);
      deck = drawn.nextDeck;
    }
    const dealerDrawn = drawCard(deck);
    dealerCards.push(dealerDrawn.card);
    deck = dealerDrawn.nextDeck;
  }

  const childStatuses: Record<string, BlackjackChildStatus> = {};
  for (const childId of input.childIds) {
    const hand = evaluateBlackjackHand(childCards[childId] ?? []);
    childStatuses[childId] = hand.isBlackjack ? "BLACKJACK" : "PLAYING";
  }

  const firstActiveIndex = findNextPlayingChildIndex(input.childIds, childStatuses, 0);
  const initialState: BlackjackRoundState = {
    parentId: input.parentId,
    childIds: [...input.childIds],
    baseBet: input.baseBet,
    phase: "CHILD_TURNS",
    activeChildIndex: firstActiveIndex === -1 ? input.childIds.length : firstActiveIndex,
    deck,
    dealerCards,
    childCards,
    childStatuses,
    chipDeltas: {},
  };

  if (firstActiveIndex === -1) {
    return settleDealerAndChildren(initialState);
  }

  return initialState;
}

export function applyBlackjackAction(
  state: BlackjackRoundState,
  action: BlackjackAction,
): BlackjackRoundState {
  if (state.phase === "SETTLED") {
    throw new Error("精算済みのラウンドには操作できません");
  }

  const activeChildId = state.childIds[state.activeChildIndex];
  if (!activeChildId) {
    throw new Error("不正なラウンド状態です");
  }

  let nextDeck = state.deck;
  const nextChildCards: Record<string, readonly PlayingCard[]> = { ...state.childCards };
  const nextChildStatuses: Record<string, BlackjackChildStatus> = { ...state.childStatuses };

  if (action === "HIT") {
    const drawn = drawCard(nextDeck);
    nextDeck = drawn.nextDeck;
    const updatedCards = [...(nextChildCards[activeChildId] ?? []), drawn.card];
    nextChildCards[activeChildId] = updatedCards;

    const evaluated = evaluateBlackjackHand(updatedCards);
    if (evaluated.isBust) {
      nextChildStatuses[activeChildId] = "BUST";
    } else if (evaluated.total === 21) {
      nextChildStatuses[activeChildId] = "STOOD";
    } else {
      return {
        ...state,
        deck: nextDeck,
        childCards: nextChildCards,
        childStatuses: nextChildStatuses,
      };
    }
  } else {
    nextChildStatuses[activeChildId] = "STOOD";
  }

  const nextActiveIndex = findNextPlayingChildIndex(
    state.childIds,
    nextChildStatuses,
    state.activeChildIndex + 1,
  );

  const progressed: BlackjackRoundState = {
    ...state,
    deck: nextDeck,
    childCards: nextChildCards,
    childStatuses: nextChildStatuses,
    activeChildIndex: nextActiveIndex === -1 ? state.childIds.length : nextActiveIndex,
  };

  if (nextActiveIndex === -1) {
    return settleDealerAndChildren(progressed);
  }

  return progressed;
}
