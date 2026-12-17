import { calculateNetProfit } from "@/domain/chips/calculator";
import { planNextRound } from "@/domain/session/participation";

type SessionMode = "local" | "online";
type SessionStatus = "waiting" | "playing" | "finished";
export type GameType = "chinchiro" | "blackjack";

interface SessionParticipant {
  readonly id: string;
  readonly userId: string | null;
  readonly displayName: string;
  readonly seatOrder: number;
  readonly initialChips: number;
  readonly addedChips: number;
  readonly currentChips: number;
}

interface SessionRoundRecord {
  readonly roundNo: number;
  readonly cycleNo: number;
  readonly gameType: GameType;
  readonly parentParticipantId: string;
  readonly chipDeltas: Readonly<Record<string, number>>;
}

export interface SessionState {
  readonly id: string;
  readonly mode: SessionMode;
  readonly status: SessionStatus;
  readonly participants: readonly SessionParticipant[];
  readonly currentParentIndex: number;
  readonly cycleNo: number;
  readonly rounds: readonly SessionRoundRecord[];
}

export interface SessionSummaryEntry {
  readonly participantId: string;
  readonly displayName: string;
  readonly initialChips: number;
  readonly addedChips: number;
  readonly currentChips: number;
  readonly netProfit: number;
  readonly rank: number;
}

export interface CreateSessionInput {
  readonly id: string;
  readonly mode: SessionMode;
  readonly initialChips: number;
  readonly players: readonly {
    readonly id: string;
    readonly userId: string | null;
    readonly displayName: string;
  }[];
}

export function createSession(input: CreateSessionInput): SessionState {
  if (input.players.length < 2) {
    throw new Error("参加者は2名以上必要です");
  }
  if (!Number.isInteger(input.initialChips) || input.initialChips <= 0) {
    throw new Error("初期チップは正の整数である必要があります");
  }

  return {
    id: input.id,
    mode: input.mode,
    status: "playing",
    participants: input.players.map((player, index) => ({
      id: player.id,
      userId: player.userId,
      displayName: player.displayName,
      seatOrder: index,
      initialChips: input.initialChips,
      addedChips: 0,
      currentChips: input.initialChips,
    })),
    currentParentIndex: 0,
    cycleNo: 1,
    rounds: [],
  };
}

export function addChipsToParticipant(
  session: SessionState,
  participantId: string,
  amount: number,
  options?: { readonly preserveCurrentTurn?: boolean },
): SessionState {
  if (session.status === "finished") {
    throw new Error("終了済みセッションにはチップを追加できません");
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("追加チップは正の整数である必要があります");
  }

  let found = false;
  const participants = session.participants.map((participant) => {
    if (participant.id !== participantId) return participant;
    found = true;
    return {
      ...participant,
      addedChips: participant.addedChips + amount,
      currentChips: participant.currentChips + amount,
    };
  });

  if (!found) {
    throw new Error(`参加者が見つかりません: ${participantId}`);
  }

  if (options?.preserveCurrentTurn) {
    return { ...session, participants };
  }

  const lastRound = session.rounds[session.rounds.length - 1] ?? null;
  const nextPlan = planNextRound({
    participants,
    lastRound: lastRound
      ? { parentParticipantId: lastRound.parentParticipantId, cycleNo: lastRound.cycleNo }
      : null,
    betMode: "custom",
    baseBet: 1,
  });

  if (nextPlan.status === "ready") {
    const nextParentIndex = participants.findIndex(
      (participant) => participant.id === nextPlan.lineup.parentId,
    );
    if (nextParentIndex >= 0) {
      return {
        ...session,
        participants,
        currentParentIndex: nextParentIndex,
        cycleNo: nextPlan.lineup.cycleNo,
      };
    }
  }

  return { ...session, participants };
}

export function recordRoundAndAdvanceParent(
  session: SessionState,
  input: {
    readonly gameType: GameType;
    readonly chipDeltas: Readonly<Record<string, number>>;
    readonly parentParticipantId?: string;
    readonly cycleNo?: number;
  },
): SessionState {
  if (session.status !== "playing") {
    throw new Error("プレイ中でないセッションにはラウンドを記録できません");
  }

  const parentIndex =
    input.parentParticipantId !== undefined
      ? session.participants.findIndex(
          (participant) => participant.id === input.parentParticipantId,
        )
      : session.currentParentIndex;
  const parent = parentIndex >= 0 ? session.participants[parentIndex] : undefined;
  if (!parent) {
    throw new Error("親プレイヤーが見つかりません");
  }

  const recordedCycleNo = input.cycleNo ?? session.cycleNo;

  const participants = session.participants.map((participant) => {
    const delta = input.chipDeltas[participant.id] ?? 0;
    return {
      ...participant,
      currentChips: participant.currentChips + delta,
    };
  });

  const record: SessionRoundRecord = {
    roundNo: session.rounds.length + 1,
    cycleNo: recordedCycleNo,
    gameType: input.gameType,
    parentParticipantId: parent.id,
    chipDeltas: { ...input.chipDeltas },
  };

  const nextPlan = planNextRound({
    participants,
    lastRound: { parentParticipantId: parent.id, cycleNo: recordedCycleNo },
    betMode: "custom",
    baseBet: 1,
  });

  const plannedParentIndex =
    nextPlan.status === "ready"
      ? participants.findIndex((participant) => participant.id === nextPlan.lineup.parentId)
      : -1;
  const nextParentIndex = plannedParentIndex >= 0 ? plannedParentIndex : parentIndex;
  const nextCycleNo = nextPlan.status === "ready" ? nextPlan.lineup.cycleNo : recordedCycleNo;

  return {
    ...session,
    participants,
    currentParentIndex: nextParentIndex,
    cycleNo: nextCycleNo,
    rounds: [...session.rounds, record],
  };
}

export function finishSession(session: SessionState): {
  readonly session: SessionState;
  readonly summary: readonly SessionSummaryEntry[];
} {
  const finishedSession: SessionState = { ...session, status: "finished" };
  const sorted = [...finishedSession.participants]
    .map((participant) => ({
      participantId: participant.id,
      displayName: participant.displayName,
      initialChips: participant.initialChips,
      addedChips: participant.addedChips,
      currentChips: participant.currentChips,
      netProfit: calculateNetProfit(
        participant.initialChips,
        participant.addedChips,
        participant.currentChips,
      ),
    }))
    .sort((a, b) => b.netProfit - a.netProfit);

  const summary: SessionSummaryEntry[] = sorted.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));

  return { session: finishedSession, summary };
}

export function resumeSession(session: SessionState): SessionState {
  if (session.status !== "finished") {
    throw new Error("終了済みでないセッションは再開できません");
  }
  return { ...session, status: "playing" };
}
