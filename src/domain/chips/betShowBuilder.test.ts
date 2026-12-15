import { describe, expect, it } from "vitest";
import type { ChipColorIndex } from "./betMotion.data";
import { buildChipBody, generateTableSites, pickRandom, shuffleInPlace } from "./betShowBody";
import { buildBetShowFromChips } from "./betShowBuilder";
import {
  createEdgeBodies,
  createGroupedBodies,
  createOpeningBodies,
  createScatteredBodies,
} from "./betShowPatterns";

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("betShowBody", () => {
  it("shuffleInPlace は要素集合を保ちつつ順序を入れ替える", () => {
    const original = [0, 1, 2, 3, 4, 5, 6, 7];
    const items = [...original];
    const returned = shuffleInPlace(items, createSeededRng(42));

    expect(returned).toBe(items);
    expect([...items].sort((a, b) => a - b)).toEqual(original);
    expect(items).not.toEqual(original);
  });

  it("pickRandom は空配列で例外を送出する", () => {
    expect(() => pickRandom([], () => 0.5)).toThrow("選択肢が空です");
  });

  it("generateTableSites は余裕があれば最小距離 2.03 * radius を満たし、過密時はグリッドにフォールバックする", () => {
    const spaced = generateTableSites(4, -220, 220, 100, 30, createSeededRng(7));
    expect(spaced).toHaveLength(4);
    for (let i = 0; i < spaced.length; i += 1) {
      for (let j = i + 1; j < spaced.length; j += 1) {
        const a = spaced[i];
        const b = spaced[j];
        expect(a).toBeDefined();
        expect(b).toBeDefined();
        if (a && b) {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2.03 * 30 - 1e-9);
        }
      }
    }

    const crowded = generateTableSites(6, 0, 10, 10, 44, createSeededRng(7));
    expect(crowded).toHaveLength(6);
    expect(crowded[0]?.y).toBeCloseTo(-44 * 1.07);
    expect(crowded[1]?.y).toBeCloseTo(44 * 1.07);
  });

  it("buildChipBody は rigid / roll / spin に応じて hitSec・rim・spinSpanSec を計算する", () => {
    const rigidBody = buildChipBody({
      chipIds: [1, 2],
      x: 10,
      y: 20,
      startX: -10,
      startY: 50,
      startSec: 0.1,
      durationSec: 0.3,
      rigid: true,
      special: "",
      radius: 40,
      stackStep: 7,
      order: 0,
      side: 1,
      rng: createSeededRng(1),
    });
    expect(rigidBody.lean).toBe(0);
    expect(rigidBody.kick).toBe(0);
    expect(rigidBody.rim).toBeNull();
    expect(rigidBody.spinSpanSec).toBe(0);
    expect(rigidBody.hitSec).toBeCloseTo(0.4);

    const looseBody = buildChipBody({
      chipIds: [3],
      x: 10,
      y: 20,
      startX: -10,
      startY: 50,
      startSec: 0.1,
      durationSec: 0.3,
      rigid: false,
      special: "",
      radius: 40,
      stackStep: 7,
      order: 1,
      side: 1,
      rng: createSeededRng(2),
    });
    expect(looseBody.lean).toBeGreaterThan(0);
    expect(looseBody.kick).toBeGreaterThan(0);

    const rollBody = buildChipBody({
      chipIds: [5],
      x: 120,
      y: -40,
      startX: 40,
      startY: 10,
      startSec: 0.05,
      durationSec: 0.27,
      rigid: false,
      special: "roll",
      radius: 40,
      stackStep: 7,
      order: 2,
      side: 1,
      rng: createSeededRng(3),
    });
    expect(rollBody.rim).not.toBeNull();
    expect(rollBody.spinSpanSec).toBe(0);
    expect(rollBody.hitSec).toBeCloseTo(
      0.05 + 0.27 + (rollBody.rim?.time ?? 0) + (rollBody.rim?.fall ?? 0),
    );

    const spinBody = buildChipBody({
      chipIds: [5],
      x: 120,
      y: 20,
      startX: 40,
      startY: 70,
      startSec: 0.05,
      durationSec: 0.27,
      rigid: false,
      special: "spin",
      radius: 40,
      stackStep: 7,
      order: 3,
      side: -1,
      rng: createSeededRng(4),
    });
    expect(spinBody.rim).toBeNull();
    expect(spinBody.spinSpanSec).toBeGreaterThanOrEqual(0.51);
    expect(spinBody.hitSec).toBeCloseTo(0.05 + 0.27 + spinBody.spinSpanSec);
  });
});

