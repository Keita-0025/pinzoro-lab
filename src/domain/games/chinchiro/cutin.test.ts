import { describe, expect, it } from "vitest";
import {
  enumeratePossibleRolls,
  pickCutinMessage,
  resolveVitaSpinMsPerFace,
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

const ALL_216_ROLLS = enumeratePossibleRolls([null, null, null]);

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
    expect(ALL_216_ROLLS).toHaveLength(216);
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

  it("全11種のカットイン速度定義（固定値および負の系ランダムレンジ）が正確である", () => {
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

  it("全レパートリーに役名や英語が含まれず、必須6キーワードと文言重複防止を満たす", () => {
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

    const messages = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const picked = pickCutinMessage("rainbow", () => 0, messages);
      expect(picked).not.toBeNull();
      if (picked !== null) messages.add(picked);
    }
    expect(messages.size).toBe(4);
    expect(pickCutinMessage("rainbow", () => 0, messages)).toBeNull();
  });
});
