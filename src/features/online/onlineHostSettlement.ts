import { getActiveRoundParentId, isActiveRoundSettled } from "@/domain/games/activeRound";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { resolveOnlinePlanCycleNo } from "@/domain/session/onlineRoundSync";
import { isStillCurrentSettledRound } from "@/features/online/onlineRoomHelpers";
import { planSnapshotNextRound } from "@/features/online/onlineRoomViewState";
import type {
  RoomSnapshot,
  supabaseSessionRepository,
} from "@/infrastructure/db/sessionRepository";
import type { RoomChannel } from "@/infrastructure/realtime/roomChannel";

export interface ChinchiroHostSettlementInput {
  readonly targetRoundNo: number;
  readonly pendingSettlement?: {
    readonly sessionId: string;
    readonly roundNo: number;
    readonly cycleNo: number;
    readonly parentParticipantId: string;
    readonly chipDeltas: Readonly<Record<string, number>>;
  } | null;
}

export type ChinchiroHostSettlementAuthority = (
  input: ChinchiroHostSettlementInput,
) => Promise<{ readonly persisted: boolean; readonly message?: string }>;

export interface OnlineHostSettlementDeps {
  readonly sessionId: string;
  readonly channelRef: { readonly current: RoomChannel | null };
  readonly snapshotRef: { readonly current: RoomSnapshot | null };
  readonly trackedRoundRef: { readonly current: TrackedActiveRound | null };
  readonly settlingRoundNoRef: { current: number | null };
  readonly setIsSettling: (value: boolean) => void;
  readonly refresh: () => Promise<RoomSnapshot | null>;
  readonly setError: (message: string | null) => void;
  readonly repository: Pick<typeof supabaseSessionRepository, "recordOnlineRound">;
  readonly ensureChinchiroSettlementPersisted?: ChinchiroHostSettlementAuthority;
}

function isPersistedSettlementSnapshot(
  snap: RoomSnapshot | null,
  roundNo: number,
): snap is RoomSnapshot {
  return (
    snap !== null && snap.roundCount >= roundNo && snap.session.settings.pendingSettlement == null
  );
}

