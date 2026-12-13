import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ActiveRound,
  getActiveRoundParentId,
  getActiveRoundTurnPlayerId,
  isActiveRoundSettled,
} from "@/domain/games/activeRound";
import { createStandardDeck, type PlayingCard, shuffleDeck } from "@/domain/games/blackjack/cards";
import {
  applyBlackjackAction,
  type BlackjackAction,
  createBlackjackRound,
} from "@/domain/games/blackjack/roundState";
import { getGameCatalogEntry } from "@/domain/games/catalog.data";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import type { GameType } from "@/domain/session/session";
import { useAuth } from "@/features/auth/AuthContext";
import type { ParticipantRecord, RoomEvent } from "@/infrastructure/db/mappers";
import {
  type RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import { type RoomChannel, subscribeOnlineRoom } from "@/infrastructure/realtime/roomChannel";

function buildChinchiroRoundFromSnapshot(snapshot: RoomSnapshot): ActiveRound | null {
  if (snapshot.session.status !== "playing" || snapshot.participants.length < 2) {
    return null;
  }
  const parentIndex = snapshot.roundCount % snapshot.participants.length;
  const parent = snapshot.participants[parentIndex];
  if (!parent) return null;
  const childIds = snapshot.participants.filter((p) => p.id !== parent.id).map((p) => p.id);
  return {
    gameType: "chinchiro",
    state: createChinchiroRound({
      parentId: parent.id,
      childIds,
      baseBet: snapshot.session.settings.baseBet,
      maxRolls: snapshot.session.settings.maxRolls,
    }),
  };
}

function buildBlackjackRoundFromSnapshot(
  snapshot: RoomSnapshot,
  deck: readonly PlayingCard[],
): ActiveRound | null {
  if (snapshot.participants.length < 2) {
    return null;
  }
  const parentIndex = snapshot.roundCount % snapshot.participants.length;
  const parent = snapshot.participants[parentIndex];
  if (!parent) return null;
  const childIds = snapshot.participants.filter((p) => p.id !== parent.id).map((p) => p.id);
  return {
    gameType: "blackjack",
    state: createBlackjackRound({
      parentId: parent.id,
      childIds,
      baseBet: snapshot.session.settings.baseBet,
      deck,
    }),
  };
}

interface OnlineRoomSessionState {
  readonly snapshot: RoomSnapshot | null;
  readonly activeRound: ActiveRound | null;
  readonly currentGameType: GameType;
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
  switchGame(gameType: GameType): Promise<void>;
  submitMyRoll(dice: DiceRoll): void;
  submitBlackjackAction(action: BlackjackAction): void;
  addChips(participantId: string, amount: number): Promise<void>;
  finishGame(): Promise<void>;
}

export function useOnlineRoomSession(sessionId: string): OnlineRoomSessionState {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [activeRound, setActiveRound] = useState<ActiveRound | null>(null);
  const [lastEventText, setLastEventText] = useState<string>("ルーム待機中");
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RoomChannel | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const activeRoundRef = useRef<ActiveRound | null>(null);
  const isHostRef = useRef(false);

  snapshotRef.current = snapshot;
  activeRoundRef.current = activeRound;
  isHostRef.current = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);

  const refresh = useCallback(async (): Promise<RoomSnapshot | null> => {
    if (!sessionId) {
      setError("無効なルームIDです");
      return null;
    }
    try {
      const next = await supabaseSessionRepository.loadRoomSnapshot(sessionId);
      setSnapshot(next);
      setActiveRound((prev) => {
        if (next.session.status !== "playing") return null;
        if (prev && prev.gameType === next.session.settings.gameType) return prev;
        if (next.session.settings.gameType === "chinchiro") {
          return buildChinchiroRoundFromSnapshot(next);
        }
        return null;
      });
      setError(null);
      return next;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ルーム情報の取得に失敗しました");
      return null;
    }
  }, [sessionId]);

  const settleIfHost = useCallback(
    (round: ActiveRound, currentSnap: RoomSnapshot) => {
      if (!isActiveRoundSettled(round) || !isHostRef.current) return;
      const nextRoundNo = currentSnap.roundCount + 1;
      const nextCycleNo = Math.floor(currentSnap.roundCount / currentSnap.participants.length) + 1;
      void supabaseSessionRepository
        .recordOnlineRound({
          sessionId,
          gameType: round.gameType,
          cycleNo: nextCycleNo,
          roundNo: nextRoundNo,
          parentParticipantId: getActiveRoundParentId(round),
          chipDeltas: round.state.chipDeltas,
          participants: currentSnap.participants,
        })
        .then(async () => {
          await channelRef.current?.broadcast({
            type: "ROUND_SETTLED",
            roundNo: nextRoundNo,
            cycleNo: nextCycleNo,
            chipDeltas: round.state.chipDeltas,
          });
          await refresh();
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
        });
    },
    [sessionId, refresh],
  );

  const applySyncedRoll = useCallback(
    (dice: DiceRoll, actorParticipantId: string) => {
      const currentRound = activeRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (
        !currentRound ||
        !currentSnap ||
        currentRound.gameType !== "chinchiro" ||
        currentRound.state.phase === "SETTLED"
      ) {
        return;
      }

      const nextState = applyRollToRound(currentRound.state, dice);
      const nextRound: ActiveRound = { gameType: "chinchiro", state: nextState };
      setActiveRound(nextRound);

      const actor = currentSnap.participants.find((p) => p.id === actorParticipantId);
      setLastEventText(`${actor?.displayName ?? "プレイヤー"} の出目：[${dice.join("・")}]`);

      settleIfHost(nextRound, currentSnap);
    },
    [settleIfHost],
  );

  const applySyncedBlackjackAction = useCallback(
    (action: BlackjackAction, actorParticipantId: string) => {
      const currentRound = activeRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (
        !currentRound ||
        !currentSnap ||
        currentRound.gameType !== "blackjack" ||
        currentRound.state.phase === "SETTLED"
      ) {
        return;
      }

      const nextState = applyBlackjackAction(currentRound.state, action);
      const nextRound: ActiveRound = { gameType: "blackjack", state: nextState };
      setActiveRound(nextRound);

      const actor = currentSnap.participants.find((p) => p.id === actorParticipantId);
      const actionLabel = action === "HIT" ? "ヒット" : "スタンド";
      setLastEventText(`${actor?.displayName ?? "プレイヤー"} が ${actionLabel}`);

      settleIfHost(nextRound, currentSnap);
    },
    [settleIfHost],
  );

  const handleBlackjackRoundStarted = useCallback(
    (event: Extract<RoomEvent, { type: "BLACKJACK_ROUND_STARTED" }>) => {
      setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目 ブラックジャック配札完了！`);
      const applyFromSnapshot = (snap: RoomSnapshot | null) => {
        if (!snap) return;
        const round = buildBlackjackRoundFromSnapshot(snap, event.deck);
        if (round) setActiveRound(round);
      };
      if (snapshotRef.current) {
        applyFromSnapshot(snapshotRef.current);
        return;
      }
      void refresh().then(applyFromSnapshot);
    },
    [refresh],
  );

  useEffect(() => {
    void refresh();
    if (!sessionId) return;
    const channel = subscribeOnlineRoom(sessionId, {
      onEvent(event: RoomEvent) {
        switch (event.type) {
          case "ROLL_COMPLETED":
            applySyncedRoll(event.dice, event.actorParticipantId);
            return;
          case "BLACKJACK_ACTION":
            applySyncedBlackjackAction(event.action, event.actorParticipantId);
            return;
          case "BLACKJACK_ROUND_STARTED":
            handleBlackjackRoundStarted(event);
            return;
          case "GAME_CHANGED": {
            const entry = getGameCatalogEntry(event.gameType);
            setLastEventText(`ゲームを「${entry.shortLabel}」に切り替えました`);
            setActiveRound(null);
            void refresh();
            return;
          }
          case "ROUND_SETTLED":
            setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目が精算されました`);
            void refresh();
            return;
          case "NEXT_ROUND_STARTED":
            setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目 スタート！`);
            setActiveRound(null);
            void refresh();
            return;
          case "CHIPS_ADDED":
            setLastEventText(`+${event.amount} チップ追加`);
            void refresh();
            return;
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
  }, [
    sessionId,
    refresh,
    applySyncedRoll,
    applySyncedBlackjackAction,
    handleBlackjackRoundStarted,
  ]);

  const isHost = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);
  const currentGameType: GameType =
    activeRound?.gameType ?? snapshot?.session.settings.gameType ?? "chinchiro";
  const selfParticipant = user
    ? snapshot?.participants.find((p) => p.userId === user.id)
    : undefined;
  const isSettled = activeRound ? isActiveRoundSettled(activeRound) : false;
  const activePlayerId = activeRound ? getActiveRoundTurnPlayerId(activeRound) : null;
  const isMyTurn = Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled);
  const activePlayer = snapshot?.participants.find((p) => p.id === activePlayerId);
  const cycleNo =
    snapshot && snapshot.participants.length > 0
      ? Math.floor(snapshot.roundCount / snapshot.participants.length) + 1
      : 1;

  const dealNewRoundAsHost = useCallback(
    async (snap: RoomSnapshot, gameType: GameType) => {
      if (snap.participants.length < 2) return;
      const nextRoundNo = snap.roundCount + 1;
      const nextCycleNo = Math.floor(snap.roundCount / snap.participants.length) + 1;

      if (gameType === "blackjack") {
        const deck = shuffleDeck(createStandardDeck());
        const round = buildBlackjackRoundFromSnapshot(snap, deck);
        setActiveRound(round);
        await channelRef.current?.broadcast({
          type: "BLACKJACK_ROUND_STARTED",
          roundNo: nextRoundNo,
          cycleNo: nextCycleNo,
          deck,
        });
        if (round) {
          settleIfHost(round, snap);
        }
        return;
      }

      setActiveRound(buildChinchiroRoundFromSnapshot(snap));
      await channelRef.current?.broadcast({
        type: "NEXT_ROUND_STARTED",
        roundNo: nextRoundNo,
        cycleNo: nextCycleNo,
      });
    },
    [settleIfHost],
  );

  const startGame = useCallback(async () => {
    try {
      await supabaseSessionRepository.updateSessionStatus(sessionId, "playing");
      const fresh = await refresh();
      if (fresh && fresh.session.settings.gameType === "blackjack") {
        await dealNewRoundAsHost(fresh, "blackjack");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ゲーム開始に失敗しました");
    }
  }, [sessionId, refresh, dealNewRoundAsHost]);

  const nextRound = useCallback(async () => {
    const currentSnap = snapshotRef.current;
    if (!currentSnap || currentSnap.participants.length === 0) return;
    try {
      await dealNewRoundAsHost(currentSnap, currentSnap.session.settings.gameType);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "次局の開始に失敗しました");
    }
  }, [dealNewRoundAsHost]);

  const switchGame = useCallback(
    async (gameType: GameType) => {
      const currentSnap = snapshotRef.current;
      if (!currentSnap || !isHostRef.current) return;
      try {
        await supabaseSessionRepository.updateSessionGameType(
          sessionId,
          currentSnap.session.settings,
          gameType,
        );
        await channelRef.current?.broadcast({
          type: "GAME_CHANGED",
          gameType,
        });
        const fresh = await refresh();
        if (fresh && fresh.session.status === "playing") {
          await dealNewRoundAsHost(fresh, gameType);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "ゲーム切り替えに失敗しました");
      }
    },
    [sessionId, refresh, dealNewRoundAsHost],
  );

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

  const submitBlackjackAction = useCallback(
    (action: BlackjackAction) => {
      if (!selfParticipant) return;
      applySyncedBlackjackAction(action, selfParticipant.id);
      void channelRef.current
        ?.broadcast({
          type: "BLACKJACK_ACTION",
          actorParticipantId: selfParticipant.id,
          action,
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "アクションの送信に失敗しました");
        });
    },
    [selfParticipant, applySyncedBlackjackAction],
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
    currentGameType,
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
    switchGame,
    submitMyRoll,
    submitBlackjackAction,
    addChips,
    finishGame,
  };
}
