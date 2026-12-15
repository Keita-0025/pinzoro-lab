import { describe, expect, it } from "vitest";
import {
  enumeratePossibleRolls,
  pickBayesianCompatibleRoll,
  pickCutinMessage,
  resolveVitaSpinMsPerFace,
  satisfiesAllCutinPromises,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  CUTIN_INPUT_GUARD_MS,
  CUTIN_KINDS,
  type CutinKind,
  DEFAULT_VITA_MS_PER_FACE,
  NORMAL_REEL_MS_PER_FACE,
  VITA_SYMBOLS_PER_SEC,
} from "@/domain/games/chinchiro/cutin.data";
import { type DiceRoll, evaluateHand } from "@/domain/games/chinchiro/rules";

const ALL_216_ROLLS: readonly DiceRoll[] = enumeratePossibleRolls([null, null, null]);

const FORBIDDEN_HAND_TERMS = ["ピンゾロ", "ヒフミ", "シゴロ", "アラシ", "出目"] as const;
const REQUIRED_KEYWORDS = [
  "激アツ",
  "チャンス",
  "もしや、、、",
  "怪しい",
  "ヤバい",
  "今、じゃーない",
] as const;

describe("cutin.data definitions and repertoires", () => {
  it("11種すべてのカットイン定義と基本定数が仕様どおりに揃っている", () => {
    expect(CUTIN_KINDS).toHaveLength(11);
    expect(CUTIN_INPUT_GUARD_MS).toBe(350);
    expect(NORMAL_REEL_MS_PER_FACE).toBe(75);
    expect(VITA_SYMBOLS_PER_SEC).toBe(7.0);
    expect(DEFAULT_VITA_MS_PER_FACE).toBe(143);

    for (const kind of CUTIN_KINDS) {
      const def = CUTIN_DEFINITIONS[kind];
      expect(def.kind).toBe(kind);
      expect(def.durationMs).toBeGreaterThanOrEqual(1100);
      expect(def.durationMs).toBeLessThanOrEqual(1300);
      expect(def.repertoire).toHaveLength(4);
    }
  });

  it("全11種のビタ押し速度仕様（固定値および負の系ランダムレンジ）が正確である", () => {
    const expectedFixed: Readonly<Record<string, number>> = {
      blue: 105,
      green: 112,
      yellow: 120,
      red: 130,
      rainbow: 142,
      vip_hip: 150,
      vip_cleavage: 150,
      vip_mpose: 158,
    };

    for (const [kind, ms] of Object.entries(expectedFixed)) {
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0)).toBe(ms);
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0.999)).toBe(ms);
    }

    const expectedRanges: Readonly<Record<string, readonly [number, number]>> = {
      gray: [92, 106],
      black: [84, 98],
      blood: [76, 90],
    };

    for (const [kind, [min, max]] of Object.entries(expectedRanges)) {
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0)).toBe(min);
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0.999999)).toBe(max);
      for (let step = 0; step <= 20; step++) {
        const speed = resolveVitaSpinMsPerFace(kind as CutinKind, () => step / 21);
        expect(Number.isInteger(speed)).toBe(true);
        expect(speed).toBeGreaterThanOrEqual(min);
        expect(speed).toBeLessThanOrEqual(max);
      }
    }

    expect(resolveVitaSpinMsPerFace(null)).toBe(DEFAULT_VITA_MS_PER_FACE);
  });

  it("全レパートリーに役名や英語が含まれず、必須6キーワードをすべて網羅する", () => {
    const allTexts = CUTIN_KINDS.flatMap((kind) => [...CUTIN_DEFINITIONS[kind].repertoire]);

    for (const text of allTexts) {
      for (const forbidden of FORBIDDEN_HAND_TERMS) {
        expect(text).not.toContain(forbidden);
      }
      expect(text).not.toMatch(/[A-Za-z]/);
    }

    for (const keyword of REQUIRED_KEYWORDS) {
      expect(allTexts.some((text) => text.includes(keyword))).toBe(true);
    }

    expect(CUTIN_DEFINITIONS.blue.repertoire).toEqual([
      "チャンス？",
      "もしや、、、",
      "気配アリ",
      "悪くない流れ",
    ]);
    expect(CUTIN_DEFINITIONS.vip_mpose.repertoire).toEqual([
      "禁断の領域",
      "すべてを賭けろ",
      "天国か地獄か、己の腕次第",
      "震えて押せ",
    ]);
    expect(CUTIN_DEFINITIONS.blood.repertoire).toEqual([
      "ヤバい！！逃げろ！！",
      "今、じゃーない…！！",
      "終わりの気配",
      "最悪が来る…",
    ]);
  });
});

it("演出上の正役保証を外し、血の支持集合と文言重複防止を保つ", () => {
  for (const roll of ALL_216_ROLLS) {
    const hand = evaluateHand(roll);
    expect(satisfiesAllCutinPromises(hand, ["rainbow", "vip_mpose"])).toBe(true);
    expect(satisfiesAllCutinPromises(hand, ["blood"])).toBe(hand.rank <= 0 || hand.rank >= 70);
    expect(satisfiesAllCutinPromises(hand, ["blood", "vip_hip"])).toBe(
      hand.rank < 0 || hand.rank >= 70,
    );
  }
  const messages = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const picked = pickCutinMessage("rainbow", () => 0, messages);
    expect(picked).not.toBeNull();
    if (picked !== null) messages.add(picked);
  }
  expect(messages.size).toBe(4);
  expect(pickCutinMessage("rainbow", () => 0, messages)).toBeNull();
  expect(
    pickBayesianCompatibleRoll(
      [
        [1, 2, 3],
        [4, 5, 6],
      ],
      () => 1,
    ),
  ).toEqual([4, 5, 6]);
});
