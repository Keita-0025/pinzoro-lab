import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import { useAuth } from "@/features/auth/AuthContext";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import type { RoomEvent } from "@/infrastructure/db/mappers";
import {
  type RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import { type RoomChannel, subscribeOnlineRoom } from "@/infrastructure/realtime/roomChannel";

interface OnlineRoomViewProps {
  readonly sessionId: string;
  readonly onExit: () => void;
}

export function OnlineRoomView({ sessionId, onExit }: OnlineRoomViewProps) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [lastEventText, setLastEventText] = useState<string>("ルーム待機中");
  const [error, setError] = useState<string | null>(null);
  const channelRef = useRef<RoomChannel | null>(null);

  const refresh = useCallback(async () => {
    if (!sessionId) {
      setError("無効なルームIDです");
      return;
    }
    try {
      const next = await supabaseSessionRepository.loadRoomSnapshot(sessionId);
      setSnapshot(next);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ルーム情報の取得に失敗しました");
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
    if (!sessionId) return;
    const channel = subscribeOnlineRoom(sessionId, {
      onEvent(event: RoomEvent) {
        if (event.type === "REEL_STOPPED") {
          setLastEventText(`リール${event.reelIndex + 1}が「${event.value}」で停止`);
        } else if (event.type === "ROUND_SETTLED") {
          setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目が精算されました`);
          void refresh();
        } else if (event.type === "CHIPS_ADDED") {
          setLastEventText(`+${event.amount} チップ追加`);
          void refresh();
        }
      },
      onDatabaseChange() {
        void refresh();
      },
    });
    channelRef.current = channel;
    return () => {
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [sessionId, refresh]);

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

  const isHost = user?.id === snapshot.session.hostUserId;
  const selfParticipant = snapshot.participants.find((p) => p.userId === user?.id);

  const handleStartGame = async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "playing");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ゲーム開始に失敗しました");
    }
  };

  const handleFinishGame = async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "finished");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "セッション終了に失敗しました");
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.badge}>ONLINE ROOM ・ {snapshot.session.status.toUpperCase()}</Text>
          {snapshot.session.inviteCode && (
            <Text style={styles.inviteCode}>招待コード：{snapshot.session.inviteCode}</Text>
          )}
        </View>
        <Pressable style={styles.exitButton} onPress={onExit}>
          <Text style={styles.exitText}>退出</Text>
        </Pressable>
      </View>

      <View style={styles.eventBanner}>
        <Text style={styles.eventText}>{lastEventText}</Text>
      </View>

      {snapshot.session.status === "waiting" && isHost && (
        <Pressable
          disabled={snapshot.participants.length < 2}
          onPress={handleStartGame}
          style={[styles.primaryButton, snapshot.participants.length < 2 && styles.disabled]}
        >
          <Text style={styles.primaryText}>
            {snapshot.participants.length < 2 ? "2人以上揃うと開始できます" : "ゲームを開始する"}
          </Text>
        </Pressable>
      )}

      {snapshot.session.status === "playing" && (
        <>
          <SlotMachineRenderer
            disabled={!selfParticipant}
            allowVita={false}
            vitaTriggerRate={0}
            onRollComplete={(dice) => {
              if (!selfParticipant) return;
              void channelRef.current?.broadcast({
                type: "REEL_STOPPED",
                actorParticipantId: selfParticipant.id,
                reelIndex: 2,
                value: dice[2],
              });
            }}
          />
          {isHost && (
            <Pressable style={styles.finishButton} onPress={handleFinishGame}>
              <Text style={styles.finishText}>セッション終了（履歴へ確定）</Text>
            </Pressable>
          )}
        </>
      )}

      <View style={styles.roster}>
        <Text style={styles.rosterTitle}>参加メンバー（{snapshot.participants.length}名）</Text>
        {snapshot.participants.map((p) => (
          <View key={p.id} style={styles.memberCard}>
            <Text style={styles.memberName}>{p.displayName}</Text>
            <ChipStackView amount={p.currentChips} compact />
          </View>
        ))}
      </View>

      {error && <Text style={styles.errorText}>{error}</Text>}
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
  badge: {
    color: "#D4AF37",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  inviteCode: {
    color: "#F9FAFB",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: 2,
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
  memberName: {
    color: "#F9FAFB",
    fontSize: 15,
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
