import {
  ALL_THROW_STYLES,
  type BetTierIndex,
  CHIP_VALUES,
  type ChipColorIndex,
  PRESET_CHIP_STACKS,
  STAGE_TILT_RATIO,
  type StageModeId,
  type ThrowStyleId,
} from "./betMotion.data";
import { type ChipBodySpec, type RimRollSpec, shuffleInPlace } from "./betShowBody";
import { type BetShow, buildBetShowFromChips } from "./betShowBuilder";

export interface ProjectedChipOrientation {
  readonly roll: number;
  readonly orient: number;
  readonly pitch: number;
}

export interface ChipBodyPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly air: number;
  readonly edge: number;
  readonly pitch: number;
  readonly roll: number;
  readonly angle: number;
  readonly alpha: number;
  readonly rise: number;
}

function lerp(start: number, end: number, ratio: number): number {
  "worklet";
  return start + (end - start) * ratio;
}

export function clamp01(value: number): number {
  "worklet";
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeOutCubic(progress: number): number {
  "worklet";
  const clamped = clamp01(progress);
  return 1 - (1 - clamped) ** 3;
}

export function pulseWave(progress: number): number {
  "worklet";
  return Math.sin(Math.PI * clamp01(progress));
}

export function resolveBetTier(amount: number): BetTierIndex {
  "worklet";
  if (amount >= 5000) return 5;
  if (amount >= 3000) return 4;
  if (amount >= 1000) return 3;
  if (amount >= 500) return 2;
  if (amount > 50) return 1;
  return 0;
}

export function getChipIdsForBetAmount(amount: number): readonly ChipColorIndex[] {
  const preset = PRESET_CHIP_STACKS[amount];
  if (preset) {
    return preset;
  }
  const safeAmount = Math.max(1, Math.floor(amount));
  const result: ChipColorIndex[] = [];
  let remaining = safeAmount;
  const indices: readonly ChipColorIndex[] = [5, 4, 3, 2, 1, 0];

  for (const colorIndex of indices) {
    const unitValue = CHIP_VALUES[colorIndex];
    while (remaining >= unitValue && result.length < 6) {
      result.push(colorIndex);
      remaining -= unitValue;
    }
  }
  return result.length > 0 ? result : [0];
}

export function isThrowStyleAvailable(amount: number, style: ThrowStyleId): boolean {
  if (!style.startsWith("drop")) {
    return true;
  }
  const dropCount = Number(style.slice(4));
  return dropCount < getChipIdsForBetAmount(amount).length;
}

export function pickNextThrowStyle(
  amount: number,
  currentMode: StageModeId,
  bags: Map<number, ThrowStyleId[]>,
  rng: () => number = Math.random,
): ThrowStyleId {
  let bag = bags.get(amount);
  if (!bag || bag.length === 0 || (bag.length === 1 && bag[0] === currentMode)) {
    bag = shuffleInPlace(
      ALL_THROW_STYLES.filter((style) => isThrowStyleAvailable(amount, style)),
      rng,
    );
    bags.set(amount, bag);
  }
  const lastCandidate = bag[bag.length - 1];
  if (bag.length > 1 && lastCandidate === currentMode) {
    const popped = bag.pop();
    if (popped !== undefined) {
      bag.unshift(popped);
    }
  }
  return bag.pop() ?? "stack";
}

export function createBetShow(
  amount: number,
  mode: StageModeId,
  rng: () => number = Math.random,
): BetShow {
  return buildBetShowFromChips(
    amount,
    resolveBetTier(amount),
    mode,
    getChipIdsForBetAmount(amount),
    rng,
  );
}

export function projectChipOrientation(
  theta: number,
  yaw: number,
  tiltRatio?: number,
): ProjectedChipOrientation {
  "worklet";
  const resolvedTiltRatio = tiltRatio ?? STAGE_TILT_RATIO;
  const sinTheta = Math.sin(theta);
  const cosTheta = Math.cos(theta);
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const tiltSine = Math.sqrt(1 - resolvedTiltRatio * resolvedTiltRatio);
  const normalX = -sinYaw * sinTheta;
  const normalY = resolvedTiltRatio * cosYaw * sinTheta - tiltSine * cosTheta;
  const pitch = resolvedTiltRatio * cosTheta + tiltSine * cosYaw * sinTheta;
  const roll = Math.atan2(normalX, -normalY);
  const orient =
    Math.atan2(
      (-Math.sin(roll) * cosYaw + Math.cos(roll) * resolvedTiltRatio * sinYaw) / pitch,
      Math.cos(roll) * cosYaw + Math.sin(roll) * resolvedTiltRatio * sinYaw,
    ) - yaw;
  return { roll, orient, pitch };
}

function evaluateEdgeRollPose(
  body: ChipBodySpec,
  rim: RimRollSpec,
  elapsedSec: number,
  stageHeight: number,
  tableCenterY: number,
  tiltRatio: number,
): ChipBodyPose {
  "worklet";
  const passedSec = elapsedSec - body.startSec - body.durationSec;
  const rollProgress = clamp01(passedSec / rim.time);
  const tipProgress = clamp01((passedSec - rim.time) / rim.fall);
  const launch = clamp01((elapsedSec - body.startSec) / body.durationSec);
  const remaining =
    rim.travel * (1 - rollProgress) * (1 - 0.36 * rollProgress) + (1 - launch) * body.radius * 0.75;
  const theta =
    (Math.PI * 0.5 - 0.089 + 0.075 * Math.sin(rim.lean + rollProgress * 10)) *
    (1 - tipProgress ** 1.69);
  const sinTheta = Math.sin(theta);
  const cosTheta = Math.cos(theta);
  const cosYaw = Math.cos(rim.yaw);
  const sinYaw = Math.sin(rim.yaw);
  const tiltSine = Math.sqrt(1 - tiltRatio * tiltRatio);
  const { pitch, roll, orient } = projectChipOrientation(theta, rim.yaw, tiltRatio);
  const pivot = body.radius * (1 - cosTheta);
  const x = body.x - sinYaw * pivot - rim.side * cosYaw * remaining;
  const y =
    body.y +
    cosYaw * pivot -
    rim.side * sinYaw * remaining +
    (1 - launch) ** 2 * ((stageHeight - tableCenterY + 120) / tiltRatio - 107);
  const air = (1 - launch) * (32 + 61 * launch);
  const baseZ = ((body.radius * sinTheta + body.radius * 0.095 * (cosTheta - 1)) * tiltSine) / 0.82;
  return {
    x,
    y,
    z: baseZ + air,
    pitch,
    roll,
    angle: orient - (rim.side * remaining) / body.radius,
    alpha: clamp01(launch * 5),
    rise: sinTheta,
    edge: sinTheta,
    air,
  };
}

function parabolaHop(progress: number): number {
  "worklet";
  return progress > 0 && progress < 1 ? 4 * progress * (1 - progress) : 0;
}

export function evaluateChipBodyPose(
  body: ChipBodySpec,
  elapsedSec: number,
  stageHeight: number,
  tableCenterY: number,
  tiltRatio?: number,
): ChipBodyPose {
  "worklet";
  const resolvedTiltRatio = tiltRatio ?? STAGE_TILT_RATIO;
  const ageSec = elapsedSec - body.hitSec;
  const launch = clamp01((elapsedSec - body.startSec) / body.durationSec);
  if (body.rim && ageSec < 0) {
    return evaluateEdgeRollPose(
      body,
      body.rim,
      elapsedSec,
      stageHeight,
      tableCenterY,
      resolvedTiltRatio,
    );
  }

  const hang = (1 - launch) * (body.height + 141 * launch);
  const x = lerp(body.startX, body.x, launch);
  const y =
    lerp(body.startY, body.y, launch) +
    (1 - launch) ** 2 * ((stageHeight - tableCenterY + 170) / resolvedTiltRatio - body.startY);
  const bounceUnit = Math.max(0, ageSec) / (0.092 * body.speed);
  const bounce = body.hop * (parabolaHop(bounceUnit) + 0.17 * parabolaHop((bounceUnit - 1) / 0.51));
  const isSpin = body.special === "spin";
  const spinProgress =
    isSpin && body.spinSpanSec > 0
      ? clamp01((elapsedSec - body.startSec - body.durationSec) / body.spinSpanSec)
      : 0;

  let theta = 0;
  let phi = body.phase;
  let rotation = 0;

  if (!body.rigid) {
    if (isSpin && ageSec < 0) {
      theta = 0.48 * (1 - spinProgress) ** 0.78;
      phi += body.turn * (8.65 * spinProgress + 4 * spinProgress * spinProgress);
      rotation = body.turn * (3.8 * (1 - spinProgress) ** 2 + 1.22 * (1 - launch));
    } else if (!body.special && ageSec < 0) {
      theta = body.lean * (1 + 0.64 * Math.sin(Math.PI * launch));
      rotation = body.turn * body.kick * (1 - launch);
    } else if (!body.special) {
      const settleRatio = clamp01(ageSec / (0.285 * body.speed));
      theta = body.lean * (1 - settleRatio) ** 2;
      phi += body.turn * (6 * settleRatio + 4 * settleRatio * settleRatio);
    }
  }

  const { pitch, roll, orient } = projectChipOrientation(theta, phi, resolvedTiltRatio);
  const sinTheta = Math.sin(theta);

  return {
    x,
    y,
    z: hang + bounce + sinTheta * body.radius * 0.815,
    air: hang + bounce,
    edge: sinTheta,
    pitch,
    roll,
    angle: orient + rotation,
    alpha: clamp01(launch * 5),
    rise: 0.55 * Math.sin(Math.PI * launch) + sinTheta * 0.7,
  };
}

export function evaluateShowPlaybackTime(
  elapsedSec: number,
  showEndSec: number,
  speed: number,
): number {
  "worklet";
  const safeSpeed = speed > 0 ? speed : 1;
  const tailBoundarySec = (showEndSec + 0.3) / safeSpeed;
  if (elapsedSec <= tailBoundarySec) {
    return elapsedSec * safeSpeed;
  }
  return showEndSec + 0.3 + elapsedSec - tailBoundarySec;
}

export function formatBetChipBreakdown(chipIds: readonly ChipColorIndex[]): string {
  "worklet";
  const displayOrder: readonly ChipColorIndex[] = [5, 4, 3, 2, 1, 0];
  const segments: string[] = [];

  for (const colorIndex of displayOrder) {
    let count = 0;
    for (let index = 0; index < chipIds.length; index += 1) {
      if (chipIds[index] === colorIndex) {
        count += 1;
      }
    }
    if (count > 0) {
      const unitValue = CHIP_VALUES[colorIndex];
      const formattedValue = unitValue >= 1000 ? "1,000" : String(unitValue);
      segments.push(`${formattedValue} × ${count}`);
    }
  }

  return segments.join("   +   ");
}

export function formatBetAmountBreakdown(
  amount: number,
  chipIds: readonly ChipColorIndex[],
): string {
  let total = 0;
  for (let index = 0; index < chipIds.length; index += 1) {
    const chipId = chipIds[index];
    if (chipId !== undefined) {
      total += CHIP_VALUES[chipId];
    }
  }
  if (total === amount) {
    return formatBetChipBreakdown(chipIds);
  }

  let remaining = Math.max(1, Math.floor(amount));
  const displayOrder: readonly ChipColorIndex[] = [5, 4, 3, 2, 1, 0];
  const segments: string[] = [];

  for (const colorIndex of displayOrder) {
    const unitValue = CHIP_VALUES[colorIndex];
    const count = Math.floor(remaining / unitValue);
    if (count > 0) {
      remaining -= count * unitValue;
      const formattedUnit = unitValue >= 1000 ? "1,000" : String(unitValue);
      segments.push(`${formattedUnit} × ${count.toLocaleString("en-US")}`);
    }
  }

  return segments.join("   +   ");
}
