import {
  type BetTierIndex,
  type ChipColorIndex,
  PARTICLE_TONES,
  type StageModeId,
  type ThrowStyleId,
  TIER_CHIP_RADII,
  TIER_TAIL_DURATIONS,
} from "./betMotion.data";

interface ChipFaceSeed {
  readonly angle: number;
  readonly light: number;
}

export interface RimRollSpec {
  readonly yaw: number;
  readonly side: -1 | 1;
  readonly time: number;
  readonly fall: number;
  readonly travel: number;
  readonly lean: number;
}

export interface ChipBodySpec {
  readonly ids: readonly ChipColorIndex[];
  readonly x: number;
  readonly y: number;
  readonly startX: number;
  readonly startY: number;
  readonly startSec: number;
  readonly durationSec: number;
  readonly rigid: boolean;
  readonly special: "" | "roll" | "spin";
  readonly radius: number;
  readonly order: number;
  readonly hitSec: number;
  readonly height: number;
  readonly stackStep: number;
  readonly speed: number;
  readonly turn: -1 | 1;
  readonly phase: number;
  readonly lean: number;
  readonly hop: number;
  readonly kick: number;
  readonly faces: readonly ChipFaceSeed[];
  readonly rim: RimRollSpec | null;
  readonly spinSpanSec: number;
}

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

interface TablePoint {
  readonly x: number;
  readonly y: number;
}

interface BuildUnitInput {
  readonly chipIds: readonly ChipColorIndex[];
  readonly x: number;
  readonly y: number;
  readonly startX: number;
  readonly startY: number;
  readonly startSec: number;
  readonly durationSec: number;
  readonly rigid: boolean;
  readonly special: "" | "roll" | "spin";
  readonly radius: number;
  readonly stackStep: number;
  readonly order: number;
  readonly side: -1 | 1;
  readonly rng: () => number;
}

const TAU = Math.PI * 2;
const TABLE_LIMIT_Y = 104;

function randomBetween(minValue: number, maxValue: number, rng: () => number): number {
  return minValue + (maxValue - minValue) * rng();
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length));
  const selected = items[index];
  if (selected === undefined) {
    throw new Error("選択肢が空です");
  }
  return selected;
}

export function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(randomBetween(0, index + 1, rng));
    const currentItem = items[index];
    const swapItem = items[swapIndex];
    if (currentItem !== undefined && swapItem !== undefined) {
      items[index] = swapItem;
      items[swapIndex] = currentItem;
    }
  }
  return items;
}

function generateTableSites(
  count: number,
  minX: number,
  maxX: number,
  limitY: number,
  chipRadius: number,
  rng: () => number,
): TablePoint[] {
  for (let pass = 0; pass < 25; pass += 1) {
    const placed: TablePoint[] = [];
    for (let attempt = 0; attempt < 110 && placed.length < count; attempt += 1) {
      const candidateX = randomBetween(minX, maxX, rng);
      const candidateY = randomBetween(-limitY, limitY, rng);
      const isSpaced = placed.every(
        (point) => Math.hypot(point.x - candidateX, point.y - candidateY) >= 2.03 * chipRadius,
      );
      if (isSpaced) {
        placed.push({ x: candidateX, y: candidateY });
      }
    }
    if (placed.length === count) {
      return placed;
    }
  }

  const columns = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, index) => ({
    x: (minX + maxX) * 0.5 + (Math.floor(index / 2) - (columns - 1) / 2) * 2.06 * chipRadius,
    y: (index % 2 === 1 ? 1 : -1) * chipRadius * 1.07,
  }));
}

