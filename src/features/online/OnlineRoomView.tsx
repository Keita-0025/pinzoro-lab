import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import { InviteQrCard } from "@/components/InviteQrCard";
import {
  applyRollToRound,
  type ChinchiroRoundState,
  createChinchiroRound,
} from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import { useAuth } from "@/features/auth/AuthContext";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import { AddChipsModal } from "@/features/session/AddChipsModal";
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

function buildRoundFromSnapshot(snapshot: RoomSnapshot): ChinchiroRoundState | null {
  if (snapshot.session.status !== "playing" || snapshot.participants.length < 2) {
    return null;
  }
  const parentIndex = snapshot.roundCount % snapshot.participants.length;
  const parent = snapshot.participants[parentIndex];
  if (!parent) return null;
  const childIds = snapshot.participants.filter((p) => p.id !== parent.id).map((p) => p.id);
  return createChinchiroRound({
    parentId: parent.id,
    childIds,
    baseBet: snapshot.session.settings.baseBet,
    maxRolls: snapshot.session.settings.maxRolls,
  });
}

export function OnlineRoomView({ sessionId, onExit }: OnlineRoomViewProps) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [activeRound, setActiveRound] = useState<ChinchiroRoundState | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [lastEventText, setLastEventText] = useState<string>("ルーム待機中");
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RoomChannel | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const activeRoundRef = useRef<ChinchiroRoundState | null>(null);
  const isHostRef = useRef(false);

  snapshotRef.current = snapshot;
  activeRoundRef.current = activeRound;
  isHostRef.current = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);

  const refresh = useCallback(async () => {
    if (!sessionId) {
      setError("無効なルームIDです");
      return;
    }
    try {
      const next = await supabaseSessionRepository.loadRoomSnapshot(sessionId);
      setSnapshot(next);
      setActiveRound((prev) => {
        if (next.session.status !== "playing") return null;
        if (!prev) return buildRoundFromSnapshot(next);
        return prev;
      });
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ルーム情報の取得に失敗しました");
    }
  }, [sessionId]);

  const applySyncedRoll = useCallback(
    (dice: DiceRoll, actorParticipantId: string) => {
      const currentRound = activeRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (!currentRound || !currentSnap || currentRound.phase === "SETTLED") return;

      const nextRound = applyRollToRound(currentRound, dice);
      setActiveRound(nextRound);

      const actor = currentSnap.participants.find((p) => p.id === actorParticipantId);
      setLastEventText(`${actor?.displayName ?? "プレイヤー"} の出目：[${dice.join("・")}]`);

      if (nextRound.phase === "SETTLED" && isHostRef.current) {
        const nextRoundNo = currentSnap.roundCount + 1;
        const cycleNo = Math.floor(currentSnap.roundCount / currentSnap.participants.length) + 1;
        void supabaseSessionRepository
          .recordOnlineRound({
            sessionId,
            cycleNo,
            roundNo: nextRoundNo,
            parentParticipantId: nextRound.parentId,
            chipDeltas: nextRound.chipDeltas,
            participants: currentSnap.participants,
          })
          .then(async () => {
            await channelRef.current?.broadcast({
              type: "ROUND_SETTLED",
              roundNo: nextRoundNo,
              cycleNo,
              chipDeltas: nextRound.chipDeltas,
            });
            await refresh();
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
          });
      }
    },
    [sessionId, refresh],
  );

  useEffect(() => {
    void refresh();
    if (!sessionId) return;
    const channel = subscribeOnlineRoom(sessionId, {
      onEvent(event: RoomEvent) {
        if (event.type === "ROLL_COMPLETED") {
          applySyncedRoll(event.dice, event.actorParticipantId);
        } else if (event.type === "ROUND_SETTLED") {
          setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目が精算されました`);
          void refresh();
        } else if (event.type === "NEXT_ROUND_STARTED") {
          setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目 スタート！`);
          setActiveRound(null);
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
  }, [sessionId, refresh, applySyncedRoll]);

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
  const isSettled = activeRound?.phase === "SETTLED";
  const activePlayerId =
    activeRound?.phase === "PARENT_TURN"
      ? activeRound.parentId
      : activeRound?.phase === "CHILD_TURNS"
        ? activeRound.childIds[activeRound.activeChildIndex]
        : null;
  const isMyTurn = Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled);
  const activePlayer = snapshot.participants.find((p) => p.id === activePlayerId);
  const cycleNo =
    snapshot.participants.length > 0
      ? Math.floor(snapshot.roundCount / snapshot.participants.length) + 1
      : 1;

  const handleStartGame = async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "playing");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ゲーム開始に失敗しました");
    }
  };

  const handleNextRound = async () => {
    const nextRoundNo = snapshot.roundCount + 1;
    const nextCycleNo = Math.floor(snapshot.roundCount / snapshot.participants.length) + 1;
    setActiveRound(buildRoundFromSnapshot(snapshot));
    await channelRef.current?.broadcast({
      type: "NEXT_ROUND_STARTED",
      roundNo: nextRoundNo,
      cycleNo: nextCycleNo,
    });
  };

  const handleAddChips = async (participantId: string, amount: number) => {
    const target = snapshot.participants.find((p) => p.id === participantId);
    if (!target) return;
    try {
      await supabaseSessionRepository.addChipsToParticipant({
        participantId,
        nextAddedChips: target.addedChips + amount,
        nextCurrentChips: target.currentChips + amount,
      });
      await channelRef.current?.broadcast({
        type: "CHIPS_ADDED",
        participantId,
        amount,
      });
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "チップ追加に失敗しました");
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
          onPress={handleStartGame}
          style={[styles.primaryButton, snapshot.participants.length < 2 && styles.disabled]}
        >
          <Text style={styles.primaryText}>
            {snapshot.participants.length < 2 ? "2人以上揃うと開始できます" : "ゲームを開始する"}
          </Text>
        </Pressable>
      )}

      {snapshot.session.status === "playing" && activeRound && (
        <>
          <View style={styles.turnCard}>
            {isSettled ? (
              <>
                <Text style={styles.turnHeading}>精算完了！</Text>
                {isHost ? (
                  <Pressable style={styles.primaryButton} onPress={handleNextRound}>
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
            onRollComplete={(dice) => {
              if (!selfParticipant) return;
              applySyncedRoll(dice, selfParticipant.id);
              void channelRef.current?.broadcast({
                type: "ROLL_COMPLETED",
                actorParticipantId: selfParticipant.id,
                dice: [dice[0], dice[1], dice[2]],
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
        {snapshot.participants.map((p) => {
          const isTurn = p.id === activePlayerId;
          const isParent = p.id === activeRound?.parentId;
          return (
            <View key={p.id} style={[styles.memberCard, isTurn && styles.memberCardActive]}>
              <View style={styles.memberHeader}>
                <Text style={styles.memberName}>{p.displayName}</Text>
                <View style={styles.badges}>
                  {isParent && <Text style={styles.parentBadge}>親</Text>}
                  {isTurn && <Text style={styles.turnBadge}>手番</Text>}
                </View>
              </View>
              <ChipStackView amount={p.currentChips} compact />
            </View>
          );
        })}
      </View>

      {error && <Text style={styles.errorText}>{error}</Text>}

      <AddChipsModal
        visible={addModalOpen}
        participants={snapshot.participants}
        onAddChips={handleAddChips}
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
  errorText: {
    color: "#F87171",
    fontSize: 13,
  },
  disabled: {
    opacity: 0.5,
  },
});
