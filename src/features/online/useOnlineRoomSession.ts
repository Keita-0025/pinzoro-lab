import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type ActiveRound,
  getActiveRoundParentId,
  getActiveRoundTurnPlayerId,
  isActiveRoundSettled,
} from "@/domain/games/activeRound";
import { createStandardDeck, shuffleDeck } from "@/domain/games/blackjack/cards";
import type { BlackjackAction, BlackjackActionAttempt } from "@/domain/games/blackjack/roundState";
import { getGameCatalogEntry } from "@/domain/games/catalog.data";
import {
  resolveSubmittedRollAttempt,
  type TrackedActiveRound,
} from "@/domain/games/chinchiro/onlineRollSync";
import {
  applyVerifiedRollToRound,
  type ChinchiroRollAttempt,
  formatChinchiroRollAttemptKey,
} from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import {
  applyOnlineBlackjackActionEvent,
  createTrackedRoundFromOnlineLineup,
  type PendingOnlineRoundStart,
  reconcileTrackedRoundWithSnapshot,
  resolveOnlinePlanCycleNo,
  resolvePendingOnlineRoundStart,
  resolveSubmittedBlackjackAttempt,
} from "@/domain/session/onlineRoundSync";
import {
  type ParticipantTableStatus,
  planNextRound,
  type RoundLineup,
  type RoundPlanResult,
  resolveParticipantTableStatus,
} from "@/domain/session/participation";
import type { GameType } from "@/domain/session/session";
import { useAuth } from "@/features/auth/AuthContext";
import type { ParticipantRecord, RoomEvent } from "@/infrastructure/db/mappers";
import {
  type RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import type { ActiveRoundLineup } from "@/infrastructure/db/sessionSettings.schema";
import { type RoomChannel, subscribeOnlineRoom } from "@/infrastructure/realtime/roomChannel";

export type OnlineRoundBlock = Extract<RoundPlanResult, { readonly status: "blocked" }>;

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
  readonly roundBlock: OnlineRoundBlock | null;
  readonly selfTableStatus: ParticipantTableStatus | null;
  readonly activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null;
  readonly shortageParticipantIds: readonly string[];
  startGame(): Promise<void>;
  nextRound(): Promise<void>;
  switchGame(gameType: GameType): Promise<void>;
  submitMyRoll(dice: DiceRoll, attemptKey?: string): boolean;
  submitBlackjackAction(action: BlackjackAction): boolean;
  addChips(participantId: string, amount: number): Promise<void>;
  finishGame(): Promise<void>;
}

function formatBlockMessage(plan: OnlineRoundBlock, context: "start" | "idle"): string {
  if (plan.reason === "insufficient_players") {
    return context === "start"
      ? "チップを持つ参加者が2名以上揃うと開始できます"
      : "参加可能メンバーが2名未満のため待機中（チップ補充で再開できます）";
  }
  return context === "start"
    ? `基本ベット（${plan.requiredBet}）以上のチップを持つ子が揃うと開始できます`
    : `基本ベット（${plan.requiredBet}）未満のメンバーがいるため待機中`;
}

function planSnapshotNextRound(snap: RoomSnapshot): RoundPlanResult {
  return planNextRound({
    participants: snap.participants,
    lastRound: snap.lastRound,
    betMode: "fixed",
    baseBet: snap.session.settings.baseBet,
  });
}

function toSnapshotSyncFields(snap: RoomSnapshot) {
  return {
    sessionStatus: snap.session.status,
    gameType: snap.session.settings.gameType,
    roundCount: snap.roundCount,
    baseBet: snap.session.settings.baseBet,
    maxRolls: snap.session.settings.maxRolls,
    participants: snap.participants,
    lastRound: snap.lastRound,
    persistedLineup: snap.session.settings.activeRoundLineup,
  };
}

function resolveRollAttemptKey(
  trackedRound: TrackedActiveRound | null,
  activePlayerId: string | null,
): string | undefined {
  if (
    trackedRound?.round.gameType !== "chinchiro" ||
    trackedRound.round.state.phase === "SETTLED" ||
    activePlayerId === null
  ) {
    return undefined;
  }
  return formatChinchiroRollAttemptKey({
    roundNo: trackedRound.roundNo,
    actorParticipantId: activePlayerId,
    rollIndex: trackedRound.round.state.rollsUsed,
  });
}

