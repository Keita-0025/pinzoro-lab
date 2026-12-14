import { createPicture, type SkPath, type SkPicture } from "@shopify/react-native-skia";
import { getChipIdsForBetAmount } from "@/domain/chips/betMotion";
import type { ChipColorIndex } from "@/domain/chips/betMotion.data";
import { drawChipSkia } from "./drawChipSkia";
import { type CasinoSkiaFonts, createRadialShader, makeFillPaint } from "./skiaPrimitives";

export function createRackChipPicture(
  amount: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): SkPicture {
  const sortedIds = [...getChipIdsForBetAmount(amount)].sort((left, right) => left - right);
  const chipCount = sortedIds.length;

  return createPicture(
    (canvas) => {
      for (let index = 0; index < chipCount; index += 1) {
        const chipIndex = sortedIds[index];
        if (chipIndex === undefined) continue;
        const offset = index - (chipCount - 1) / 2;
        const chipX = 82 + offset * (chipCount > 4 ? 12 : 17);
        const chipY = 55 - offset * 6;

        canvas.save();
        canvas.translate(chipX + 2, chipY + 8);
        canvas.scale(1, 0.8);
        canvas.drawCircle(
          0,
          0,
          44,
          makeFillPaint(createRadialShader(0, 0, 44, ["#00000088", "#00000044", "#00000000"])),
        );
        canvas.restore();

        drawChipSkia(
          canvas,
          {
            chipIndex,
            x: chipX,
            y: chipY,
            radius: 42,
            pitch: 0.8,
            spin: offset * 0.15,
            roll: offset * 0.061,
            light: 0.22,
            compact: true,
          },
          fonts,
          spadePath,
        );
      }
    },
    { width: 164, height: 110 },
  );
}

export function createSingleChipPicture(
  chipIndex: ChipColorIndex,
  stackDepth: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): SkPicture {
  const clampedDepth = Math.max(1, Math.min(3, stackDepth));

  return createPicture(
    (canvas) => {
      canvas.save();
      canvas.translate(54, 62);
      canvas.scale(1, 0.78);
      canvas.drawCircle(
        0,
        6,
        46,
        makeFillPaint(
          createRadialShader(0, 6, 46, ["#000000cc", "#00000088", "#00000022", "#00000000"]),
        ),
      );
      canvas.restore();

      for (let layer = 0; layer < clampedDepth; layer += 1) {
        const isTop = layer === clampedDepth - 1;
        drawChipSkia(
          canvas,
          {
            chipIndex,
            x: 52,
            y: 56 - layer * 9,
            radius: 42,
            pitch: 0.78,
            spin: (layer - 1) * 0.12,
            roll: 0,
            light: 0.25,
            compact: true,
            covered: !isTop,
          },
          fonts,
          spadePath,
        );
      }
    },
    { width: 104, height: 104 },
  );
}
