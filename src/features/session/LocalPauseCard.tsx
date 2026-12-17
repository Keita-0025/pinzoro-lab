import { Pressable, StyleSheet, Text, View } from "react-native";
import { CASINO_THEME } from "@/components/casino/theme.data";
import type { GameType, SessionState } from "@/domain/session/session";
import type { LocalRoundBlock } from "@/features/session/localSessionReducer";
import { formatContinueWithShortageSpectatorsLabel } from "@/features/session/shortageSpectateLabel";

type SessionParticipant = SessionState["participants"][number];

interface LocalPauseCardProps {
  readonly gameType: GameType;
  readonly baseBet: number;
  readonly roundBlock: LocalRoundBlock | null;
  readonly participants: readonly SessionParticipant[];
  readonly onNextRound: () => void;
  readonly onContinueWithShortageSpectators: () => void;
  readonly onOpenAddChips: () => void;
  readonly onSwitchToChinchiro: () => void;
  readonly onFinishSession: () => void;
}

export function LocalPauseCard({
  gameType,
  baseBet,
  roundBlock,
  participants,
  onNextRound,
  onContinueWithShortageSpectators,
  onOpenAddChips,
  onSwitchToChinchiro,
  onFinishSession,
}: LocalPauseCardProps) {
  if (roundBlock === null) {
    return (
      <View style={styles.card}>
        <Text style={styles.readyBadge}>再開可能</Text>
        <Text style={styles.heading}>次の局を開始できます</Text>
        <Text style={styles.description}>
          所持チップのあるメンバーが2名以上揃いました。このまま次の局を開始するか、追加でチップを補充できます。
        </Text>
        <View style={styles.actions}>
          <Pressable style={styles.primaryButton} onPress={onNextRound}>
            <Text style={styles.primaryButtonText}>次の局を開始</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={onOpenAddChips}>
            <Text style={styles.secondaryButtonText}>＋チップ</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (roundBlock.reason === "insufficient_players") {
    const isBlackjack = gameType === "blackjack";
    return (
      <View style={styles.card}>
        <Text style={styles.pauseBadge}>一時停止</Text>
        <Text style={styles.heading}>参加可能なメンバーが不足しています</Text>
        <Text style={styles.description}>
          {isBlackjack
            ? `ブラックジャックを続行するには基本BET（${baseBet.toLocaleString("en-US")}）以上の所持チップを持つメンバーが2名以上必要です。チップを補充するか、チンチロへ切替・終了してください。`
            : "ゲームを続行するには所持チップが1以上のメンバーが2名以上必要です。チップを補充するか、終了してください。"}
        </Text>
        <Text style={styles.metaText}>
          参加可能 {roundBlock.eligibleParticipantIds.length}名 ／ 観戦中{" "}
          {roundBlock.spectatingParticipantIds.length}名
        </Text>
        <View style={styles.actions}>
          <Pressable style={styles.primaryButton} onPress={onOpenAddChips}>
            <Text style={styles.primaryButtonText}>＋チップ</Text>
          </Pressable>
          {isBlackjack && (
            <Pressable style={styles.secondaryButton} onPress={onSwitchToChinchiro}>
              <Text style={styles.secondaryButtonText}>チンチロへ切替</Text>
            </Pressable>
          )}
          <Pressable style={styles.dangerButton} onPress={onFinishSession}>
            <Text style={styles.dangerButtonText}>終了</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const participantById = new Map(participants.map((participant) => [participant.id, participant]));
  const continueSpectateLabel =
    roundBlock.continuationLineup !== null
      ? formatContinueWithShortageSpectatorsLabel({
          shortageParticipantIds: roundBlock.shortageParticipantIds,
          participants,
          continuingPlayerCount: roundBlock.continuationLineup.childIds.length + 1,
        })
      : null;

  return (
    <View style={styles.card}>
      <Text style={styles.pauseBadge}>一時停止</Text>
      <Text style={styles.heading}>基本BETを満たせないメンバーがいます</Text>
      <Text style={styles.description}>
        {continueSpectateLabel !== null
          ? `ブラックジャックは基本BET（${roundBlock.requiredBet.toLocaleString("en-US")}）以上の所持チップが必要です。チップを補充するか、対象メンバーを観戦にして残りのメンバーで続行、またはチンチロへ切り替えてください。`
          : `ブラックジャックは基本BET（${roundBlock.requiredBet.toLocaleString("en-US")}）以上の所持チップが必要です。対象メンバーにチップを補充するか、チンチロへ切り替えてください。`}
      </Text>
      <View style={styles.shortageList}>
        {roundBlock.shortageParticipantIds.map((participantId) => {
          const member = participantById.get(participantId);
          if (!member) return null;
          return (
            <View key={participantId} style={styles.shortageRow}>
              <Text style={styles.shortageName}>{member.displayName}</Text>
              <Text style={styles.shortageValue}>
                所持 {member.currentChips.toLocaleString("en-US")} ／ 必要{" "}
                {roundBlock.requiredBet.toLocaleString("en-US")}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={styles.actions}>
        <Pressable style={styles.primaryButton} onPress={onOpenAddChips}>
          <Text style={styles.primaryButtonText}>＋チップ</Text>
        </Pressable>
        {continueSpectateLabel !== null && (
          <Pressable style={styles.secondaryButton} onPress={onContinueWithShortageSpectators}>
            <Text style={styles.secondaryButtonText}>{continueSpectateLabel}</Text>
          </Pressable>
        )}
        <Pressable style={styles.secondaryButton} onPress={onSwitchToChinchiro}>
          <Text style={styles.secondaryButtonText}>チンチロへ切替</Text>
        </Pressable>
        <Pressable style={styles.dangerButton} onPress={onFinishSession}>
          <Text style={styles.dangerButtonText}>終了</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    padding: 16,
    gap: 10,
  },
  pauseBadge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255, 98, 117, 0.16)",
    color: CASINO_THEME.rubyDanger,
    borderWidth: 1,
    borderColor: "rgba(255, 98, 117, 0.45)",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
  },
  readyBadge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(75, 255, 202, 0.14)",
    color: CASINO_THEME.emeraldWin,
    borderWidth: 1,
    borderColor: "rgba(75, 255, 202, 0.45)",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
  },
  heading: {
    color: CASINO_THEME.ivoryText,
    fontSize: 18,
    fontWeight: "900",
  },
  description: {
    color: CASINO_THEME.mutedText,
    fontSize: 13,
    lineHeight: 19,
  },
  metaText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  shortageList: {
    backgroundColor: CASINO_THEME.cardDeepBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    padding: 10,
    gap: 6,
  },
  shortageRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  shortageName: {
    color: CASINO_THEME.ivoryText,
    fontSize: 13,
    fontWeight: "700",
  },
  shortageValue: {
    color: CASINO_THEME.rubyDanger,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  actions: {
    gap: 8,
    marginTop: 4,
  },
  primaryButton: {
    backgroundColor: CASINO_THEME.goldPrimary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryButtonText: {
    color: CASINO_THEME.inkOnGold,
    fontSize: 15,
    fontWeight: "900",
  },
  secondaryButton: {
    backgroundColor: CASINO_THEME.wineSurface,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  dangerButton: {
    backgroundColor: "#33121A",
    borderWidth: 1,
    borderColor: "rgba(255, 98, 117, 0.45)",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  dangerButtonText: {
    color: CASINO_THEME.rubyDanger,
    fontSize: 14,
    fontWeight: "700",
  },
});