function deriveRoomViewState(
  snapshot: RoomSnapshot | null,
  trackedRound: TrackedActiveRound | null,
  userId: string | undefined,
) {
  const activeRound = trackedRound?.round ?? null;
  const isSettled = activeRound ? isActiveRoundSettled(activeRound) : false;
  const activePlayerId = activeRound ? getActiveRoundTurnPlayerId(activeRound) : null;
  const selfParticipant = userId
    ? snapshot?.participants.find((p) => p.userId === userId)
    : undefined;
  const nextRoundPlan = snapshot ? planSnapshotNextRound(snapshot) : null;
  const roundBlock = nextRoundPlan?.status === "blocked" ? nextRoundPlan : null;
  const shortageParticipantIds: readonly string[] =
    roundBlock?.reason === "fixed_bet_shortage" ? roundBlock.shortageParticipantIds : [];
  const activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null =
    activeRound && !isSettled
      ? { parentId: activeRound.state.parentId, childIds: activeRound.state.childIds }
      : null;

  return {
    activeRound,
    currentGameType: (activeRound?.gameType ??
      snapshot?.session.settings.gameType ??
      "chinchiro") as GameType,
    selfParticipant,
    isSettled,
    activePlayerId,
    isMyTurn: Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled),
    activePlayer: snapshot?.participants.find((p) => p.id === activePlayerId),
    rollAttemptKey: resolveRollAttemptKey(trackedRound, activePlayerId),
    roundBlock,
    shortageParticipantIds,
    activeLineup,
    selfTableStatus: selfParticipant
      ? resolveParticipantTableStatus({
          participant: selfParticipant,
          activeLineup,
          fixedBetShortageIds: shortageParticipantIds,
        })
      : null,
    cycleNo:
      trackedRound?.cycleNo ??
      resolveOnlinePlanCycleNo(nextRoundPlan, snapshot?.lastRound?.cycleNo ?? 1),
  };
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
  const pendingStartRef = useRef<PendingOnlineRoundStart | null>(null);
  const hostMutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const settlingRoundNoRef = useRef<number | null>(null);
  const isHostRef = useRef(false);

  const isHost = Boolean(user && snapshot && user.id === snapshot.session.hostUserId);

  useLayoutEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  const enqueueHostMutation = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    const run = hostMutationQueueRef.current.then(task, task);
    hostMutationQueueRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  const runHostMutation = useCallback(
    async (task: () => Promise<void>, fallbackMessage: string) => {
      await enqueueHostMutation(async () => {
        try {
          await task();
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : fallbackMessage);
        }
      });
    },
    [enqueueHostMutation],
  );

  const updateSnapshot = useCallback((nextSnapshot: RoomSnapshot | null) => {
    snapshotRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
  }, []);

  const updateTrackedRound = useCallback((nextRound: TrackedActiveRound | null) => {
    trackedRoundRef.current = nextRound;
    setTrackedRound(nextRound);
  }, []);

  const commitLoadedSnapshot = useCallback(
    (next: RoomSnapshot): RoomSnapshot => {
      updateSnapshot(next);
      const syncFields = toSnapshotSyncFields(next);
      const reconciled = reconcileTrackedRoundWithSnapshot(trackedRoundRef.current, syncFields);
      const pending = pendingStartRef.current;
      let nextTracked = reconciled;
      if (pending) {
        const { resolved, consumed } = resolvePendingOnlineRoundStart({ ...syncFields, pending });
        if (consumed) pendingStartRef.current = null;
        if (resolved) nextTracked = resolved;
      }
      updateTrackedRound(nextTracked);
      setError(null);
      return next;
    },
    [updateSnapshot, updateTrackedRound],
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

  const persistAndBroadcastSettlement = useCallback(
    async (tracked: TrackedActiveRound, currentSnap: RoomSnapshot) => {
      const nextCycleNo =
        tracked.cycleNo ??
        resolveOnlinePlanCycleNo(
          planSnapshotNextRound(currentSnap),
          currentSnap.lastRound?.cycleNo ?? 1,
        );
      await supabaseSessionRepository.recordOnlineRound({
        sessionId,
        gameType: tracked.round.gameType,
        cycleNo: nextCycleNo,
        roundNo: tracked.roundNo,
        parentParticipantId: getActiveRoundParentId(tracked.round),
        chipDeltas: tracked.round.state.chipDeltas,
        participants: currentSnap.participants,
      });
      await channelRef.current?.broadcast({
        type: "ROUND_SETTLED",
        roundNo: tracked.roundNo,
        cycleNo: nextCycleNo,
        chipDeltas: tracked.round.state.chipDeltas,
      });
      const refreshed = await refresh();
      if (!refreshed || refreshed.roundCount < tracked.roundNo) await refresh();
    },
    [refresh, sessionId],
  );

  const runSettleAsHost = useCallback(
    async (tracked: TrackedActiveRound, fallbackSnap: RoomSnapshot) => {
      const currentSnap = snapshotRef.current ?? fallbackSnap;
      try {
        if (currentSnap.roundCount < tracked.roundNo) {
          await persistAndBroadcastSettlement(tracked, currentSnap);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
      } finally {
        if (settlingRoundNoRef.current === tracked.roundNo) settlingRoundNoRef.current = null;
        setIsSettling(false);
      }
    },
    [persistAndBroadcastSettlement],
  );

  const settleIfHost = useCallback(
    (tracked: TrackedActiveRound, currentSnap: RoomSnapshot) => {
      if (
        !isActiveRoundSettled(tracked.round) ||
        !isHostRef.current ||
        settlingRoundNoRef.current === tracked.roundNo
      ) {
        return;
      }
      settlingRoundNoRef.current = tracked.roundNo;
      setIsSettling(true);
      void enqueueHostMutation(() => runSettleAsHost(tracked, currentSnap));
    },
    [enqueueHostMutation, runSettleAsHost],
  );

  const applySyncedRoll = useCallback(
    (dice: DiceRoll, attempt: ChinchiroRollAttempt): boolean => {
      const currentTracked = trackedRoundRef.current;
      const currentSnap = snapshotRef.current;
      if (!currentSnap || currentTracked?.round.gameType !== "chinchiro") return false;

      const verified = applyVerifiedRollToRound(
        currentTracked.round.state,
        dice,
        attempt,
        currentTracked.roundNo,
      );
      if (!verified.accepted) return false;

      const nextTracked: TrackedActiveRound = {
        roundNo: currentTracked.roundNo,
        ...(currentTracked.cycleNo !== undefined ? { cycleNo: currentTracked.cycleNo } : {}),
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
    (action: BlackjackAction, attempt: BlackjackActionAttempt): boolean => {
      const currentSnap = snapshotRef.current;
      if (!currentSnap) return false;
      const verified = applyOnlineBlackjackActionEvent(trackedRoundRef.current, action, attempt);
      if (!verified.accepted) return false;

      updateTrackedRound(verified.trackedRound);
      const actor = currentSnap.participants.find((p) => p.id === attempt.actorParticipantId);
      setLastEventText(
        `${actor?.displayName ?? "プレイヤー"} が ${action === "HIT" ? "ヒット" : "スタンド"}`,
      );
      settleIfHost(verified.trackedRound, currentSnap);
      return true;
    },
    [settleIfHost, updateTrackedRound],
  );

  const handleRoundStartEvent = useCallback(
    (event: PendingOnlineRoundStart) => {
      setLastEventText(
        event.type === "BLACKJACK_ROUND_STARTED"
          ? `${event.cycleNo}周目・${event.roundNo}局目 ブラックジャック配札完了！`
          : `${event.cycleNo}周目・${event.roundNo}局目 スタート！`,
      );
      pendingStartRef.current = event;
      const currentSnap = snapshotRef.current;
      if (currentSnap) {
        const { resolved, consumed } = resolvePendingOnlineRoundStart({
          ...toSnapshotSyncFields(currentSnap),
          pending: event,
        });
        if (consumed) pendingStartRef.current = null;
        if (resolved) {
          updateTrackedRound(resolved);
          return;
        }
      }
      if (event.type === "NEXT_ROUND_STARTED") updateTrackedRound(null);
      void refresh();
    },
    [refresh, updateTrackedRound],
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
            applySyncedBlackjackAction(event.action, {
              actorParticipantId: event.actorParticipantId,
              roundNo: event.roundNo,
              actionIndex: event.actionIndex,
            });
            return;
          case "BLACKJACK_ROUND_STARTED":
          case "NEXT_ROUND_STARTED":
            handleRoundStartEvent(event);
            return;
          case "GAME_CHANGED":
            setLastEventText(
              `ゲームを「${getGameCatalogEntry(event.gameType).shortLabel}」に切り替えました`,
            );
            pendingStartRef.current = null;
            updateTrackedRound(null);
            void refresh();
            return;
          case "ROUND_SETTLED":
            setLastEventText(`${event.cycleNo}周目・${event.roundNo}局目が精算されました`);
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
    handleRoundStartEvent,
    updateTrackedRound,
  ]);

  const view = deriveRoomViewState(snapshot, trackedRound, user?.id);

  const runDealNewRoundAsHost = useCallback(
    async (snap: RoomSnapshot, gameType: GameType) => {
      const plan = planSnapshotNextRound(snap);
      if (plan.status === "blocked") {
        const updatedSession = await supabaseSessionRepository.updateSessionActiveLineup(
          sessionId,
          snap.session.settings,
          null,
        );
        updateSnapshot({ ...snap, session: updatedSession });
        pendingStartRef.current = null;
        updateTrackedRound(null);
        setLastEventText(formatBlockMessage(plan, "idle"));
        return;
      }

      const lineup: ActiveRoundLineup = {
        roundNo: snap.roundCount + 1,
        cycleNo: plan.lineup.cycleNo,
        gameType,
        parentId: plan.lineup.parentId,
        childIds: [...plan.lineup.childIds],
        baseBet: snap.session.settings.baseBet,
      };
      const updatedSession = await supabaseSessionRepository.updateSessionActiveLineup(
        sessionId,
        snap.session.settings,
        lineup,
      );
      const nextSnap: RoomSnapshot = { ...snap, session: updatedSession };
      updateSnapshot(nextSnap);
      pendingStartRef.current = null;

      const deck = gameType === "blackjack" ? shuffleDeck(createStandardDeck()) : undefined;
      const nextTracked = createTrackedRoundFromOnlineLineup({
        lineup,
        maxRolls: nextSnap.session.settings.maxRolls,
        deck,
      });
      updateTrackedRound(nextTracked);

      const lineupPayload = {
        roundNo: lineup.roundNo,
        cycleNo: lineup.cycleNo,
        parentId: lineup.parentId,
        childIds: [...lineup.childIds],
        baseBet: lineup.baseBet,
      };
      if (gameType === "blackjack" && deck) {
        await channelRef.current?.broadcast({
          type: "BLACKJACK_ROUND_STARTED",
          ...lineupPayload,
          deck,
        });
        if (isActiveRoundSettled(nextTracked.round)) {
          settlingRoundNoRef.current = nextTracked.roundNo;
          setIsSettling(true);
          await runSettleAsHost(nextTracked, nextSnap);
        }
        return;
      }

      await channelRef.current?.broadcast({ type: "NEXT_ROUND_STARTED", ...lineupPayload });
    },
    [runSettleAsHost, sessionId, updateSnapshot, updateTrackedRound],
  );

  const startGame = useCallback(
    () =>
      runHostMutation(async () => {
        const freshBeforeStart = (await refresh()) ?? snapshotRef.current;
        if (!freshBeforeStart) return;
        const plan = planSnapshotNextRound(freshBeforeStart);
        if (plan.status === "blocked") {
          setError(formatBlockMessage(plan, "start"));
          return;
        }
        await supabaseSessionRepository.updateSessionStatus(sessionId, "playing");
        const fresh = await refresh();
        if (fresh) await runDealNewRoundAsHost(fresh, fresh.session.settings.gameType);
      }, "ゲーム開始に失敗しました"),
    [refresh, runDealNewRoundAsHost, runHostMutation, sessionId],
  );

  const nextRound = useCallback(
    () =>
      runHostMutation(async () => {
        if (!isHostRef.current) return;
        const currentTracked = trackedRoundRef.current;
        if (currentTracked && !isActiveRoundSettled(currentTracked.round)) return;
        const currentSnap = (await refresh()) ?? snapshotRef.current;
        if (!currentSnap) return;
        await runDealNewRoundAsHost(currentSnap, currentSnap.session.settings.gameType);
      }, "次局の開始に失敗しました"),
    [refresh, runDealNewRoundAsHost, runHostMutation],
  );

  const switchGame = useCallback(
    (gameType: GameType) =>
      runHostMutation(async () => {
        const currentSnap = snapshotRef.current;
        if (!currentSnap || !isHostRef.current) return;
        await supabaseSessionRepository.updateSessionGameType(
          sessionId,
          currentSnap.session.settings,
          gameType,
        );
        await channelRef.current?.broadcast({ type: "GAME_CHANGED", gameType });
        const fresh = await refresh();
        if (fresh?.session.status === "playing") await runDealNewRoundAsHost(fresh, gameType);
      }, "ゲーム切り替えに失敗しました"),
    [refresh, runDealNewRoundAsHost, runHostMutation, sessionId],
  );

  const broadcastFireAndForget = useCallback((event: RoomEvent, fallbackMessage: string) => {
    void channelRef.current?.broadcast(event).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : fallbackMessage);
    });
  }, []);

  const submitMyRoll = useCallback(
    (dice: DiceRoll, attemptKey?: string): boolean => {
      if (!view.selfParticipant) return false;
      const attempt = resolveSubmittedRollAttempt({
        selfParticipantId: view.selfParticipant.id,
        trackedRound: trackedRoundRef.current,
        attemptKey,
      });
      if (!attempt || !applySyncedRoll(dice, attempt)) return false;

      broadcastFireAndForget(
        {
          type: "ROLL_COMPLETED",
          actorParticipantId: attempt.actorParticipantId,
          roundNo: attempt.roundNo,
          rollIndex: attempt.rollIndex,
          dice: [dice[0], dice[1], dice[2]],
        },
        "出目の送信に失敗しました",
      );
      return true;
    },
    [view.selfParticipant, applySyncedRoll, broadcastFireAndForget],
  );

  const submitBlackjackAction = useCallback(
    (action: BlackjackAction): boolean => {
      if (!view.selfParticipant) return false;
      const attempt = resolveSubmittedBlackjackAttempt({
        selfParticipantId: view.selfParticipant.id,
        trackedRound: trackedRoundRef.current,
      });
      if (!attempt || !applySyncedBlackjackAction(action, attempt)) return false;

      broadcastFireAndForget(
        {
          type: "BLACKJACK_ACTION",
          actorParticipantId: attempt.actorParticipantId,
          action,
          roundNo: attempt.roundNo,
          actionIndex: attempt.actionIndex,
        },
        "アクションの送信に失敗しました",
      );
      return true;
    },
    [view.selfParticipant, applySyncedBlackjackAction, broadcastFireAndForget],
  );

  const addChips = useCallback(
    (participantId: string, amount: number) =>
      runHostMutation(async () => {
        if (!isHostRef.current) return;
        await supabaseSessionRepository.addChipsToParticipant({ participantId, amount });
        await channelRef.current?.broadcast({ type: "CHIPS_ADDED", participantId, amount });
        await refresh();
      }, "チップ追加に失敗しました"),
    [refresh, runHostMutation],
  );

  const finishGame = useCallback(
    () =>
      runHostMutation(async () => {
        await supabaseSessionRepository.updateSessionStatus(sessionId, "finished");
        await refresh();
      }, "セッション終了に失敗しました"),
    [refresh, runHostMutation, sessionId],
  );

  return {
    snapshot,
    ...view,
    lastEventText,
    error,
    isHost,
    isSettling,
    startGame,
    nextRound,
    switchGame,
    submitMyRoll,
    submitBlackjackAction,
    addChips,
    finishGame,
  };
}
