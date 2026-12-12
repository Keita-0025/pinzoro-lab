import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyRollToRound,
  type ChinchiroRoundState,
  createChinchiroRound,
} from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import { useAuth } from "@/features/auth/AuthContext";
import type { ParticipantRecord, RoomEvent } from "@/infrastructure/db/mappers";
import {
  type RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import { type RoomChannel, subscribeOnlineRoom } from "@/infrastructure/realtime/roomChannel";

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

interface OnlineRoomSessionState {
  readonly snapshot: RoomSnapshot | null;
  readonly activeRound: ChinchiroRoundState | null;
  readonly lastEventText: string;
  readonly error: string | null;
  readonly isHost: boolean;
  readonly isSettled: boolean;
  readonly isMyTurn: boolean;
  readonly activePlayerId: string | null;
  readonly activePlayer: ParticipantRecord | undefined;
  readonly cycleNo: number;
  startGame(): Promise<void>;
  nextRound(): Promise<void>;
  submitMyRoll(dice: DiceRoll): void;
  addChips(participantId: string, amount: number): Promise<void>;
  finishGame(): Promise<void>;
}

export function useOnlineRoomSession(sessionId: string): OnlineRoomSessionState {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [activeRound, setActiveRound] = useState<ChinchiroRoundState | null>(null);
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

  const isHost = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);
  const selfParticipant = user
    ? snapshot?.participants.find((p) => p.userId === user.id)
    : undefined;
  const isSettled = activeRound?.phase === "SETTLED";
  const activePlayerId =
    activeRound?.phase === "PARENT_TURN"
      ? activeRound.parentId
      : activeRound?.phase === "CHILD_TURNS"
        ? (activeRound.childIds[activeRound.activeChildIndex] ?? null)
        : null;
  const isMyTurn = Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled);
  const activePlayer = snapshot?.participants.find((p) => p.id === activePlayerId);
  const cycleNo =
    snapshot && snapshot.participants.length > 0
      ? Math.floor(snapshot.roundCount / snapshot.participants.length) + 1
      : 1;

  const startGame = useCallback(async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "playing");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ゲーム開始に失敗しました");
    }
  }, [sessionId, refresh]);

  const nextRound = useCallback(async () => {
    const currentSnap = snapshotRef.current;
    if (!currentSnap || currentSnap.participants.length === 0) return;
    const nextRoundNo = currentSnap.roundCount + 1;
    const nextCycleNo = Math.floor(currentSnap.roundCount / currentSnap.participants.length) + 1;
    setActiveRound(buildRoundFromSnapshot(currentSnap));
    try {
      await channelRef.current?.broadcast({
        type: "NEXT_ROUND_STARTED",
        roundNo: nextRoundNo,
        cycleNo: nextCycleNo,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "次局の通知に失敗しました");
    }
  }, []);

  const submitMyRoll = useCallback(
    (dice: DiceRoll) => {
      if (!selfParticipant) return;
      applySyncedRoll(dice, selfParticipant.id);
      void channelRef.current
        ?.broadcast({
          type: "ROLL_COMPLETED",
          actorParticipantId: selfParticipant.id,
          dice: [dice[0], dice[1], dice[2]],
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "出目の送信に失敗しました");
        });
    },
    [selfParticipant, applySyncedRoll],
  );

  const addChips = useCallback(
    async (participantId: string, amount: number) => {
      const currentSnap = snapshotRef.current;
      const target = currentSnap?.participants.find((p) => p.id === participantId);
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
    },
    [refresh],
  );

  const finishGame = useCallback(async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "finished");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "セッション終了に失敗しました");
    }
  }, [sessionId, refresh]);

  return {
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
  };
}
