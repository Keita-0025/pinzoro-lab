import { Pressable, StyleSheet, Text, View } from "react-native";
import { CASINO_THEME } from "@/components/casino/theme.data";
import type { RejoinChoiceState } from "@/domain/session/rejoinChoice";
import type { SessionState } from "@/domain/session/session";

type SessionParticipant = SessionState["participants"][number];

interface SpectatorRejoinChoiceCardProps {
  readonly participants: readonly SessionParticipant[];
  readonly rejoinChoice: RejoinChoiceState;
  readonly requiredChips: number;
  readonly onRejoinWithChips: (participantId: string) => void;
  readonly onKeepSpectating: (participantId: string) => void;
}

export function SpectatorRejoinChoiceCard({
  participants,
  rejoinChoice,
  requiredChips,
  onRejoinWithChips,
  onKeepSpectating,
}: SpectatorRejoinChoiceCardProps) {
  const keepSpectatingIds = rejoinChoice.keepSpectatingIds;
  const candidates = participants.filter(
    (participant) =>
      rejoinChoice.pendingIds.includes(participant.id) ||
      keepSpectatingIds.includes(participant.id),
  );
  if (candidates.length === 0) {
    return null;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>観戦中のメンバー：次の局はどうしますか？</Text>
      {candidates.map((participant) => {
        const hasChosenSpectate = keepSpectatingIds.includes(participant.id);
        return (
          <View key={participant.id} style={styles.row}>
            <View style={styles.rowHeader}>
              <Text style={styles.name}>{participant.displayName}</Text>
              <Text style={styles.chips}>
                所持 {participant.currentChips.toLocaleString("en-US")} ／ 必要{" "}
                {requiredChips.toLocaleString("en-US")}
              </Text>
            </View>
            <View style={styles.actions}>
              <Pressable
                style={styles.rejoinButton}
                onPress={() => onRejoinWithChips(participant.id)}
              >
                <Text style={styles.rejoinText}>＋チップして復活</Text>
              </Pressable>
              <Pressable
                disabled={hasChosenSpectate}
                style={[styles.spectateButton, hasChosenSpectate && styles.spectateChosen]}
                onPress={() => onKeepSpectating(participant.id)}
              >
                <Text style={styles.spectateText}>
                  {hasChosenSpectate ? "観戦を続ける ✓" : "観戦を続ける"}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: CASINO_THEME.cardDeepBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    padding: 10,
    gap: 10,
  },
  heading: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 13,
    fontWeight: "800",
  },
  row: {
    gap: 6,
  },
  rowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  name: {
    color: CASINO_THEME.ivoryText,
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  chips: {
    color: CASINO_THEME.mutedText,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  rejoinButton: {
    flex: 1,
    backgroundColor: CASINO_THEME.wineSurface,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldStrong,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  rejoinText: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 13,
    fontWeight: "800",
  },
  spectateButton: {
    flex: 1,
    backgroundColor: CASINO_THEME.cardBg,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  spectateChosen: {
    borderColor: CASINO_THEME.mutedText,
  },
  spectateText: {
    color: CASINO_THEME.mutedText,
    fontSize: 13,
    fontWeight: "700",
  },
});