function buildChipBody(input: BuildUnitInput): ChipBodySpec {
  const { rng, rigid, special, radius, x, y, startSec, durationSec, side } = input;
  const height = randomBetween(31, 64, rng);
  const speed = randomBetween(0.82, 1.14, rng);
  const faces: ChipFaceSeed[] = input.chipIds.map(() => ({
    angle: randomBetween(-0.49, 0.49, rng),
    light: randomBetween(-0.78, 0.78, rng),
  }));

  let hitSec = startSec + durationSec;
  let rim: RimRollSpec | null = null;
  let spinSpanSec = 0;

  if (special === "roll") {
    const yaw = -side * randomBetween(0.91, 1.06, rng);
    const time = randomBetween(0.37, 0.53, rng);
    const fall = randomBetween(0.16, 0.215, rng);
    const travel = Math.min(
      3.35 * radius,
      (107 - y - radius * Math.cos(yaw)) / Math.abs(Math.sin(yaw)),
    );
    rim = { yaw, side, time, fall, travel, lean: randomBetween(0, TAU, rng) };
    hitSec += time + fall;
  } else if (special === "spin") {
    spinSpanSec = randomBetween(0.51, 0.74, rng);
    hitSec += spinSpanSec;
  }

  return {
    ids: [...input.chipIds],
    x,
    y,
    startX: input.startX,
    startY: input.startY,
    startSec,
    durationSec,
    rigid,
    special,
    radius,
    order: input.order,
    hitSec,
    height,
    stackStep: input.stackStep,
    speed,
    turn: pickRandom([-1, 1] as const, rng),
    phase: randomBetween(0, TAU, rng),
    lean: rigid ? 0 : randomBetween(0.075, 0.27, rng),
    hop: rigid ? randomBetween(0.5, 1.35, rng) : radius * randomBetween(0.035, 0.075, rng),
    kick: rigid ? 0 : randomBetween(0.2, 1.42, rng),
    faces,
    rim,
    spinSpanSec,
  };
}

function createOpeningBodies(
  radius: number,
  stackStep: number,
  side: -1 | 1,
  rng: () => number,
): ChipBodySpec[] {
  const openingGroups: readonly {
    readonly ids: readonly ChipColorIndex[];
    readonly x: number;
    readonly y: number;
    readonly baseAngle: number;
  }[] = [
    { ids: [5, 5, 5], x: -236, y: -45, baseAngle: -0.16 },
    { ids: [4], x: -162, y: 66, baseAngle: 0.19 },
    { ids: [4, 5], x: 239, y: 25, baseAngle: -0.22 },
  ];

  return openingGroups.map((group, index) => {
    const baseBody = buildChipBody({
      chipIds: group.ids,
      x: group.x,
      y: group.y,
      startX: 0,
      startY: 0,
      startSec: 0,
      durationSec: 0.27,
      rigid: true,
      special: "",
      radius,
      stackStep,
      order: index,
      side,
      rng,
    });
    return {
      ...baseBody,
      faces: baseBody.faces.map((_, faceIndex) => ({
        angle: group.baseAngle + 0.11 * faceIndex,
        light: 0.2,
      })),
    };
  });
}

function createGroupedBodies(
  chipIds: readonly ChipColorIndex[],
  dropCount: number,
  radius: number,
  stackStep: number,
  side: -1 | 1,
  rng: () => number,
): ChipBodySpec[] {
  const bodies: ChipBodySpec[] = [];
  const baseX = dropCount > 0 ? randomBetween(-188, -137, rng) : randomBetween(-42, 42, rng);
  const baseY = randomBetween(-23, 22, rng);
  const throwDuration = randomBetween(0.295, 0.35, rng);
  const flowX = randomBetween(66, 100, rng);
  const keepCount = chipIds.length - dropCount;

  bodies.push(
    buildChipBody({
      chipIds: chipIds.slice(0, keepCount),
      x: side * baseX,
      y: baseY,
      startX: side * (baseX - flowX),
      startY: baseY + 46,
      startSec: 0,
      durationSec: throwDuration,
      rigid: true,
      special: "",
      radius,
      stackStep,
      order: 0,
      side,
      rng,
    }),
  );

  if (dropCount > 0) {
    const places = generateTableSites(
      dropCount,
      baseX + 2.39 * radius,
      Math.min(238, baseX + 2.64 * radius + dropCount * 71),
      TABLE_LIMIT_Y * 0.92,
      radius,
      rng,
    ).sort((left, right) => left.x - right.x);

    for (let index = 0; index < dropCount; index += 1) {
      const point = places[index];
      const chipId = chipIds[keepCount + index];
      if (!point || chipId === undefined) continue;
      const startX = baseX - flowX + 2.08 * radius + (point.x - baseX - 2.08 * radius) * 0.38;
      bodies.push(
        buildChipBody({
          chipIds: [chipId],
          x: side * point.x,
          y: point.y,
          startX: side * startX,
          startY: point.y * 0.74 + 53,
          startSec: randomBetween(0, 0.042, rng),
          durationSec: throwDuration + randomBetween(-0.059, 0.034, rng) + index * 0.021,
          rigid: false,
          special: "",
          radius,
          stackStep,
          order: bodies.length,
          side,
          rng,
        }),
      );
    }
  }

  return bodies;
}

