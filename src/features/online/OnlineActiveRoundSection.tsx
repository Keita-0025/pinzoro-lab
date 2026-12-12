import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ChinchiroRoundState } from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";

interface OnlineActiveRoundSectionProps {
  readonly activeRound: ChinchiroRoundState;
  readonly activePlayer: ParticipantRecord | undefined;
  readonly isHost: boolean;
  readonly isSettled: boolean;
  readonly isMyTurn: boolean;
  readonly onNextRound: () => void;
  readonly onRollComplete: (dice: DiceRoll) => void;
  readonly onFinishGame: () => void;
}

export function OnlineActiveRoundSection({
  activeRound,
  activePlayer,
  isHost,
  isSettled,
  isMyTurn,
  onNextRound,
  onRollComplete,
  onFinishGame,
}: OnlineActiveRoundSectionProps) {
  return (
    <>
      <View style={styles.turnCard}>
        {isSettled ? (
          <>
            <Text style={styles.turnHeading}>精算完了！</Text>
            {isHost ? (
              <Pressable style={styles.primaryButton} onPress={onNextRound}>
                <Text style={styles.primaryText}>次の局へ（親交代）</Text>
              </Pressable>
            ) : (
              <Text style={styles.waitingText}>ホストが次の局を開始するのを待機中...</Text>
            )}
          </>
        ) : (
          <>
            <Text style={styles.badge}>
              {activeRound.phase === "PARENT_TURN" ? "親のターン" : "子のターン"} ・ 残り
              {activeRound.maxRolls - activeRound.rollsUsed}回
            </Text>
            <Text style={styles.turnHeading}>
              {activePlayer?.displayName ?? "-"} の番{isMyTurn ? "（あなた！）" : ""}
            </Text>
            {activeRound.parentHand && (
              <Text
                style={[
                  styles.parentHandText,
                  { color: getHandAccentColor(activeRound.parentHand) },
                ]}
              >
                親の役：{formatHandLabel(activeRound.parentHand)}
              </Text>
            )}
          </>
        )}
      </View>

      <SlotMachineRenderer
        disabled={!isMyTurn}
        allowVita={false}
        vitaTriggerRate={0}
        onRollComplete={onRollComplete}
      />

      {isHost && (
        <Pressable style={styles.finishButton} onPress={onFinishGame}>
          <Text style={styles.finishText}>セッション終了（履歴へ確定）</Text>
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  badge: {
    color: "#D4AF37",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  turnCard: {
    backgroundColor: "#1E1E2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 14,
    gap: 8,
  },
  turnHeading: {
    color: "#F9FAFB",
    fontSize: 19,
    fontWeight: "900",
  },
  parentHandText: {
    fontSize: 13,
    fontWeight: "800",
  },
  waitingText: {
    color: "#9CA3AF",
    fontSize: 13,
  },
  primaryButton: {
    backgroundColor: "#D4AF37",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "800",
  },
  finishButton: {
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  finishText: {
    color: "#F87171",
    fontSize: 14,
    fontWeight: "700",
  },
});
