import { StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import { PlayerColorDot, PlayerRoleBadge } from "@/components/PlayerColorBadge";
import {
  type ParticipantTableStatus,
  type RoundLineup,
  resolveParticipantTableStatus,
} from "@/domain/session/participation";
import { resolveParticipantColor } from "@/domain/session/playerColors";
import { PARENT_GOLD_DECORATION } from "@/domain/session/playerColors.data";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";

interface OnlineParticipantRosterProps {
  readonly participants: readonly ParticipantRecord[];
  readonly activePlayerId: string | null;
  readonly parentId: string | null;
  readonly activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null;
  readonly shortageParticipantIds: readonly string[];
}

function StatusBadge({ status }: { readonly status: ParticipantTableStatus }) {
  if (status === "spectating") {
    return <Text style={styles.spectatingBadge}>観戦中</Text>;
  }
  if (status === "pending_return") {
    return <Text style={styles.pendingReturnBadge}>次局復帰予定</Text>;
  }
  if (status === "bet_shortage") {
    return <Text style={styles.shortageBadge}>BET不足</Text>;
  }
  return null;
}

export function OnlineParticipantRoster({
  participants,
  activePlayerId,
  parentId,
  activeLineup,
  shortageParticipantIds,
}: OnlineParticipantRosterProps) {
  return (
    <View style={styles.roster}>
      <Text style={styles.rosterTitle}>参加メンバー（{participants.length}名）</Text>
      {participants.map((participant, index) => {
        const isTurn = participant.id === activePlayerId;
        const isParent = participant.id === parentId;
        const status = resolveParticipantTableStatus({
          participant,
          activeLineup,
          fixedBetShortageIds: shortageParticipantIds,
        });
        const playerColor = resolveParticipantColor(participant, index);
        const showParentDecoration = isParent && status !== "spectating";
        return (
          <View
            key={participant.id}
            style={[
              styles.memberCard,
              {
                borderLeftWidth: 4,
                borderLeftColor: playerColor.solid,
              },
              isTurn && {
                borderColor: showParentDecoration
                  ? PARENT_GOLD_DECORATION.outerBorder
                  : playerColor.border,
              },
              !isTurn &&
                showParentDecoration && {
                  borderColor: PARENT_GOLD_DECORATION.innerBorder,
                },
              status === "spectating" && styles.memberCardSpectating,
            ]}
          >
            <View style={styles.memberHeader}>
              <View style={styles.memberIdentity}>
                <PlayerColorDot color={playerColor} isParent={showParentDecoration} size={10} />
                <Text numberOfLines={1} style={styles.memberName}>
                  {participant.displayName}
                </Text>
              </View>
              <View style={styles.badges}>
                <StatusBadge status={status} />
                {showParentDecoration && (
                  <PlayerRoleBadge color={playerColor} playerRole="parent" />
                )}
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
  memberCardSpectating: {
    opacity: 0.72,
  },
  memberHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  memberIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  memberName: {
    color: "#F9FAFB",
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 6,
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
  spectatingBadge: {
    backgroundColor: "#374151",
    color: "#D1D5DB",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pendingReturnBadge: {
    backgroundColor: "#065F46",
    color: "#A7F3D0",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  shortageBadge: {
    backgroundColor: "#7F1D1D",
    color: "#FECACA",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
});
