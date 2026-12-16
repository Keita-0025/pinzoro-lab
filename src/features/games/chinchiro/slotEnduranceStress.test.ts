import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FullscreenOverlayEntry,
  removeFullscreenOverlayEntry,
  resolveSafeOverlayAutoDismissMs,
  resolveVisibleFullscreenOverlayEntries,
  upsertFullscreenOverlayEntry,
} from "@/components/fullscreenOverlayState";
import {
  CUTIN_DEFINITIONS,
  CUTIN_KINDS,
  type CutinKind,
  type CutinProgressionMode,
} from "@/domain/games/chinchiro/cutin.data";
import { evaluateChanceSlashFrame } from "@/domain/games/chinchiro/cutinMotion";
import { isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import {
  createCutinStackPlaybackState,
  handleCutinStackTap,
  handleCutinStackTick,
  resolveCutinStackExitStartMs,
} from "@/domain/games/chinchiro/cutinStack";
import { evaluateDangerNoiseFrame } from "@/domain/games/chinchiro/dangerCutinMotion";
import { resolveFreezeAutoStopSchedule } from "@/domain/games/chinchiro/freeze";
import { FREEZE_PATTERNS, type FreezePattern } from "@/domain/games/chinchiro/freeze.data";
import type { PresentationCue, ReelIndex } from "@/domain/games/chinchiro/presentation";
import {
  advanceSlotFrameClock,
  createReelMotion,
  type ReelMotionState,
  rebaseReelMotion,
  SLOT_AMBIENT_WRAP_SEC,
  sampleReelFaceAt,
} from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import {
  type BannerStackLayerPlan,
  type BannerStackStepInput,
  buildBannerStackPlan,
  evaluateBannerTextOcclusionOpacity,
  isBannerCutinKind,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerStackModel";
import { dismissCutinById } from "@/features/games/chinchiro/renderers/slot/slotPresentationQueue";
import {
  createSnapshotImageLifecycle,
  type DisposableSkImage,
  disposeSnapshotImageOnce,
  type SnapshotImageLifecycle,
} from "@/features/games/chinchiro/renderers/slot/snapshotImageLifecycle";

interface QueuedCutin {
  readonly id: number;
  readonly kind: CutinKind;
  readonly message: string;
  readonly durationMs: number;
  readonly progressionMode: CutinProgressionMode;
  readonly steps: readonly {
    readonly kind: CutinKind;
    readonly message: string;
    readonly mode?: "tap" | "auto";
    readonly placement: BannerStackStepInput["placement"];
  }[];
}

interface FakeSkImage extends DisposableSkImage {
  readonly id: number;
  readonly disposeCount: () => number;
}

interface EnduranceHarness {
  readonly observedCutinKinds: Set<CutinKind>;
  readonly observedFreezePatterns: Set<FreezePattern>;
  readonly trackedImages: FakeSkImage[];
  readonly imageLifecycle: SnapshotImageLifecycle<FakeSkImage>;
  imageSeq: number;
  overlayEntries: readonly FullscreenOverlayEntry<string>[];
  cutinQueue: readonly QueuedCutin[];
  cutinSeq: number;
  freezeInputLocked: boolean;
  vitaChanceCount: number;
  vitaSampledCount: number;
  activeAbortCount: number;
  clockMs: number;
  ambientSec: number;
}

const STOP_ORDERS: readonly (readonly ReelIndex[])[] = [
  [0, 1, 2],
  [2, 1, 0],
  [1, 0, 2],
];

const SYNTHETIC_CUTINS: readonly {
  readonly mode: CutinProgressionMode;
  readonly steps: QueuedCutin["steps"];
}[] = [
  {
    mode: "tap_step",
    steps: [
      {
        kind: "blue",
        message: "s1",
        mode: "tap",
        placement: { angleDeg: -10, offsetYNorm: -0.22, enterFrom: "left" },
      },
      {
        kind: "green",
        message: "s2",
        mode: "tap",
        placement: { angleDeg: 9, offsetYNorm: -0.1, enterFrom: "right" },
      },
      {
        kind: "yellow",
        message: "s3",
        mode: "auto",
        placement: { angleDeg: -10, offsetYNorm: 0.02, enterFrom: "left" },
      },
      {
        kind: "red",
        message: "s4",
        mode: "auto",
        placement: { angleDeg: 10, offsetYNorm: 0.14, enterFrom: "right" },
      },
      {
        kind: "rainbow",
        message: "s5",
        mode: "auto",
        placement: { angleDeg: -8, offsetYNorm: 0.24, enterFrom: "left" },
      },
    ],
  },
  {
    mode: "auto_burst",
    steps: [
      {
        kind: "blue",
        message: "d1",
        mode: "auto",
        placement: { angleDeg: -10, offsetYNorm: -0.12, enterFrom: "left" },
      },
      { kind: "gray", message: "d2", mode: "auto", placement: null },
      {
        kind: "red",
        message: "d3",
        mode: "auto",
        placement: { angleDeg: 9, offsetYNorm: 0.1, enterFrom: "right" },
      },
      { kind: "black", message: "d4", mode: "auto", placement: null },
    ],
  },
  { mode: "single", steps: [{ kind: "vip_hip", message: "vh", mode: "auto", placement: null }] },
  {
    mode: "single",
    steps: [{ kind: "vip_cleavage", message: "vc", mode: "auto", placement: null }],
  },
  { mode: "single", steps: [{ kind: "vip_mpose", message: "vm", mode: "auto", placement: null }] },
  { mode: "single", steps: [{ kind: "blood", message: "bl", mode: "auto", placement: null }] },
];

function createSeededRng(initialSeed: number): () => number {
  let state = initialSeed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

function createTrackedSkImage(id: number, shouldThrow = false): FakeSkImage {
  let count = 0;
  return {
    id,
    disposeCount: () => count,
    dispose() {
      count += 1;
      if (shouldThrow) throw new Error(`native dispose fault #${id}`);
    },
  };
}

function assertAllFinite(values: readonly number[], label: string): void {
  for (const value of values) {
    expect(Number.isFinite(value), `${label} non-finite: ${String(value)}`).toBe(true);
  }
}

function resolveStressDelta(frameIndex: number): number {
  if (frameIndex === 1) return Number.NaN;
  if (frameIndex === 2) return Number.POSITIVE_INFINITY;
  if (frameIndex === 3) return -12;
  return 16.67;
}

function advanceClockFrames(h: EnduranceHarness, frames: number, reducedMotion: boolean): void {
  for (let f = 0; f < frames; f += 1) {
    const next = advanceSlotFrameClock(
      h.clockMs,
      h.ambientSec,
      resolveStressDelta(f),
      reducedMotion,
    );
    h.clockMs = next.clockMs;
    h.ambientSec = next.ambientSec;
    assertAllFinite([h.clockMs, h.ambientSec], "advanceSlotFrameClock");
    expect(h.ambientSec).toBeGreaterThanOrEqual(0);
    expect(h.ambientSec).toBeLessThan(SLOT_AMBIENT_WRAP_SEC);
  }
}

function verifyBannerPlanFrames(
  plan: readonly BannerStackLayerPlan[],
  nowMs: number,
  reducedMotion: boolean,
): void {
  for (const item of plan) {
    const occ = evaluateBannerTextOcclusionOpacity(nowMs, item.occlusion, reducedMotion);
    assertAllFinite([occ], "evaluateBannerTextOcclusionOpacity");
    expect(occ).toBeGreaterThanOrEqual(0);
    expect(occ).toBeLessThanOrEqual(1);
    const elapsed = Math.max(0, nowMs - item.layer.revealedAtMs);
    if (isChanceCutinKind(item.layer.kind)) {
      const f = evaluateChanceSlashFrame(
        item.layer.kind,
        elapsed,
        item.layer.durationMs,
        reducedMotion,
        item.layer.placement,
      );
      assertAllFinite([f.textAlpha, f.textScale, f.bandAlpha, f.shakeX, f.shakeY], "chanceSlash");
    } else {
      const f = evaluateDangerNoiseFrame(
        item.layer.kind,
        elapsed,
        item.layer.durationMs,
        reducedMotion,
      );
      assertAllFinite(
        [
          f.textAlpha,
          f.bandAlpha,
          f.stutterOffsetX,
          f.stutterOffsetY,
          f.blackoutAlpha,
          f.textScale,
        ],
        "dangerNoise",
      );
    }
  }
}

function runBannerPlayback(cutin: QueuedCutin, reducedMotion: boolean): void {
  const autoFrom = cutin.steps.findIndex((step) => step.mode === "auto");
  let playback = createCutinStackPlaybackState(
    cutin.progressionMode,
    cutin.steps.length,
    cutin.durationMs,
    reducedMotion,
    autoFrom < 0 ? Number.POSITIVE_INFINITY : autoFrom,
  );
  let nowMs = 0;

  for (let guard = 0; guard < 24 && !playback.completed; guard += 1) {
    const endMs = resolveCutinStackExitStartMs(playback, 0);
    const plan = buildBannerStackPlan(
      cutin.id,
      cutin.steps,
      playback.revealedAtMs,
      playback.revealedCount,
      endMs,
    );
    verifyBannerPlanFrames(plan, nowMs, reducedMotion);
    if (endMs >= 0) {
      nowMs = Math.max(nowMs, endMs);
      playback = handleCutinStackTick(playback, nowMs).state;
    } else if (playback.mode === "tap_step") {
      nowMs = Math.max(nowMs, playback.lastRevealAtMs + playback.stepGuardMs);
      playback = handleCutinStackTap(playback, nowMs).state;
    } else {
      nowMs = Math.max(nowMs, playback.lastRevealAtMs + playback.autoBurstIntervalMs);
      playback = handleCutinStackTick(playback, nowMs).state;
    }
  }
  expect(playback.completed).toBe(true);
}

function drainCutinQueue(h: EnduranceHarness, reducedMotion: boolean): void {
  while (h.cutinQueue.length > 0) {
    const current = h.cutinQueue[0];
    if (!current) break;
    const portalId = `cutin-${current.id}`;
    h.overlayEntries = upsertFullscreenOverlayEntry(
      h.overlayEntries,
      portalId,
      `n-${current.id}`,
      "/local/play",
    );

    if (current.id % 9 === 0) {
      expect(resolveVisibleFullscreenOverlayEntries(h.overlayEntries, "/auth/callback")).toEqual(
        [],
      );
      h.overlayEntries = upsertFullscreenOverlayEntry(
        h.overlayEntries,
        portalId,
        `bg-${current.id}`,
        "/auth/callback",
      );
      expect(resolveVisibleFullscreenOverlayEntries(h.overlayEntries, "/auth/callback")).toEqual(
        [],
      );
      expect(resolveVisibleFullscreenOverlayEntries(h.overlayEntries, "/local/play")).toHaveLength(
        1,
      );
    }

    if (isBannerCutinKind(current.kind)) runBannerPlayback(current, reducedMotion);
    else expect(resolveSafeOverlayAutoDismissMs(current.durationMs)).not.toBeNull();

    h.overlayEntries = removeFullscreenOverlayEntry(h.overlayEntries, portalId);
    h.cutinQueue = dismissCutinById(h.cutinQueue, current.id);
    h.cutinQueue = dismissCutinById(h.cutinQueue, current.id);
  }
}

function runFreezeLifecycle(
  h: EnduranceHarness,
  pattern: FreezePattern,
  reducedMotion: boolean,
): void {
  h.observedFreezePatterns.add(pattern);
  h.freezeInputLocked = true;
  const s = resolveFreezeAutoStopSchedule(pattern, reducedMotion);
  assertAllFinite(
    [s.overlayDurationMs, s.respinStartDelayMs, s.completionHoldMs, ...s.stopDelaysMs],
    "freezeSchedule",
  );

  const portalId = `freeze-${pattern}-${h.imageSeq}`;
  if (pattern === "shatter") {
    h.imageSeq += 1;
    const img = createTrackedSkImage(h.imageSeq);
    h.trackedImages.push(img);
    h.imageLifecycle.replace(img);
  } else {
    h.imageLifecycle.replace(null);
  }

  h.overlayEntries = upsertFullscreenOverlayEntry(
    h.overlayEntries,
    portalId,
    `f-${pattern}`,
    "/local/play",
  );
  h.overlayEntries = removeFullscreenOverlayEntry(h.overlayEntries, portalId);
  h.imageLifecycle.replace(null);
  h.freezeInputLocked = false;
}

function enqueueCues(
  h: EnduranceHarness,
  cues: readonly PresentationCue[],
  reducedMotion: boolean,
): void {
  for (const cue of cues) {
    if (cue.type === "VITA_CHANCE") {
      h.vitaChanceCount += 1;
    } else if (cue.type === "CUT_IN") {
      for (const step of cue.steps) h.observedCutinKinds.add(step.kind);
      h.observedCutinKinds.add(cue.kind);
      h.cutinSeq += 1;
      h.cutinQueue = [
        ...h.cutinQueue,
        {
          id: h.cutinSeq,
          kind: cue.kind,
          message: cue.message,
          steps: cue.steps,
          progressionMode: cue.progressionMode,
          durationMs: CUTIN_DEFINITIONS[cue.kind].durationMs,
        },
      ];
    } else if (cue.type === "FREEZE") {
      runFreezeLifecycle(h, cue.pattern, reducedMotion);
    }
  }
}

function simulateActiveUnmountAbort(h: EnduranceHarness, spin: number): void {
  h.imageSeq += 1;
  const activeImg = createTrackedSkImage(h.imageSeq);
  h.trackedImages.push(activeImg);
  h.imageLifecycle.replace(activeImg);
  h.freezeInputLocked = true;
  h.cutinSeq += 1;
  h.cutinQueue = [
    ...h.cutinQueue,
    {
      id: h.cutinSeq,
      kind: "red",
      message: "abort-midway",
      durationMs: CUTIN_DEFINITIONS.red.durationMs,
      progressionMode: "tap_step",
      steps: [
        {
          kind: "red",
          message: "abort-midway",
          mode: "tap",
          placement: { angleDeg: -10, offsetYNorm: 0, enterFrom: "left" },
        },
      ],
    },
  ];
  h.overlayEntries = upsertFullscreenOverlayEntry(
    h.overlayEntries,
    `abort-${spin}`,
    "active",
    "/local/play",
  );

  expect(resolveVisibleFullscreenOverlayEntries(h.overlayEntries, "/auth/callback")).toEqual([]);
  expect(h.imageLifecycle.getCurrent()).toBe(activeImg);
  expect(h.cutinQueue.length).toBeGreaterThan(0);

  h.imageLifecycle.clear();
  h.overlayEntries = removeFullscreenOverlayEntry(h.overlayEntries, `abort-${spin}`);
  h.cutinQueue = [];
  h.freezeInputLocked = false;
  h.activeAbortCount += 1;
}

function sampleOptionalVitaFace(
  h: EnduranceHarness,
  state: SlotSpinState,
  motions: ReelMotionState[],
  reelIndex: ReelIndex,
  reducedMotion: boolean,
): DieValue | undefined {
  if (!state.vita.active || state.stopOrder.length < 2) return undefined;
  const currentMotion = motions[reelIndex];
  if (!currentMotion) return undefined;
  const rebased = rebaseReelMotion(currentMotion, h.clockMs, state.vita.msPerFace);
  motions[reelIndex] = rebased;
  advanceClockFrames(h, 4, reducedMotion);
  const sampled = sampleReelFaceAt(rebased, h.clockMs);
  assertAllFinite([sampled.centeredOffset, sampled.stepIndex], "sampleReelFaceAt");
  h.vitaSampledCount += 1;
  return sampled.face;
}

function runSingleStressSpin(
  h: EnduranceHarness,
  spin: number,
  config: SlotSpinConfig,
  rng: () => number,
): void {
  const reducedMotion = spin % 7 === 0;
  const abortSpin = spin % 29 === 28;
  let state: SlotSpinState = createInitialSlotSpinState();

  const startRes = transitionSlotSpin(state, { type: "SPIN_START" }, config, rng);
  state = startRes.state;
  enqueueCues(h, startRes.emittedCues, reducedMotion);
  drainCutinQueue(h, reducedMotion);

  const motions: ReelMotionState[] = [
    createReelMotion(1, h.clockMs, 75),
    createReelMotion(3, h.clockMs, 75),
    createReelMotion(5, h.clockMs, 75),
  ];
  const stopOrder = STOP_ORDERS[spin % STOP_ORDERS.length] ?? [0, 1, 2];

  for (const reelIndex of stopOrder) {
    if (abortSpin && reelIndex === stopOrder[1]) {
      simulateActiveUnmountAbort(h, spin);
      return;
    }
    advanceClockFrames(h, 6, reducedMotion);
    if (state.phase !== "spinning" || state.stoppedReels[reelIndex] !== null) continue;
    const observedFace = sampleOptionalVitaFace(h, state, motions, reelIndex, reducedMotion);
    const stopRes = transitionSlotSpin(
      state,
      { type: "REEL_STOP", reelIndex, observedFace },
      config,
      rng,
    );
    state = stopRes.state;
    enqueueCues(h, stopRes.emittedCues, reducedMotion);
    drainCutinQueue(h, reducedMotion);
  }

  for (const idx of [0, 1, 2] as const) {
    if (state.phase !== "spinning" || state.stoppedReels[idx] !== null) continue;
    const res = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: idx }, config, rng);
    state = res.state;
    enqueueCues(h, res.emittedCues, reducedMotion);
    drainCutinQueue(h, reducedMotion);
  }

  expect(state.phase).toBe("completed");
  expect(state.finalDice).not.toBeNull();
  expect(state.finalHand).not.toBeNull();
}

function flushQueuedRafs(pendingRafs: Map<number, () => void>): void {
  for (const id of [...pendingRafs.keys()]) {
    const cb = pendingRafs.get(id);
    pendingRafs.delete(id);
    cb?.();
  }
}

function runSnapshotStep(
  lifecycle: SnapshotImageLifecycle<FakeSkImage>,
  pendingRafs: Map<number, () => void>,
  img: FakeSkImage,
  stepIndex: number,
): void {
  if (stepIndex % 7 === 0) {
    expect(disposeSnapshotImageOnce(img)).toBe(true);
    expect(disposeSnapshotImageOnce(img)).toBe(false);
    return;
  }
  lifecycle.replace(img);
  expect(lifecycle.getCurrent()).toBe(img);
  if (stepIndex % 5 === 0) lifecycle.replace(null);
  else if (stepIndex % 11 === 0) lifecycle.clear();
  if (stepIndex % 2 === 0) flushQueuedRafs(pendingRafs);
}

function runSyntheticCutins(h: EnduranceHarness): void {
  for (const payload of SYNTHETIC_CUTINS) {
    const lead = payload.steps[0];
    if (!lead) continue;
    for (const step of payload.steps) h.observedCutinKinds.add(step.kind);
    h.cutinSeq += 1;
    h.cutinQueue = [
      ...h.cutinQueue,
      {
        id: h.cutinSeq,
        kind: lead.kind,
        message: lead.message,
        steps: payload.steps,
        progressionMode: payload.mode,
        durationMs: CUTIN_DEFINITIONS[lead.kind].durationMs,
      },
    ];
    drainCutinQueue(h, false);
  }
}

function assertEnduranceCoverageAndCleanState(h: EnduranceHarness): void {
  for (const kind of CUTIN_KINDS) {
    expect(h.observedCutinKinds.has(kind), `cutin kind ${kind}`).toBe(true);
  }
  for (const pattern of FREEZE_PATTERNS) {
    expect(h.observedFreezePatterns.has(pattern), `freeze pattern ${pattern}`).toBe(true);
  }
  expect(h.vitaChanceCount).toBeGreaterThan(0);
  expect(h.vitaSampledCount).toBeGreaterThan(0);
  expect(h.activeAbortCount).toBeGreaterThan(0);
  expect(h.freezeInputLocked).toBe(false);
  expect(h.cutinQueue).toEqual([]);
  expect(h.overlayEntries).toEqual([]);
  expect(h.imageLifecycle.getCurrent()).toBeNull();
  expect(h.trackedImages.length).toBeGreaterThan(0);
  for (const img of h.trackedImages) {
    expect(img.disposeCount(), `SkImage #${img.id} dispose count`).toBe(1);
  }
}

describe("snapshotImageLifecycle", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("100回連続差し替え・タイムアウト・キャンセル・アンマウント・dispose例外でリーク0・二重dispose0を保証する", () => {
    vi.useFakeTimers();
    const created: FakeSkImage[] = [];
    const pendingRafs = new Map<number, () => void>();
    let rafSeq = 0;

    const lifecycle = createSnapshotImageLifecycle<FakeSkImage>({
      requestFrame: (cb) => {
        rafSeq += 1;
        pendingRafs.set(rafSeq, cb);
        return rafSeq;
      },
      cancelFrame: (id) => {
        pendingRafs.delete(id);
      },
    });

    for (let i = 1; i <= 100; i += 1) {
      const img = createTrackedSkImage(i, i % 19 === 0);
      created.push(img);
      runSnapshotStep(lifecycle, pendingRafs, img, i);
    }

    const lastBeforeUnmount = lifecycle.getCurrent();
    lifecycle.clear();
    expect(lifecycle.getCurrent()).toBeNull();
    if (lastBeforeUnmount) expect(lastBeforeUnmount.disposeCount()).toBe(0);

    vi.advanceTimersByTime(100);

    for (const img of created) {
      expect(img.disposeCount(), `SkImage #${img.id}`).toBe(1);
    }
    expect(pendingRafs.size).toBe(0);
  });
});

