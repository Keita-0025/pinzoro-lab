import { Pressable, StyleSheet, Text, View } from "react-native";
import type { CardRank, CardSuit, PlayingCard } from "@/domain/games/blackjack/cards";
import type {
  BlackjackAction,
  BlackjackChildStatus,
  BlackjackRoundState,
} from "@/domain/games/blackjack/roundState";
import { evaluateBlackjackHand } from "@/domain/games/blackjack/rules";

interface ParticipantLabel {
  readonly id: string;
  readonly displayName: string;
}

interface BlackjackTableViewProps {
  readonly round: BlackjackRoundState;
  readonly participants: readonly ParticipantLabel[];
  readonly disabled: boolean;
  readonly onAction: (action: BlackjackAction) => void;
}

const SUIT_SYMBOLS: Record<CardSuit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

function formatRank(rank: CardRank): string {
  if (rank === 1) return "A";
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  return String(rank);
}

function isRedSuit(suit: CardSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function formatStatusLabel(status: BlackjackChildStatus | undefined): string {
  switch (status) {
    case "BLACKJACK":
      return "BLACKJACK!";
    case "BUST":
      return "BUST";
    case "STOOD":
      return "STAND";
    default:
      return "PLAYING";
  }
}

function CardChip({
  card,
  hidden = false,
}: {
  readonly card: PlayingCard;
  readonly hidden?: boolean;
}) {
  if (hidden) {
    return (
      <View style={[styles.card, styles.cardHidden]}>
        <Text style={styles.cardBackMark}>?</Text>
      </View>
    );
  }
  const red = isRedSuit(card.suit);
  return (
    <View style={styles.card}>
      <Text style={[styles.cardRank, red && styles.cardRed]}>{formatRank(card.rank)}</Text>
      <Text style={[styles.cardSuit, red && styles.cardRed]}>{SUIT_SYMBOLS[card.suit]}</Text>
    </View>
  );
}

export function BlackjackTableView({
  round,
  participants,
  disabled,
  onAction,
}: BlackjackTableViewProps) {
  const nameMap = new Map(participants.map((p) => [p.id, p.displayName]));
  const isSettled = round.phase === "SETTLED";
  const activeChildId = isSettled ? null : (round.childIds[round.activeChildIndex] ?? null);

  const visibleDealerCards = isSettled ? round.dealerCards : round.dealerCards.slice(0, 1);
  const dealerEval = evaluateBlackjackHand(visibleDealerCards);
  let dealerScoreText = `${dealerEval.total} + ?`;
  if (isSettled) {
    if (dealerEval.isBlackjack) {
      dealerScoreText = "BJ (21)";
    } else if (dealerEval.isBust) {
      dealerScoreText = `BUST (${dealerEval.total})`;
    } else {
      dealerScoreText = `${dealerEval.total}`;
    }
  }

  return (
    <View style={styles.table}>
      <View style={styles.dealerArea}>
        <View style={styles.areaHeader}>
          <Text style={styles.areaLabel}>
            親（ディーラー）：{nameMap.get(round.parentId) ?? "-"}
          </Text>
          <Text style={[styles.scoreBadge, isSettled && dealerEval.isBust && styles.bustBadge]}>
            {dealerScoreText}
          </Text>
        </View>
        <View style={styles.cardRow}>
          {round.dealerCards.map((card, index) => (
            <CardChip
              key={`dealer-${card.suit}-${card.rank}`}
              card={card}
              hidden={!isSettled && index > 0}
            />
          ))}
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.childrenArea}>
        {round.childIds.map((childId) => {
          const cards = round.childCards[childId] ?? [];
          const hand = evaluateBlackjackHand(cards);
          const status = round.childStatuses[childId];
          const isActive = childId === activeChildId;

          return (
            <View key={childId} style={[styles.childBox, isActive && styles.childBoxActive]}>
              <View style={styles.areaHeader}>
                <Text style={styles.childName}>
                  {nameMap.get(childId) ?? "-"}
                  {isActive ? "（手番）" : ""}
                </Text>
                <View style={styles.childBadges}>
                  <Text
                    style={[
                      styles.scoreBadge,
                      hand.isBlackjack && styles.bjBadge,
                      hand.isBust && styles.bustBadge,
                    ]}
                  >
                    {hand.total}
                  </Text>
                  <Text
                    style={[
                      styles.statusBadge,
                      status === "BLACKJACK" && styles.bjBadge,
                      status === "BUST" && styles.bustBadge,
                    ]}
                  >
                    {formatStatusLabel(status)}
                  </Text>
                </View>
              </View>
              <View style={styles.cardRow}>
                {cards.map((card) => (
                  <CardChip key={`${childId}-${card.suit}-${card.rank}`} card={card} />
                ))}
              </View>
            </View>
          );
        })}
      </View>

      {!isSettled && (
        <View style={styles.actionRow}>
          <Pressable
            disabled={disabled}
            onPress={() => onAction("HIT")}
            style={({ pressed }) => [
              styles.hitButton,
              disabled && styles.buttonDisabled,
              pressed && !disabled && styles.buttonPressed,
            ]}
          >
            <Text style={styles.hitText}>ヒット（もう1枚）</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            onPress={() => onAction("STAND")}
            style={({ pressed }) => [
              styles.standButton,
              disabled && styles.buttonDisabled,
              pressed && !disabled && styles.buttonPressed,
            ]}
          >
            <Text style={styles.standText}>スタンド（勝負）</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    backgroundColor: "#2A0C18",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "rgba(246, 211, 149, 0.55)",
    padding: 16,
    gap: 14,
  },
  dealerArea: {
    gap: 10,
  },
  areaHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  areaLabel: {
    color: "#FFF6E4",
    fontSize: 13,
    fontWeight: "800",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(246, 211, 149, 0.25)",
  },
  childrenArea: {
    gap: 10,
  },
  childBox: {
    backgroundColor: "rgba(13, 7, 10, 0.58)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.22)",
    padding: 12,
    gap: 8,
  },
  childBoxActive: {
    borderColor: "#F6D395",
    backgroundColor: "rgba(85, 20, 40, 0.72)",
  },
  childName: {
    color: "#FFF6E4",
    fontSize: 14,
    fontWeight: "800",
  },
  childBadges: {
    flexDirection: "row",
    gap: 6,
  },
  scoreBadge: {
    backgroundColor: "#14090E",
    color: "#FFF6E4",
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    fontVariant: ["tabular-nums"],
  },
  statusBadge: {
    backgroundColor: "#381120",
    color: "#FFE6AE",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  bjBadge: {
    backgroundColor: "#F6D395",
    color: "#1D1206",
  },
  bustBadge: {
    backgroundColor: "#7A1228",
    color: "#FFD2CC",
  },
  cardRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  card: {
    width: 48,
    height: 66,
    backgroundColor: "#FFFDF7",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E7D5B4",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  cardHidden: {
    backgroundColor: "#551428",
    borderColor: "#F6D395",
  },
  cardBackMark: {
    color: "#F6D395",
    fontSize: 22,
    fontWeight: "900",
  },
  cardRank: {
    color: "#14090E",
    fontSize: 17,
    fontWeight: "900",
  },
  cardSuit: {
    color: "#14090E",
    fontSize: 16,
    fontWeight: "700",
  },
  cardRed: {
    color: "#B4002C",
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  hitButton: {
    flex: 1,
    backgroundColor: "#F6D395",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FFF1C9",
    paddingVertical: 14,
    alignItems: "center",
  },
  hitText: {
    color: "#1D1206",
    fontSize: 14,
    fontWeight: "900",
  },
  standButton: {
    flex: 1,
    backgroundColor: "#14090E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.45)",
    paddingVertical: 14,
    alignItems: "center",
  },
  standText: {
    color: "#FFF6E4",
    fontSize: 14,
    fontWeight: "800",
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonPressed: {
    opacity: 0.8,
  },
});
