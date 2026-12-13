import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ActiveRound } from "@/domain/games/activeRound";
import type { BlackjackAction } from "@/domain/games/blackjack/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import { BlackjackTableView } from "@/features/games/blackjack/BlackjackTableView";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";

interface OnlineActiveRoundSectionProps {
  readonly activeRound: ActiveRound;
  readonly participants: readonly ParticipantRecord[];
  readonly activePlayer: ParticipantRecord | undefined;
  readonly isHost: boolean;
  readonly isSettled: boolean;
  readonly isMyTurn: boolean;
  readonly onNextRound: () => void;
  readonly onRollComplete: (dice: DiceRoll) => void;
  readonly onBlackjackAction: (action: BlackjackAction) => void;
  readonly onFinishGame: () => void;
}

function TurnCardContent({
  activeRound,
  activePlayer,
  isHost,
  isSettled,
  isMyTurn,
  onNextRound,
}: Pick<
  OnlineActiveRoundSectionProps,
  "activeRound" | "activePlayer" | "isHost" | "isSettled" | "isMyTurn" | "onNextRound"
>) {
  if (isSettled) {
    return (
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
    );
  }

  const turnOwnerText = `${activePlayer?.displayName ?? "-"} の番${isMyTurn ? "（あなた！）" : ""}`;

  if (activeRound.gameType === "chinchiro") {
    const turnPhaseLabel = activeRound.state.phase === "PARENT_TURN" ? "親のターン" : "子のターン";
    const remainingRolls = activeRound.state.maxRolls - activeRound.state.rollsUsed;
    return (
      <>
        <Text style={styles.badge}>
          {turnPhaseLabel} ・ 残り{remainingRolls}回
        </Text>
        <Text style={styles.turnHeading}>{turnOwnerText}</Text>
        {activeRound.state.parentHand && (
          <Text
            style={[
              styles.parentHandText,
              { color: getHandAccentColor(activeRound.state.parentHand) },
            ]}
          >
            親の役：{formatHandLabel(activeRound.state.parentHand)}
          </Text>
        )}
      </>
    );
  }

  return (
    <>
      <Text style={styles.badge}>ブラックジャック ・ 子のターン</Text>
      <Text style={styles.turnHeading}>{turnOwnerText}</Text>
    </>
  );
}

export function OnlineActiveRoundSection({
  activeRound,
  participants,
  activePlayer,
  isHost,
  isSettled,
  isMyTurn,
  onNextRound,
  onRollComplete,
  onBlackjackAction,
  onFinishGame,
}: OnlineActiveRoundSectionProps) {
  return (
    <>
      <View style={styles.turnCard}>
        <TurnCardContent
          activeRound={activeRound}
          activePlayer={activePlayer}
          isHost={isHost}
          isSettled={isSettled}
          isMyTurn={isMyTurn}
          onNextRound={onNextRound}
        />
      </View>

      {activeRound.gameType === "chinchiro" ? (
        <SlotMachineRenderer
          disabled={!isMyTurn}
          allowVita={false}
          vitaTriggerRate={0}
          onRollComplete={onRollComplete}
        />
      ) : (
        <BlackjackTableView
          round={activeRound.state}
          participants={participants}
          disabled={!isMyTurn}
          onAction={onBlackjackAction}
        />
      )}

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
