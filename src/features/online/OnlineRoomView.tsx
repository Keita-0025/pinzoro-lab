import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { InviteQrCard } from "@/components/InviteQrCard";
import { OnlineActiveRoundSection } from "@/features/online/OnlineActiveRoundSection";
import { OnlineParticipantRoster } from "@/features/online/OnlineParticipantRoster";
import { useOnlineRoomSession } from "@/features/online/useOnlineRoomSession";
import { AddChipsModal } from "@/features/session/AddChipsModal";

interface OnlineRoomViewProps {
  readonly sessionId: string;
  readonly onExit: () => void;
}

export function OnlineRoomView({ sessionId, onExit }: OnlineRoomViewProps) {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const {
    snapshot,
    activeRound,
    lastEventText,
    error,
    isHost,
    isSettled,
    isMyTurn,
    activePlayerId,
    activePlayer,
    cycleNo,
    startGame,
    nextRound,
    submitMyRoll,
    addChips,
    finishGame,
  } = useOnlineRoomSession(sessionId);

  if (!snapshot) {
    return (
      <View style={styles.centered}>
        <Text style={styles.statusText}>{error ?? "ルームを読み込み中..."}</Text>
        <Pressable style={styles.secondaryButton} onPress={onExit}>
          <Text style={styles.secondaryText}>戻る</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.badge}>
            {cycleNo}周目・{snapshot.roundCount + (isSettled ? 0 : 1)}局目 ・{" "}
            {snapshot.session.status.toUpperCase()}
          </Text>
          {snapshot.session.inviteCode && (
            <Text style={styles.inviteCode}>招待コード：{snapshot.session.inviteCode}</Text>
          )}
        </View>
        <View style={styles.topActions}>
          {isHost && snapshot.session.status === "playing" && (
            <Pressable style={styles.addChipsButton} onPress={() => setAddModalOpen(true)}>
              <Text style={styles.addChipsText}>＋チップ</Text>
            </Pressable>
          )}
          <Pressable style={styles.exitButton} onPress={onExit}>
            <Text style={styles.exitText}>退出</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.eventBanner}>
        <Text style={styles.eventText}>{lastEventText}</Text>
      </View>

      {snapshot.session.status === "waiting" && snapshot.session.inviteCode && (
        <InviteQrCard inviteCode={snapshot.session.inviteCode} />
      )}

      {snapshot.session.status === "waiting" && isHost && (
        <Pressable
          disabled={snapshot.participants.length < 2}
          onPress={() => void startGame()}
          style={[styles.primaryButton, snapshot.participants.length < 2 && styles.disabled]}
        >
          <Text style={styles.primaryText}>
            {snapshot.participants.length < 2 ? "2人以上揃うと開始できます" : "ゲームを開始する"}
          </Text>
        </Pressable>
      )}

      {snapshot.session.status === "playing" && activeRound && (
        <OnlineActiveRoundSection
          activeRound={activeRound}
          activePlayer={activePlayer}
          isHost={isHost}
          isSettled={isSettled}
          isMyTurn={isMyTurn}
          onNextRound={() => void nextRound()}
          onRollComplete={submitMyRoll}
          onFinishGame={() => void finishGame()}
        />
      )}

      <OnlineParticipantRoster
        participants={snapshot.participants}
        activePlayerId={activePlayerId}
        parentId={activeRound?.parentId ?? null}
      />

      {error && <Text style={styles.errorText}>{error}</Text>}

      <AddChipsModal
        visible={addModalOpen}
        participants={snapshot.participants}
        onAddChips={(participantId, amount) => {
          void addChips(participantId, amount);
        }}
        onClose={() => setAddModalOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  statusText: {
    color: "#D1D5DB",
    fontSize: 14,
  },
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  topActions: {
    flexDirection: "row",
    gap: 8,
  },
  badge: {
    color: "#D4AF37",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  inviteCode: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 2,
  },
  addChipsButton: {
    backgroundColor: "#262338",
    borderWidth: 1,
    borderColor: "#D4AF37",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  addChipsText: {
    color: "#FACC15",
    fontSize: 12,
    fontWeight: "700",
  },
  exitButton: {
    backgroundColor: "#2E2E42",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  exitText: {
    color: "#D1D5DB",
    fontSize: 13,
    fontWeight: "700",
  },
  eventBanner: {
    backgroundColor: "#1E1E2E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 12,
  },
  eventText: {
    color: "#FACC15",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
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
  secondaryButton: {
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  secondaryText: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "700",
  },
  errorText: {
    color: "#F87171",
    fontSize: 13,
  },
  disabled: {
    opacity: 0.5,
  },
});
