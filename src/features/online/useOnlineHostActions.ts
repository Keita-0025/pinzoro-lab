import { type MutableRefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { getActiveRoundParentId, isActiveRoundSettled } from "@/domain/games/activeRound";
import { createStandardDeck, shuffleDeck } from "@/domain/games/blackjack/cards";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import {
  prunePendingBlackjackActions,
  type QueuedBlackjackAction,
} from "@/domain/session/onlineBlackjackQueue";
import {
  createTrackedRoundFromOnlineLineup,
  type PendingOnlineRoundStart,
  resolveOnlinePlanCycleNo,
} from "@/domain/session/onlineRoundSync";
import type { GameType } from "@/domain/session/session";
import {
  broadcastDealtRound,
  buildActiveRoundLineup,
  isStillCurrentSettledRound,
  needsSettlementFlushBeforeSwitch,
  shouldPreserveActiveChinchiroRound,
} from "@/features/online/onlineRoomHelpers";
import { formatBlockMessage, planSnapshotNextRound } from "@/features/online/onlineRoomViewState";
import {
  type RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import type { ActiveRoundLineup } from "@/infrastructure/db/sessionSettings.schema";
import type { RoomChannel } from "@/infrastructure/realtime/roomChannel";

interface UseOnlineHostActionsInput {
  readonly sessionId: string;
  readonly isHostRef: MutableRefObject<boolean>;
  readonly channelRef: MutableRefObject<RoomChannel | null>;
  readonly snapshotRef: MutableRefObject<RoomSnapshot | null>;
  readonly trackedRoundRef: MutableRefObject<TrackedActiveRound | null>;
  readonly pendingStartRef: MutableRefObject<PendingOnlineRoundStart | null>;
  readonly pendingBlackjackActionsRef: MutableRefObject<readonly QueuedBlackjackAction[]>;
  readonly settleIfHostRef: MutableRefObject<
    (tracked: TrackedActiveRound, snap: RoomSnapshot) => void
  >;
  readonly refresh: () => Promise<RoomSnapshot | null>;
  readonly updateSnapshot: (nextSnapshot: RoomSnapshot | null) => void;
  readonly updateTrackedRound: (nextRound: TrackedActiveRound | null) => void;
  readonly setLastEventText: (text: string) => void;
  readonly setError: (message: string | null) => void;
}

export function useOnlineHostActions(input: UseOnlineHostActionsInput) {
  const {
    sessionId,
    isHostRef,
    channelRef,
    snapshotRef,
    trackedRoundRef,
    pendingStartRef,
    pendingBlackjackActionsRef,
    settleIfHostRef,
    refresh,
    updateSnapshot,
    updateTrackedRound,
    setLastEventText,
    setError,
  } = input;

  const [isSettling, setIsSettling] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const hostMutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeHostMutationsRef = useRef(0);
  const settlingRoundNoRef = useRef<number | null>(null);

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
      activeHostMutationsRef.current += 1;
      setIsMutating(true);
      try {
        await enqueueHostMutation(async () => {
          try {
            await task();
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : fallbackMessage);
          }
        });
      } finally {
        activeHostMutationsRef.current -= 1;
        if (activeHostMutationsRef.current === 0) {
          setIsMutating(false);
        }
      }
    },
    [enqueueHostMutation, setError],
  );

  const refreshUntilSettledSynced = useCallback(
    async (targetRoundNo: number): Promise<RoomSnapshot | null> => {
      const refreshed = await refresh();
      if (
        refreshed &&
        refreshed.roundCount >= targetRoundNo &&
        refreshed.session.settings.pendingSettlement == null
      ) {
        return refreshed;
      }
      return refresh();
    },
    [refresh],
  );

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
      await refreshUntilSettledSynced(tracked.roundNo);
    },
    [channelRef, refreshUntilSettledSynced, sessionId],
  );

  const resumePendingSettlementIfNeeded = useCallback(
    async (snap: RoomSnapshot): Promise<RoomSnapshot | null> => {
      const pending = snap.session.settings.pendingSettlement;
      if (!pending) return snap;
      settlingRoundNoRef.current = pending.roundNo;
      setIsSettling(true);
      try {
        await supabaseSessionRepository.recordOnlineRound({
          sessionId,
          gameType: pending.gameType,
          cycleNo: pending.cycleNo,
          roundNo: pending.roundNo,
          parentParticipantId: pending.parentParticipantId,
          chipDeltas: pending.chipDeltas,
          participants: snap.participants,
        });
        await channelRef.current?.broadcast({
          type: "ROUND_SETTLED",
          roundNo: pending.roundNo,
          cycleNo: pending.cycleNo,
          chipDeltas: pending.chipDeltas,
        });
        const finalSnap = await refreshUntilSettledSynced(pending.roundNo);
        return finalSnap &&
          finalSnap.roundCount >= pending.roundNo &&
          finalSnap.session.settings.pendingSettlement == null
          ? finalSnap
          : null;
      } finally {
        if (settlingRoundNoRef.current === pending.roundNo) settlingRoundNoRef.current = null;
        setIsSettling(false);
      }
    },
    [channelRef, refreshUntilSettledSynced, sessionId],
  );

  const runSettleAsHost = useCallback(
    async (tracked: TrackedActiveRound, fallbackSnap: RoomSnapshot) => {
      const currentSnap = snapshotRef.current ?? fallbackSnap;
      const currentTracked = trackedRoundRef.current;
      try {
        if (isStillCurrentSettledRound(tracked, currentTracked, currentSnap)) {
          await persistAndBroadcastSettlement(tracked, currentSnap);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
      } finally {
        if (settlingRoundNoRef.current === tracked.roundNo) settlingRoundNoRef.current = null;
        setIsSettling(false);
      }
    },
    [persistAndBroadcastSettlement, setError, snapshotRef, trackedRoundRef],
  );

  const settleIfHost = useCallback(
    (tracked: TrackedActiveRound, currentSnap: RoomSnapshot) => {
      if (
        !isActiveRoundSettled(tracked.round) ||
        !isHostRef.current ||
        currentSnap.roundCount >= tracked.roundNo ||
        settlingRoundNoRef.current === tracked.roundNo
      ) {
        return;
      }
      settlingRoundNoRef.current = tracked.roundNo;
      setIsSettling(true);
      void enqueueHostMutation(() => runSettleAsHost(tracked, currentSnap));
    },
    [enqueueHostMutation, isHostRef, runSettleAsHost],
  );

  useLayoutEffect(() => {
    settleIfHostRef.current = settleIfHost;
  }, [settleIfHost, settleIfHostRef]);

  const publishDealtRoundAsHost = useCallback(
    async (nextSnap: RoomSnapshot, lineup: ActiveRoundLineup) => {
      updateSnapshot(nextSnap);
      pendingStartRef.current = null;
      pendingBlackjackActionsRef.current = prunePendingBlackjackActions(
        pendingBlackjackActionsRef.current,
        nextSnap.roundCount,
      );

      const deck = lineup.gameType === "blackjack" ? shuffleDeck(createStandardDeck()) : undefined;
      const nextTracked = shouldPreserveActiveChinchiroRound(trackedRoundRef.current, lineup)
        ? trackedRoundRef.current
        : createTrackedRoundFromOnlineLineup({
            lineup,
            maxRolls: nextSnap.session.settings.maxRolls,
            deck,
          });
      if (!nextTracked) return;
      updateTrackedRound(nextTracked);

      await broadcastDealtRound(channelRef.current, lineup, deck);
      if (lineup.gameType === "blackjack" && deck && isActiveRoundSettled(nextTracked.round)) {
        settlingRoundNoRef.current = nextTracked.roundNo;
        setIsSettling(true);
        await runSettleAsHost(nextTracked, nextSnap);
      }
    },
    [
      channelRef,
      pendingBlackjackActionsRef,
      pendingStartRef,
      runSettleAsHost,
      trackedRoundRef,
      updateSnapshot,
      updateTrackedRound,
    ],
  );

  const runDealNewRoundAsHost = useCallback(
    async (snap: RoomSnapshot, gameType: GameType) => {
      if (snap.session.status !== "playing" || snap.session.settings.pendingSettlement != null) {
        return;
      }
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

      const lineup = buildActiveRoundLineup(snap, gameType, plan.lineup);
      const updatedSession = await supabaseSessionRepository.updateSessionActiveLineup(
        sessionId,
        snap.session.settings,
        lineup,
      );
      await publishDealtRoundAsHost({ ...snap, session: updatedSession }, lineup);
    },
    [
      pendingStartRef,
      publishDealtRoundAsHost,
      sessionId,
      setLastEventText,
      updateSnapshot,
      updateTrackedRound,
    ],
  );

  const startGame = useCallback(
    () =>
      runHostMutation(async () => {
        if (!isHostRef.current) return;
        const freshBeforeStart = (await refresh()) ?? snapshotRef.current;
        if (freshBeforeStart?.session.status !== "waiting" || trackedRoundRef.current !== null) {
          return;
        }
        const plan = planSnapshotNextRound(freshBeforeStart);
        if (plan.status === "blocked") {
          setError(formatBlockMessage(plan, "start"));
          return;
        }
        const lineup = buildActiveRoundLineup(
          freshBeforeStart,
          freshBeforeStart.session.settings.gameType,
          plan.lineup,
        );
        const updatedSession = await supabaseSessionRepository.startOnlineSessionWithLineup(
          sessionId,
          freshBeforeStart.session.settings,
          lineup,
        );
        await publishDealtRoundAsHost({ ...freshBeforeStart, session: updatedSession }, lineup);
      }, "ゲーム開始に失敗しました"),
    [
      isHostRef,
      publishDealtRoundAsHost,
      refresh,
      runHostMutation,
      sessionId,
      setError,
      snapshotRef,
      trackedRoundRef,
    ],
  );

  const ensureSettledPersistedAsHost = useCallback(
    async (
      currentTracked: TrackedActiveRound | null,
      currentSnap: RoomSnapshot,
    ): Promise<RoomSnapshot | null> => {
      let snap: RoomSnapshot | null = currentSnap;
      if (snap.session.settings.pendingSettlement != null) {
        snap = await resumePendingSettlementIfNeeded(snap);
        if (!snap || snap.session.settings.pendingSettlement != null) return null;
      }

      if (
        currentTracked &&
        isActiveRoundSettled(currentTracked.round) &&
        snap.roundCount < currentTracked.roundNo
      ) {
        settlingRoundNoRef.current = currentTracked.roundNo;
        setIsSettling(true);
        await runSettleAsHost(currentTracked, snap);
        const afterSettle = snapshotRef.current;
        return afterSettle &&
          afterSettle.roundCount >= currentTracked.roundNo &&
          afterSettle.session.settings.pendingSettlement == null
          ? afterSettle
          : null;
      }
      return snap.session.settings.pendingSettlement == null ? snap : null;
    },
    [resumePendingSettlementIfNeeded, runSettleAsHost, snapshotRef],
  );

  const flushSettlementBeforeSwitch = useCallback(
    async (currentSnap: RoomSnapshot): Promise<RoomSnapshot | null> => {
      const currentTracked = trackedRoundRef.current;
      const { hasUnpersistedSettled, hasPendingSettlement } = needsSettlementFlushBeforeSwitch(
        currentTracked,
        currentSnap,
      );
      if (!hasUnpersistedSettled && !hasPendingSettlement) {
        return currentSnap;
      }
      const settledSnap = await ensureSettledPersistedAsHost(
        hasUnpersistedSettled ? currentTracked : null,
        currentSnap,
      );
      if (
        !settledSnap ||
        settledSnap.session.settings.pendingSettlement != null ||
        settledSnap.session.status === "finished"
      ) {
        return null;
      }
      return settledSnap;
    },
    [ensureSettledPersistedAsHost, trackedRoundRef],
  );

  const executeNextRound = useCallback(
    async (clickedRoundNo: number | null) => {
      if (!isHostRef.current) return;
      const currentTracked = trackedRoundRef.current;
      if (currentTracked && !isActiveRoundSettled(currentTracked.round)) return;
      if ((currentTracked?.roundNo ?? null) !== clickedRoundNo) return;

      const currentSnap = (await refresh()) ?? snapshotRef.current;
      if (currentSnap?.session.status !== "playing") return;
      const persistedSnap = await ensureSettledPersistedAsHost(currentTracked, currentSnap);
      if (!persistedSnap || persistedSnap.session.settings.pendingSettlement != null) return;
      await runDealNewRoundAsHost(persistedSnap, persistedSnap.session.settings.gameType);
    },
    [
      ensureSettledPersistedAsHost,
      isHostRef,
      refresh,
      runDealNewRoundAsHost,
      snapshotRef,
      trackedRoundRef,
    ],
  );

  const nextRound = useCallback(() => {
    const clickedRoundNo = trackedRoundRef.current?.roundNo ?? null;
    return runHostMutation(() => executeNextRound(clickedRoundNo), "次局の開始に失敗しました");
  }, [executeNextRound, runHostMutation, trackedRoundRef]);

  const switchGame = useCallback(
    (gameType: GameType) =>
      runHostMutation(async () => {
        const currentSnap = snapshotRef.current;
        if (!currentSnap || !isHostRef.current || currentSnap.session.status === "finished") return;

        const targetSnap = await flushSettlementBeforeSwitch(currentSnap);
        if (!targetSnap) return;

        pendingStartRef.current = null;
        pendingBlackjackActionsRef.current = [];
        updateTrackedRound(null);

        try {
          await supabaseSessionRepository.updateSessionGameType(
            sessionId,
            targetSnap.session.settings,
            gameType,
          );
        } catch (err: unknown) {
          void refresh();
          throw err;
        }
        await channelRef.current?.broadcast({ type: "GAME_CHANGED", gameType });
        const fresh = await refresh();
        if (fresh?.session.status === "playing") await runDealNewRoundAsHost(fresh, gameType);
      }, "ゲーム切り替えに失敗しました"),
    [
      channelRef,
      flushSettlementBeforeSwitch,
      isHostRef,
      pendingBlackjackActionsRef,
      pendingStartRef,
      refresh,
      runDealNewRoundAsHost,
      runHostMutation,
      sessionId,
      snapshotRef,
      updateTrackedRound,
    ],
  );

  const addChips = useCallback(
    (participantId: string, amount: number) =>
      runHostMutation(async () => {
        if (!isHostRef.current || snapshotRef.current?.session.status !== "playing") return;
        await supabaseSessionRepository.addChipsToParticipant({ participantId, amount });
        await channelRef.current?.broadcast({ type: "CHIPS_ADDED", participantId, amount });
        await refresh();
      }, "チップ追加に失敗しました"),
    [channelRef, isHostRef, refresh, runHostMutation, snapshotRef],
  );

  const finishGame = useCallback(
    () =>
      runHostMutation(async () => {
        if (!isHostRef.current || snapshotRef.current?.session.status === "finished") return;
        pendingStartRef.current = null;
        pendingBlackjackActionsRef.current = [];
        updateTrackedRound(null);
        await supabaseSessionRepository.updateSessionStatus(sessionId, "finished");
        await refresh();
      }, "セッション終了に失敗しました"),
    [
      isHostRef,
      pendingBlackjackActionsRef,
      pendingStartRef,
      refresh,
      runHostMutation,
      sessionId,
      snapshotRef,
      updateTrackedRound,
    ],
  );

  return {
    isSettling,
    isMutating,
    settleIfHost,
    startGame,
    nextRound,
    switchGame,
    addChips,
    finishGame,
  };
}
