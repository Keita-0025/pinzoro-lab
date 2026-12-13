import type { GameType } from "@/domain/session/session";

export type ReplayRound = {
  readonly gameType: GameType;
  readonly deltas: readonly number[];
};

type ReplayHighlight = {
  readonly index: number;
  readonly player: number;
  readonly delta: number;
};

type ReplaySummary = {
  readonly counts: Partial<Record<GameType, number>>;
  readonly totals: readonly (readonly number[])[];
  readonly win: ReplayHighlight | null;
  readonly loss: ReplayHighlight | null;
};

function normalizeDelta(rawDelta: number | undefined): number {
  return typeof rawDelta === "number" && Number.isFinite(rawDelta) ? rawDelta : 0;
}

function selectMaxWin(
  current: ReplayHighlight | null,
  candidate: ReplayHighlight,
): ReplayHighlight | null {
  if (candidate.delta <= 0) return current;
  if (current === null || candidate.delta > current.delta) return candidate;
  return current;
}

function selectMaxLoss(
  current: ReplayHighlight | null,
  candidate: ReplayHighlight,
): ReplayHighlight | null {
  if (candidate.delta >= 0) return current;
  if (current === null || candidate.delta < current.delta) return candidate;
  return current;
}

export function buildReplay(rounds: readonly ReplayRound[]): ReplaySummary {
  const counts: Partial<Record<GameType, number>> = {};
  const playerCount = rounds.reduce((max, round) => Math.max(max, round.deltas.length), 0);
  const running = new Array<number>(playerCount).fill(0);
  const totals: number[][] = [];
  let win: ReplayHighlight | null = null;
  let loss: ReplayHighlight | null = null;

  for (let index = 0; index < rounds.length; index++) {
    const round = rounds[index];
    if (!round) continue;

    counts[round.gameType] = (counts[round.gameType] ?? 0) + 1;

    for (let player = 0; player < playerCount; player++) {
      const delta = normalizeDelta(round.deltas[player]);
      running[player] = (running[player] ?? 0) + delta;

      const candidate: ReplayHighlight = { index, player, delta };
      win = selectMaxWin(win, candidate);
      loss = selectMaxLoss(loss, candidate);
    }

    totals.push([...running]);
  }

  return { counts, totals, win, loss };
}
