import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import { evaluateShutterOffset } from "@/domain/games/chinchiro/cutinMotion";
import {
  type BannerCutinKind,
  isChanceCutinKind,
  isDangerBannerCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";

export interface BannerStackStepInput {
  readonly kind: CutinKind;
  readonly message: string;
  readonly placement: CutinBandPlacement | null;
}

export interface StackedBannerLayerSpec {
  readonly kind: BannerCutinKind;
  readonly placement: CutinBandPlacement | null;
  readonly revealedAtMs: number;
  readonly durationMs: number;
  readonly interrupt: boolean;
}

export interface BannerTextOcclusionSpec {
  readonly startAtMs: number;
  readonly kind: "black" | "gray" | "superseded";
  readonly targetYNorm: number;
}

export interface BannerStackLayerPlan {
  readonly key: string;
  readonly layer: StackedBannerLayerSpec;
  readonly message: string;
  readonly occlusion: BannerTextOcclusionSpec | null;
}

export const MIN_BANNER_STACK_FAILSAFE_MS = 15_000;
const BANNER_STACK_STEP_FAILSAFE_MS = 6_000;
export const MAX_BANNER_STACK_FAILSAFE_MS = 45_000;

export function isBannerCutinKind(kind: CutinKind): kind is BannerCutinKind {
  return isChanceCutinKind(kind) || isDangerBannerCutinKind(kind);
}

export function resolveBannerStackFailsafeMs(stepCount: number, holdDurationMs: number): number {
  const safeSteps = Number.isFinite(stepCount) ? Math.max(1, Math.floor(stepCount)) : 1;
  const safeHold = Number.isFinite(holdDurationMs) ? Math.max(0, Math.round(holdDurationMs)) : 0;
  const computed = safeSteps * BANNER_STACK_STEP_FAILSAFE_MS + safeHold;
  return Math.min(MAX_BANNER_STACK_FAILSAFE_MS, Math.max(MIN_BANNER_STACK_FAILSAFE_MS, computed));
}

function resolveTextOcclusion(
  entries: readonly {
    readonly kind: BannerCutinKind;
    readonly revealedAtMs: number;
    readonly placement: CutinBandPlacement | null;
    readonly interrupt: boolean;
  }[],
  currentIndex: number,
): BannerTextOcclusionSpec | null {
  const current = entries[currentIndex];
  if (!current) return null;

  const targetYNorm = 0.5 + (current.placement?.offsetYNorm ?? 0);

  if (isDangerBannerCutinKind(current.kind)) {
    const next = entries[currentIndex + 1];
    if (!next) return null;
    return {
      startAtMs: next.revealedAtMs,
      kind: "superseded",
      targetYNorm,
    };
  }

  for (let nextIndex = currentIndex + 1; nextIndex < entries.length; nextIndex += 1) {
    const candidate = entries[nextIndex];
    if (!candidate?.interrupt) continue;
    return {
      startAtMs: candidate.revealedAtMs,
      kind: candidate.kind === "black" ? "black" : "gray",
      targetYNorm,
    };
  }

  return null;
}

export function buildBannerStackPlan(
  cutinId: number,
  steps: readonly BannerStackStepInput[],
  revealedAtMs: readonly number[],
  revealedCount: number,
  endMs: number,
): readonly BannerStackLayerPlan[] {
  const entries: {
    readonly key: string;
    readonly kind: BannerCutinKind;
    readonly message: string;
    readonly placement: CutinBandPlacement | null;
    readonly revealedAtMs: number;
    readonly durationMs: number;
    readonly interrupt: boolean;
  }[] = [];

  for (let index = 0; index < revealedCount; index += 1) {
    const step = steps[index];
    if (!step || !isBannerCutinKind(step.kind)) continue;
    const revealedAt = revealedAtMs[index] ?? 0;
    const interrupt = index > 0 && isDangerBannerCutinKind(step.kind);
    entries.push({
      key: `${cutinId}-${index}-${step.kind}`,
      kind: step.kind,
      message: step.message,
      placement: step.placement,
      revealedAtMs: revealedAt,
      durationMs: endMs < 0 ? Number.MAX_SAFE_INTEGER : Math.max(1, endMs - revealedAt),
      interrupt,
    });
  }

  return entries.map((entry, index) => ({
    key: entry.key,
    message: entry.message,
    layer: {
      kind: entry.kind,
      placement: entry.placement,
      revealedAtMs: entry.revealedAtMs,
      durationMs: entry.durationMs,
      interrupt: entry.interrupt,
    },
    occlusion: resolveTextOcclusion(entries, index),
  }));
}

export function evaluateBannerTextOcclusionOpacity(
  stackElapsedMs: number,
  occlusion: BannerTextOcclusionSpec | null,
  reducedMotion: boolean,
): number {
  "worklet";
  if (occlusion === null) return 1;
  if (reducedMotion) {
    return occlusion.kind === "gray" ? 0.35 : 0;
  }
  if (stackElapsedMs < occlusion.startAtMs) return 1;
  const elapsed = Math.max(0, stackElapsedMs - occlusion.startAtMs);

  if (occlusion.kind === "black") {
    const shutterBottomNorm = 1 + evaluateShutterOffset(elapsed, false);
    const remaining = (occlusion.targetYNorm + 0.04 - shutterBottomNorm) / 0.12;
    return Math.max(0, Math.min(1, remaining));
  }

  if (occlusion.kind === "gray") {
    const progress = Math.max(0, Math.min(1, elapsed / 220));
    return 1 - 0.65 * progress;
  }

  const progress = Math.max(0, Math.min(1, elapsed / 120));
  return 1 - progress;
}
