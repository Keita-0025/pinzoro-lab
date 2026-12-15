import {
  type BetTierIndex,
  type ChipColorIndex,
  PARTICLE_TONES,
  type StageModeId,
  TIER_CHIP_RADII,
  TIER_TAIL_DURATIONS,
} from "./betMotion.data";
import { type ChipBodySpec, pickRandom, randomBetween, shuffleInPlace, TAU } from "./betShowBody";
import {
  createEdgeBodies,
  createGroupedBodies,
  createOpeningBodies,
  createScatteredBodies,
} from "./betShowPatterns";

interface LandingPulse {
  readonly timeSec: number;
  readonly x: number;
  readonly y: number;
}

interface CelebrationParticle {
  readonly unit: number;
  readonly x: number;
  readonly angle: number;
  readonly spin: number;
  readonly width: number;
  readonly speed: number;
  readonly tone: string;
  readonly delay: number;
}

export interface BetShow {
  readonly amount: number;
  readonly tier: BetTierIndex;
  readonly mode: StageModeId;
  readonly bodies: readonly ChipBodySpec[];
  readonly pulses: readonly LandingPulse[];
  readonly endSec: number;
  readonly lengthSec: number;
  readonly particles: readonly CelebrationParticle[];
}

export function buildBetShowFromChips(
  amount: number,
  tier: BetTierIndex,
  mode: StageModeId,
  baseChipIds: readonly ChipColorIndex[],
  rng: () => number,
): BetShow {
  const chipIds = shuffleInPlace([...baseChipIds], rng);
  const side = pickRandom([-1, 1] as const, rng);
  const radius = TIER_CHIP_RADII[tier] ?? 44;
  const stackStep = radius * 0.179;

  let bodies: ChipBodySpec[];
  if (mode === "opening" && amount === 5000) {
    bodies = createOpeningBodies(radius, stackStep, side, rng);
  } else if (mode === "opening" || mode === "stack" || mode.startsWith("drop")) {
    const rawDrop = mode.startsWith("drop") ? Number(mode.slice(4)) : 0;
    const dropCount = Math.min(rawDrop, Math.max(0, chipIds.length - 1));
    bodies = createGroupedBodies(chipIds, dropCount, radius, stackStep, side, rng);
  } else if (mode === "roll" || mode === "spin") {
    bodies = createEdgeBodies(chipIds, mode, radius, stackStep, side, rng);
  } else {
    bodies = createScatteredBodies(chipIds, mode, radius, stackStep, side, rng);
  }

  const pulses: LandingPulse[] = bodies
    .map((body) => ({ timeSec: body.hitSec, x: body.x, y: body.y }))
    .sort((left, right) => left.timeSec - right.timeSec);
  const lastPulse = pulses[pulses.length - 1];
  const endSec = lastPulse ? lastPulse.timeSec : 0.27;
  const tailDuration = TIER_TAIL_DURATIONS[tier] ?? 0.41;

  const particles: CelebrationParticle[] = Array.from({ length: 126 }, () => ({
    unit: rng(),
    x: randomBetween(-40, 840, rng),
    angle: randomBetween(0, TAU, rng),
    spin: randomBetween(-10, 10, rng),
    width: randomBetween(1.6, 6.2, rng),
    speed: randomBetween(0.6, 1.4, rng),
    tone: pickRandom(PARTICLE_TONES, rng),
    delay: randomBetween(0.08, 0.93, rng),
  }));

  return {
    amount,
    tier,
    mode,
    bodies,
    pulses,
    endSec,
    lengthSec: endSec + tailDuration,
    particles,
  };
}