export function createOnlineHostSettlementCoordinator(deps: OnlineHostSettlementDeps) {
  const refreshUntilSettledSynced = async (targetRoundNo: number): Promise<RoomSnapshot | null> => {
    const refreshed = await deps.refresh();
    if (isPersistedSettlementSnapshot(refreshed, targetRoundNo)) return refreshed;
    return deps.refresh();
  };

  const withSettlingLock = async <T>(roundNo: number, task: () => Promise<T>): Promise<T> => {
    deps.settlingRoundNoRef.current = roundNo;
    deps.setIsSettling(true);
    try {
      return await task();
    } finally {
      if (deps.settlingRoundNoRef.current === roundNo) {
        deps.settlingRoundNoRef.current = null;
      }
      deps.setIsSettling(false);
    }
  };

  const persistAndBroadcastSettlement = async (
    tracked: TrackedActiveRound,
    currentSnap: RoomSnapshot,
  ) => {
    const nextCycleNo =
      tracked.cycleNo ??
      resolveOnlinePlanCycleNo(
        planSnapshotNextRound(currentSnap),
        currentSnap.lastRound?.cycleNo ?? 1,
      );
    await deps.repository.recordOnlineRound({
      sessionId: deps.sessionId,
      gameType: tracked.round.gameType,
      cycleNo: nextCycleNo,
      roundNo: tracked.roundNo,
      parentParticipantId: getActiveRoundParentId(tracked.round),
      chipDeltas: tracked.round.state.chipDeltas,
      participants: currentSnap.participants,
    });
    await deps.channelRef.current?.broadcast({
      type: "ROUND_SETTLED",
      roundNo: tracked.roundNo,
      cycleNo: nextCycleNo,
      chipDeltas: tracked.round.state.chipDeltas,
    });
    await refreshUntilSettledSynced(tracked.roundNo);
  };

  const delegateChinchiroSettlement = async (
    input: ChinchiroHostSettlementInput,
  ): Promise<{ readonly persisted: boolean; readonly message?: string }> => {
    const authority = deps.ensureChinchiroSettlementPersisted;
    if (!authority) return { persisted: false };
    return withSettlingLock(input.targetRoundNo, async () => {
      const result = await authority(input);
      if (!result.persisted && result.message) deps.setError(result.message);
      return result;
    });
  };

  const resolvePersistedChinchiroSnap = async (
    input: ChinchiroHostSettlementInput,
  ): Promise<RoomSnapshot | null> => {
    const res = await delegateChinchiroSettlement(input);
    if (!res.persisted) return null;
    const live = deps.snapshotRef.current;
    const synced = isPersistedSettlementSnapshot(live, input.targetRoundNo)
      ? live
      : await refreshUntilSettledSynced(input.targetRoundNo);
    return isPersistedSettlementSnapshot(synced, input.targetRoundNo) ? synced : null;
  };

  const resumePendingSettlementIfNeeded = async (
    snap: RoomSnapshot,
  ): Promise<RoomSnapshot | null> => {
    const pending = snap.session.settings.pendingSettlement;
    if (!pending) return snap;
    if (pending.gameType === "chinchiro" && deps.ensureChinchiroSettlementPersisted) {
      return resolvePersistedChinchiroSnap({
        targetRoundNo: pending.roundNo,
        pendingSettlement: {
          sessionId: deps.sessionId,
          roundNo: pending.roundNo,
          cycleNo: pending.cycleNo,
          parentParticipantId: pending.parentParticipantId,
          chipDeltas: pending.chipDeltas,
        },
      });
    }
    return withSettlingLock(pending.roundNo, async () => {
      await deps.repository.recordOnlineRound({
        sessionId: deps.sessionId,
        gameType: pending.gameType,
        cycleNo: pending.cycleNo,
        roundNo: pending.roundNo,
        parentParticipantId: pending.parentParticipantId,
        chipDeltas: pending.chipDeltas,
        participants: snap.participants,
      });
      await deps.channelRef.current?.broadcast({
        type: "ROUND_SETTLED",
        roundNo: pending.roundNo,
        cycleNo: pending.cycleNo,
        chipDeltas: pending.chipDeltas,
      });
      const finalSnap = await refreshUntilSettledSynced(pending.roundNo);
      return isPersistedSettlementSnapshot(finalSnap, pending.roundNo) ? finalSnap : null;
    });
  };

  const runSettleAsHost = async (tracked: TrackedActiveRound, fallbackSnap: RoomSnapshot) => {
    const currentSnap = deps.snapshotRef.current ?? fallbackSnap;
    const currentTracked = deps.trackedRoundRef.current;
    try {
      if (isStillCurrentSettledRound(tracked, currentTracked, currentSnap)) {
        await persistAndBroadcastSettlement(tracked, currentSnap);
      }
    } catch (err: unknown) {
      deps.setError(err instanceof Error ? err.message : "精算の保存に失敗しました");
    } finally {
      if (deps.settlingRoundNoRef.current === tracked.roundNo) {
        deps.settlingRoundNoRef.current = null;
      }
      deps.setIsSettling(false);
    }
  };

  const persistActiveSettledRoundAsHost = async (
    currentTracked: TrackedActiveRound,
    snap: RoomSnapshot,
  ): Promise<RoomSnapshot | null> => {
    if (currentTracked.round.gameType === "chinchiro" && deps.ensureChinchiroSettlementPersisted) {
      return resolvePersistedChinchiroSnap({ targetRoundNo: currentTracked.roundNo });
    }
    deps.settlingRoundNoRef.current = currentTracked.roundNo;
    deps.setIsSettling(true);
    await runSettleAsHost(currentTracked, snap);
    const afterSettle = deps.snapshotRef.current;
    return isPersistedSettlementSnapshot(afterSettle, currentTracked.roundNo) ? afterSettle : null;
  };

  const ensureSettledPersistedAsHost = async (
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
      return persistActiveSettledRoundAsHost(currentTracked, snap);
    }
    return snap.session.settings.pendingSettlement == null ? snap : null;
  };

  const persistSettledDuringTransitionIfNeeded = async (fallbackSnap: RoomSnapshot) => {
    const settledTracked = deps.trackedRoundRef.current;
    const currentSnap = deps.snapshotRef.current ?? fallbackSnap;
    if (
      !settledTracked ||
      !isActiveRoundSettled(settledTracked.round) ||
      currentSnap.roundCount >= settledTracked.roundNo
    ) {
      return;
    }
    if (settledTracked.round.gameType === "chinchiro" && deps.ensureChinchiroSettlementPersisted) {
      const res = await delegateChinchiroSettlement({ targetRoundNo: settledTracked.roundNo });
      if (!res.persisted) {
        throw new Error(res.message ?? "未完了の精算を確定できませんでした。再試行してください");
      }
      return;
    }
    await withSettlingLock(settledTracked.roundNo, () =>
      persistAndBroadcastSettlement(settledTracked, currentSnap),
    );
  };

  return {
    refreshUntilSettledSynced,
    runSettleAsHost,
    ensureSettledPersistedAsHost,
    persistSettledDuringTransitionIfNeeded,
  };
}