function createEdgeBodies(
  chipIds: ChipColorIndex[],
  kind: "roll" | "spin",
  radius: number,
  stackStep: number,
  side: -1 | 1,
  rng: () => number,
): ChipBodySpec[] {
  const highestChip = Math.max(...chipIds) as ChipColorIndex;
  const highestIndex = chipIds.indexOf(highestChip);
  if (highestIndex >= 0) {
    const [extracted] = chipIds.splice(highestIndex, 1);
    if (extracted !== undefined) {
      chipIds.push(extracted);
    }
  }

  const bodies: ChipBodySpec[] = [];
  const totalCount = chipIds.length;
  const pileCount = Math.min(totalCount - 1, pickRandom([2, 2, 3] as const, rng));
  const spots = generateTableSites(pileCount, -235, -73, TABLE_LIMIT_Y * 0.83, radius, rng);
  const restChips = chipIds.slice(0, -1);

  for (let index = 0; index < pileCount; index += 1) {
    const point = spots[index];
    if (!point) continue;
    const pileChips = restChips.filter((_, chipIndex) => chipIndex % pileCount === index);
    if (pileChips.length === 0) continue;
    bodies.push(
      buildChipBody({
        chipIds: pileChips,
        x: side * point.x,
        y: point.y,
        startX: side * (point.x - 54),
        startY: point.y + 72,
        startSec: index * 0.052,
        durationSec: randomBetween(0.253, 0.31, rng),
        rigid: pileChips.length > 1,
        special: "",
        radius,
        stackStep,
        order: bodies.length,
        side,
        rng,
      }),
    );
  }

  const featureChip = chipIds[totalCount - 1];
  if (featureChip !== undefined) {
    const featureX = side * randomBetween(157, 204, rng);
    const featureY = kind === "roll" ? randomBetween(-65, -32, rng) : randomBetween(10, 39, rng);
    bodies.push(
      buildChipBody({
        chipIds: [featureChip],
        x: featureX,
        y: featureY,
        startX: featureX - side * 86,
        startY: featureY + 54,
        startSec: randomBetween(0.025, 0.101, rng),
        durationSec: 0.27,
        rigid: false,
        special: kind,
        radius,
        stackStep,
        order: bodies.length,
        side,
        rng,
      }),
    );
  }

  return bodies;
}

function nextScatterDelay(
  kind: ThrowStyleId,
  chipIndex: number,
  totalCount: number,
  rng: () => number,
): number {
  if (kind === "pause") return randomBetween(0.085, 0.26, rng);
  if (kind === "waves" && chipIndex === Math.ceil(totalCount / 2)) {
    return randomBetween(0.16, 0.32, rng);
  }
  if (kind === "cascade") return randomBetween(0.058, 0.119, rng);
  return randomBetween(0.003, 0.018, rng);
}

function createScatteredBodies(
  chipIds: readonly ChipColorIndex[],
  kind: ThrowStyleId,
  radius: number,
  stackStep: number,
  side: -1 | 1,
  rng: () => number,
): ChipBodySpec[] {
  const points = generateTableSites(chipIds.length, -247, 247, TABLE_LIMIT_Y, radius, rng);
  if (kind === "cascade") {
    points.sort((left, right) => side * (left.x - right.x));
  }

  const bodies: ChipBodySpec[] = [];
  let startSec = 0;

  for (let index = 0; index < chipIds.length; index += 1) {
    if (index > 0) {
      startSec += nextScatterDelay(kind, index, chipIds.length, rng);
    }
    const point = points[index];
    const chipId = chipIds[index];
    if (!point || chipId === undefined) continue;
    const startX =
      kind === "pause"
        ? point.x * 0.56 + randomBetween(-61, 61, rng)
        : point.x * 0.78 + side * randomBetween(61, 110, rng);
    bodies.push(
      buildChipBody({
        chipIds: [chipId],
        x: point.x,
        y: point.y,
        startX,
        startY: point.y * 0.76 + randomBetween(60, 98, rng),
        startSec,
        durationSec: randomBetween(0.25, 0.34, rng),
        rigid: false,
        special: "",
        radius,
        stackStep,
        order: bodies.length,
        side,
        rng,
      }),
    );
  }

  return bodies;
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
