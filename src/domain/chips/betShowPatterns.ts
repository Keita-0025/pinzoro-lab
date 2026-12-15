import type { ChipColorIndex, ThrowStyleId } from "./betMotion.data";
import {
  buildChipBody,
  type ChipBodySpec,
  generateTableSites,
  pickRandom,
  randomBetween,
  TABLE_LIMIT_Y,
} from "./betShowBody";

export function createOpeningBodies(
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

export function createGroupedBodies(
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

export function createEdgeBodies(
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

export function createScatteredBodies(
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
