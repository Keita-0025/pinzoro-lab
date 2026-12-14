import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
import {
  resolveSubmittedRollAttempt,
  resolveTrackedRoundForSnapshot,
  type TrackedActiveRound,
} from "@/domain/games/chinchiro/onlineRollSync";
import {
  applyVerifiedRollToRound,
  type ChinchiroRollAttempt,
  createChinchiroRound,
  formatChinchiroRollAttemptKey,
} from "@/domain/games/chinchiro/roundState";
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
  readonly isSettling: boolean;
  readonly isMyTurn: boolean;
  readonly activePlayerId: string | null;
  readonly activePlayer: ParticipantRecord | undefined;
  readonly rollAttemptKey: string | undefined;
  readonly cycleNo: number;
  startGame(): Promise<void>;
  nextRound(): Promise<void>;
  switchGame(gameType: GameType): Promise<void>;
  submitMyRoll(dice: DiceRoll, attemptKey?: string): boolean;
  submitBlackjackAction(action: BlackjackAction): void;
  addChips(participantId: string, amount: number): Promise<void>;
  finishGame(): Promise<void>;
}

export function useOnlineRoomSession(sessionId: string): OnlineRoomSessionState {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [trackedRound, setTrackedRound] = useState<TrackedActiveRound | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const [lastEventText, setLastEventText] = useState<string>("ルーム待機中");
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RoomChannel | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const trackedRoundRef = useRef<TrackedActiveRound | null>(null);
  const refreshSeqRef = useRef(0);
  const latestRefreshRef = useRef<{
    readonly seq: number;
    readonly promise: Promise<RoomSnapshot | null>;
  } | null>(null);
  const pendingBlackjackDealRef = useRef<Extract<
    RoomEvent,
    { type: "BLACKJACK_ROUND_STARTED" }
  > | null>(null);
  const isSettlingRef = useRef(false);
  const isHostRef = useRef(false);

  const isHost = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);

  useLayoutEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  const updateSnapshot = useCallback((nextSnapshot: RoomSnapshot | null) => {
    snapshotRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
  }, []);

  const updateTrackedRound = useCallback((nextRound: TrackedActiveRound | null) => {
    trackedRoundRef.current = nextRound;
    setTrackedRound(nextRound);
  }, []);

  const applyPendingBlackjackDealIfMatched = useCallback(
    (snap: RoomSnapshot, currentTracked: TrackedActiveRound | null): TrackedActiveRound | null => {
      const pending = pendingBlackjackDealRef.current;
      if (!pending || snap.session.status !== "playing") return currentTracked;
      if (snap.roundCount >= pending.roundNo) {
        pendingBlackjackDealRef.current = null;
        return currentTracked;
      }
      if (snap.session.settings.gameType !== "blackjack") return currentTracked;
      if (snap.roundCount + 1 !== pending.roundNo) return currentTracked;
      const round = buildBlackjackRoundFromSnapshot(snap, pending.deck);
      pendingBlackjackDealRef.current = null;
      return round ? { roundNo: pending.roundNo, round } : currentTracked;
    },
    [],
  );

  const commitLoadedSnapshot = useCallback(
    (next: RoomSnapshot): RoomSnapshot => {
      updateSnapshot(next);
      const resolvedTracked = resolveTrackedRoundForSnapshot(
        trackedRoundRef.current,
        {
          sessionStatus: next.session.status,
          gameType: next.session.settings.gameType,
          roundCount: next.roundCount,
        },
        () => buildChinchiroRoundFromSnapshot(next),
      );
      updateTrackedRound(applyPendingBlackjackDealIfMatched(next, resolvedTracked));
      setError(null);
      return next;
    },
    [applyPendingBlackjackDealIfMatched, updateSnapshot, updateTrackedRound],
  );

  const awaitSupersededRefresh = useCallback((seq: number): Promise<RoomSnapshot | null> => {
    const latest = latestRefreshRef.current;
    return latest && latest.seq > seq ? latest.promise : Promise.resolve(snapshotRef.current);
  }, []);

  const refresh = useCallback(async (): Promise<RoomSnapshot | null> => {
    if (!sessionId) {
      setError("無効なルームIDです");
      return null;
    }
    const seq = refreshSeqRef.current + 1;
    refreshSeqRef.current = seq;
    const run = (async (): Promise<RoomSnapshot | null> => {
      try {
        const next = await supabaseSessionRepository.loadRoomSnapshot(sessionId);
        if (seq !== refreshSeqRef.current) return awaitSupersededRefresh(seq);
        return commitLoadedSnapshot(next);
      } catch (err: unknown) {
        if (seq !== refreshSeqRef.current) return awaitSupersededRefresh(seq);
        setError(err instanceof Error ? err.message : "ルーム情報の取得に失敗しました");
        return null;
      }
    })();
    latestRefreshRef.current = { seq, promise: run };
    return run;
  }, [awaitSupersededRefresh, commitLoadedSnapshot, sessionId]);

  const settleIfHost = useCallback(
    (tracked: TrackedActiveRound, currentSnap: RoomSnapshot) => {
      if (!isActiveRoundSettled(tracked.round) || !isHostRef.current || isSettlingRef.current) {
        return;
      }
      isSettlingRef.current = true;
      setIsSettling(true);
      const nextRoundNo = tracked.roundNo;
      const nextCycleNo =
        Math.floor(Math.max(0, nextRoundNo - 1) / currentSnap.participants.length) + 1;
      void supabaseSessionRepository
        .recordOnlineRound({
          sessionId,
          gameType: tracked.round.gameType,
          cycleNo: nextCycleNo,
          roundNo: nextRoundNo,
          parentParticipantId: getActiveRoundParentId(tracked.round),
          chipDeltas: tracked.round.state.chipDeltas,
          participants: currentSnap.participants,
        })
        .then(async () => {
          await channelRef.current?.broadcast({
            type: "ROUND_SETTLED",
            roundNo: nextRoundNo,
            cycleNo: nextCycleNo,
            chipDeltas: tracked.round.state.chipDeltas,
          });
          const refreshed = await refresh();
          if (!refreshed || refreshed.roundCount < nextRoundNo) {
            await refresh();
          }
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
        })
        .finally(() => {
          isSettlingRef.current = false;
          setIsSettling(false);
        });
    },
    [sessionId, refresh],
  );

  const applySyncedRoll = useCallback(
    (dice: DiceRoll, attempt: ChinchiroRollAttempt): boolean => {
      const currentTracked = trackedRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (!currentTracked || !currentSnap || currentTracked.round.gameType !== "chinchiro") {
        return false;
      }

      const verified = applyVerifiedRollToRound(
        currentTracked.round.state,
        dice,
        attempt,
        currentTracked.roundNo,
      );
      if (!verified.accepted) {
        return false;
      }

      const nextTracked: TrackedActiveRound = {
        roundNo: currentTracked.roundNo,
        round: { gameType: "chinchiro", state: verified.state },
      };
      updateTrackedRound(nextTracked);

      const actor = currentSnap.participants.find((p) => p.id === attempt.actorParticipantId);
      setLastEventText(`${actor?.displayName ?? "プレイヤー"} の出目：[${dice.join("・")}]`);

      settleIfHost(nextTracked, currentSnap);
      return true;
    },
    [settleIfHost, updateTrackedRound],
  );

  const applySyncedBlackjackAction = useCallback(
    (action: BlackjackAction, actorParticipantId: string) => {
      const currentTracked = trackedRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (
        !currentTracked ||
        !currentSnap ||
        currentTracked.round.gameType !== "blackjack" ||
        currentTracked.round.state.phase === "SETTLED"
      ) {
        return;
      }

      const nextState = applyBlackjackAction(currentTracked.round.state, action);
      const nextTracked: TrackedActiveRound = {
        roundNo: currentTracked.roundNo,
        round: { gameType: "blackjack", state: nextState },
      };
      updateTrackedRound(nextTracked);

      const actor = currentSnap.participants.find((p) => p.id === actorParticipantId);
      const actionLabel = action === "HIT" ? "ヒット" : "スタンド";
      setLastEventText(`${actor?.displayName ?? "プレイヤー"} が ${actionLabel}`);

      settleIfHost(nextTracked, currentSnap);
    },
    [settleIfHost, updateTrackedRound],
  );

  const handleBlackjackRoundStarted = useCallback(
    (event: Extract<RoomEvent, { type: "BLACKJACK_ROUND_STARTED" }>) => {
      setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目 ブラックジャック配札完了！`);
      pendingBlackjackDealRef.current = event;
      const currentSnap = snapshotRef.current;
      if (
        currentSnap &&
        currentSnap.session.settings.gameType === "blackjack" &&
        currentSnap.roundCount + 1 === event.roundNo
      ) {
        updateTrackedRound(
          applyPendingBlackjackDealIfMatched(currentSnap, trackedRoundRef.current),
        );
        return;
      }
      void refresh();
    },
    [applyPendingBlackjackDealIfMatched, refresh, updateTrackedRound],
  );

  useEffect(() => {
    void refresh();
    if (!sessionId) return;
    const channel = subscribeOnlineRoom(sessionId, {
      onEvent(event: RoomEvent) {
        switch (event.type) {
          case "ROLL_COMPLETED":
            applySyncedRoll(event.dice, {
              actorParticipantId: event.actorParticipantId,
              roundNo: event.roundNo,
              rollIndex: event.rollIndex,
            });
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
            if (event.gameType !== "blackjack") {
              pendingBlackjackDealRef.current = null;
            }
            updateTrackedRound(null);
            void refresh();
            return;
          }
          case "ROUND_SETTLED":
            setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目が精算されました`);
            void refresh();
            return;
          case "NEXT_ROUND_STARTED":
            setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目 スタート！`);
            updateTrackedRound(null);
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
    updateTrackedRound,
  ]);

  const activeRound = trackedRound?.round ?? null;
  const currentGameType: GameType =
    activeRound?.gameType ?? snapshot?.session.settings.gameType ?? "chinchiro";
  const selfParticipant = user
    ? snapshot?.participants.find((p) => p.userId === user.id)
    : undefined;
  const isSettled = activeRound ? isActiveRoundSettled(activeRound) : false;
  const activePlayerId = activeRound ? getActiveRoundTurnPlayerId(activeRound) : null;
  const isMyTurn = Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled);
  const activePlayer = snapshot?.participants.find((p) => p.id === activePlayerId);
  const rollAttemptKey =
    trackedRound &&
    trackedRound.round.gameType === "chinchiro" &&
    trackedRound.round.state.phase !== "SETTLED" &&
    activePlayerId !== null
      ? formatChinchiroRollAttemptKey({
          roundNo: trackedRound.roundNo,
          actorParticipantId: activePlayerId,
          rollIndex: trackedRound.round.state.rollsUsed,
        })
      : undefined;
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
        const nextTracked = round ? { roundNo: nextRoundNo, round } : null;
        updateTrackedRound(nextTracked);
        await channelRef.current?.broadcast({
          type: "BLACKJACK_ROUND_STARTED",
          roundNo: nextRoundNo,
          cycleNo: nextCycleNo,
          deck,
        });
        if (nextTracked) {
          settleIfHost(nextTracked, snap);
        }
        return;
      }

      const nextRound = buildChinchiroRoundFromSnapshot(snap);
      updateTrackedRound(nextRound ? { roundNo: nextRoundNo, round: nextRound } : null);
      await channelRef.current?.broadcast({
        type: "NEXT_ROUND_STARTED",
        roundNo: nextRoundNo,
        cycleNo: nextCycleNo,
      });
    },
    [settleIfHost, updateTrackedRound],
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
    if (!currentSnap || currentSnap.participants.length === 0 || isSettlingRef.current) return;
    try {
      await dealNewRoundAsHost(currentSnap, currentSnap.session.settings.gameType);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "次局の開始に失敗しました");
    }
  }, [dealNewRoundAsHost]);

  const switchGame = useCallback(
    async (gameType: GameType) => {
      const currentSnap = snapshotRef.current;
      if (!currentSnap || !isHostRef.current || isSettlingRef.current) return;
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
    (dice: DiceRoll, attemptKey?: string): boolean => {
      if (!selfParticipant) return false;
      const attempt = resolveSubmittedRollAttempt({
        selfParticipantId: selfParticipant.id,
        trackedRound: trackedRoundRef.current,
        attemptKey,
      });
      if (!attempt) return false;

      const applied = applySyncedRoll(dice, attempt);
      if (!applied) return false;

      void channelRef.current
        ?.broadcast({
          type: "ROLL_COMPLETED",
          actorParticipantId: attempt.actorParticipantId,
          roundNo: attempt.roundNo,
          rollIndex: attempt.rollIndex,
          dice: [dice[0], dice[1], dice[2]],
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "出目の送信に失敗しました");
        });
      return true;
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
    isSettling,
    isMyTurn,
    activePlayerId,
    activePlayer,
    rollAttemptKey,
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