describe("slot 200-spin continuous endurance stress", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("200スピン連続で全カットイン種別・最大5枚重ね・割り込み・フリーズ3種・ビタ押し・画面遷移・稼働中中断を通過し残留ゼロと有限値を維持する", () => {
    vi.useFakeTimers();
    const rng = createSeededRng(0x5a17_2026);
    const h: EnduranceHarness = {
      observedCutinKinds: new Set<CutinKind>(),
      observedFreezePatterns: new Set<FreezePattern>(),
      trackedImages: [],
      imageLifecycle: createSnapshotImageLifecycle<FakeSkImage>(),
      imageSeq: 0,
      overlayEntries: [],
      cutinQueue: [],
      cutinSeq: 0,
      freezeInputLocked: false,
      vitaChanceCount: 0,
      vitaSampledCount: 0,
      activeAbortCount: 0,
      clockMs: 0,
      ambientSec: 0,
    };

    const config: SlotSpinConfig = { allowVita: true, vitaTriggerRate: 0.4 };
    for (let spin = 0; spin < 200; spin += 1) {
      runSingleStressSpin(h, spin, config, rng);
    }

    runSyntheticCutins(h);
    for (const pattern of FREEZE_PATTERNS) {
      runFreezeLifecycle(h, pattern, false);
      runFreezeLifecycle(h, pattern, true);
    }

    vi.advanceTimersByTime(200);
    assertEnduranceCoverageAndCleanState(h);
  });
});
