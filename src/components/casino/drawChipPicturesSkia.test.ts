import type { SkPath } from "@shopify/react-native-skia";
import { describe, expect, it, vi } from "vitest";
import { BET_AMOUNTS, type ChipColorIndex } from "@/domain/chips/betMotion.data";
import type { CasinoSkiaFonts } from "./skiaPrimitives";

const { createPictureMock } = vi.hoisted(() => {
  let pictureCounter = 0;
  const mockCanvas = {
    save: () => undefined,
    translate: () => undefined,
    scale: () => undefined,
    drawCircle: () => undefined,
    restore: () => undefined,
  };
  return {
    createPictureMock: vi.fn((draw: (canvas: typeof mockCanvas) => void) => {
      draw(mockCanvas);
      pictureCounter += 1;
      return { id: pictureCounter };
    }),
  };
});

vi.mock("@shopify/react-native-skia", () => ({
  createPicture: createPictureMock,
}));

vi.mock("./drawChipSkia", () => ({
  drawChipSkia: vi.fn(),
}));

vi.mock("./skiaPrimitives", () => ({
  createRadialShader: vi.fn(() => ({})),
  makeFillPaint: vi.fn(() => ({})),
}));

import { createRackChipPicture, createSingleChipPicture } from "./drawChipPicturesSkia";

function createFakeFonts(): CasinoSkiaFonts {
  return {} as CasinoSkiaFonts;
}

function createFakeSpadePath(): SkPath {
  return {} as SkPath;
}

describe("drawChipPicturesSkia module cache", () => {
  it("createRackChipPictureは同一チップ構成で同じSkPictureインスタンスを再利用し別構成は別生成する", () => {
    const fonts = createFakeFonts();
    const spadePath = createFakeSpadePath();

    const firstPass = BET_AMOUNTS.map((amount) => createRackChipPicture(amount, fonts, spadePath));
    const uniqueIds = new Set(firstPass);
    expect(uniqueIds.size).toBe(BET_AMOUNTS.length);

    for (let index = 0; index < BET_AMOUNTS.length; index += 1) {
      const amount = BET_AMOUNTS[index];
      if (amount === undefined) continue;
      expect(createRackChipPicture(amount, fonts, spadePath)).toBe(firstPass[index]);
    }

    const customZero = createRackChipPicture(0, fonts, spadePath);
    expect(createRackChipPicture(-50, fonts, spadePath)).toBe(customZero);
    expect(createRackChipPicture(1, fonts, spadePath)).toBe(customZero);
    expect(createRackChipPicture(75, fonts, spadePath)).not.toBe(customZero);

    const withNullSpadeFirst = createRackChipPicture(500, fonts, null);
    const withNullSpadeSecond = createRackChipPicture(500, fonts, null);
    expect(withNullSpadeSecond).toBe(withNullSpadeFirst);
    expect(withNullSpadeFirst).not.toBe(createRackChipPicture(500, fonts, spadePath));

    const otherFonts = createFakeFonts();
    expect(createRackChipPicture(500, otherFonts, spadePath)).not.toBe(
      createRackChipPicture(500, fonts, spadePath),
    );
  });

  it("createSingleChipPictureは同一チップ色と正規化後枚数で再利用し境界値や別キーを正しく扱う", () => {
    const fonts = createFakeFonts();
    const spadePath = createFakeSpadePath();
    const chipIndices: readonly ChipColorIndex[] = [0, 1, 2, 3, 4, 5];

    const depth1Pictures = chipIndices.map((chipIndex) =>
      createSingleChipPicture(chipIndex, 1, fonts, spadePath),
    );
    expect(new Set(depth1Pictures).size).toBe(chipIndices.length);

    const depth2Chip0 = createSingleChipPicture(0, 2, fonts, spadePath);
    const depth3Chip0 = createSingleChipPicture(0, 3, fonts, spadePath);
    expect(depth2Chip0).not.toBe(depth1Pictures[0]);
    expect(depth3Chip0).not.toBe(depth1Pictures[0]);
    expect(depth3Chip0).not.toBe(depth2Chip0);

    expect(createSingleChipPicture(0, 0, fonts, spadePath)).toBe(depth1Pictures[0]);
    expect(createSingleChipPicture(0, -1, fonts, spadePath)).toBe(depth1Pictures[0]);
    expect(createSingleChipPicture(0, Number.NEGATIVE_INFINITY, fonts, spadePath)).toBe(
      depth1Pictures[0],
    );
    expect(createSingleChipPicture(0, Number.NaN, fonts, spadePath)).toBe(depth1Pictures[0]);
    expect(createSingleChipPicture(0, 1.5, fonts, spadePath)).toBe(depth1Pictures[0]);
    expect(createSingleChipPicture(0, 2.9, fonts, spadePath)).toBe(depth2Chip0);
    expect(createSingleChipPicture(0, 5, fonts, spadePath)).toBe(depth3Chip0);
    expect(createSingleChipPicture(0, Number.POSITIVE_INFINITY, fonts, spadePath)).toBe(
      depth3Chip0,
    );

    const otherSpadePath = createFakeSpadePath();
    expect(createSingleChipPicture(0, 2, fonts, otherSpadePath)).not.toBe(depth2Chip0);
    expect(createSingleChipPicture(0, 2, createFakeFonts(), spadePath)).not.toBe(depth2Chip0);
  });
});
