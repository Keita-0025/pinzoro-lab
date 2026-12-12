import { StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";

interface OnlineParticipantRosterProps {
  readonly participants: readonly ParticipantRecord[];
  readonly activePlayerId: string | null;
  readonly parentId: string | null;
}

export function OnlineParticipantRoster({
  participants,
  activePlayerId,
  parentId,
}: OnlineParticipantRosterProps) {
  return (
    <View style={styles.roster}>
      <Text style={styles.rosterTitle}>参加メンバー（{participants.length}名）</Text>
      {participants.map((participant) => {
        const isTurn = participant.id === activePlayerId;
        const isParent = participant.id === parentId;
        return (
          <View key={participant.id} style={[styles.memberCard, isTurn && styles.memberCardActive]}>
            <View style={styles.memberHeader}>
              <Text style={styles.memberName}>{participant.displayName}</Text>
              <View style={styles.badges}>
                {isParent && <Text style={styles.parentBadge}>親</Text>}
                {isTurn && <Text style={styles.turnBadge}>手番</Text>}
              </View>
            </View>
            <ChipStackView amount={participant.currentChips} compact />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  roster: {
    gap: 10,
  },
  rosterTitle: {
    color: "#9CA3AF",
    fontSize: 12,
    fontWeight: "700",
  },
  memberCard: {
    backgroundColor: "#1E1E2E",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 12,
    gap: 8,
  },
  memberCardActive: {
    borderColor: "#D4AF37",
  },
  memberHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  memberName: {
    color: "#F9FAFB",
    fontSize: 15,
    fontWeight: "700",
  },
  badges: {
    flexDirection: "row",
    gap: 6,
  },
  parentBadge: {
    backgroundColor: "#7C3AED",
    color: "#F9FAFB",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  turnBadge: {
    backgroundColor: "#D4AF37",
    color: "#111827",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
});