describe("betShowPatterns & buildBetShowFromChips", () => {
  it("createOpeningBodies は固定3グループと段階的な face angle を生成する", () => {
    const bodies = createOpeningBodies(44, 7.8, 1, createSeededRng(10));
    expect(bodies).toHaveLength(3);
    expect(bodies.map((body) => body.ids)).toEqual([[5, 5, 5], [4], [4, 5]]);
    expect(bodies[0]?.faces.map((face) => face.angle)).toEqual([-0.16, -0.05, 0.06]);
  });

  it("createGroupedBodies はスタック本体とドロップ分の単体チップへ分割する", () => {
    const chips: ChipColorIndex[] = [1, 2, 3, 4, 5];
    const bodies = createGroupedBodies(chips, 2, 40, 7, 1, createSeededRng(11));
    expect(bodies).toHaveLength(3);
    expect(bodies[0]?.ids).toEqual([1, 2, 3]);
    expect(bodies[0]?.rigid).toBe(true);
    expect(bodies[1]?.ids).toEqual([4]);
    expect(bodies[2]?.ids).toEqual([5]);
  });

  it("createEdgeBodies は最高額チップを末尾の特殊演出チップとして抽出する", () => {
    const chips: ChipColorIndex[] = [1, 5, 2, 3, 2];
    const bodies = createEdgeBodies([...chips], "roll", 40, 7, 1, createSeededRng(12));
    const feature = bodies[bodies.length - 1];
    expect(feature?.ids).toEqual([5]);
    expect(feature?.special).toBe("roll");
    expect(feature?.rim).not.toBeNull();
  });

  it("createScatteredBodies は waves / pause / slam で遅延特性を切り替え、単調増加の開始時刻を返す", () => {
    const chips: ChipColorIndex[] = [0, 1, 2, 3, 4, 5];
    const waves = createScatteredBodies(chips, "waves", 40, 7, 1, createSeededRng(13));
    const pause = createScatteredBodies(chips, "pause", 40, 7, 1, createSeededRng(13));
    const slam = createScatteredBodies(chips, "slam", 40, 7, 1, createSeededRng(13));

    const waveGap = (waves[3]?.startSec ?? 0) - (waves[2]?.startSec ?? 0);
    expect(waveGap).toBeGreaterThanOrEqual(0.16);
    expect(pause[5]?.startSec ?? 0).toBeGreaterThan(slam[5]?.startSec ?? 0);
    for (let i = 1; i < waves.length; i += 1) {
      expect(waves[i]?.startSec).toBeGreaterThanOrEqual(waves[i - 1]?.startSec ?? 0);
    }
  });

  it("buildBetShowFromChips は昇順 pulses・endSec・lengthSec・126個のパーティクルを返す", () => {
    const show = buildBetShowFromChips(5000, 3, "drop2", [1, 2, 3, 4, 5], createSeededRng(99));
    expect(show.bodies).toHaveLength(3);
    expect(show.pulses).toHaveLength(3);
    expect(show.particles).toHaveLength(126);
    for (let i = 1; i < show.pulses.length; i += 1) {
      expect(show.pulses[i]?.timeSec).toBeGreaterThanOrEqual(show.pulses[i - 1]?.timeSec ?? 0);
    }
    expect(show.endSec).toBe(show.pulses[show.pulses.length - 1]?.timeSec);
    expect(show.lengthSec).toBeGreaterThan(show.endSec);
  });
});
