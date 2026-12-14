import { type SkCanvas, Skia, type SkShader } from "@shopify/react-native-skia";
import { STAGE_CENTER_X, STAGE_LOGICAL_WIDTH } from "@/domain/chips/betMotion.data";
import { GILDING_STOPS } from "./palette.data";
import {
  createLinearShader,
  drawGlowSkia,
  drawTwinkleSkia,
  fillPolygonSkia,
  fillRectSkia,
  makeFillPaint,
  makeStrokePaint,
  strokeLineSkia,
} from "./skiaPrimitives";

const TAU = Math.PI * 2;
const SKY_GOLD = "#ffda79";

function drawLamp(canvas: SkCanvas, x: number, y: number, radius: number, alpha: number): void {
  drawGlowSkia(canvas, x, y, 9 * radius, 9 * radius, "#ffae26", 0.5 * alpha);
  drawGlowSkia(canvas, x, y, radius * 3, radius * 3, "#fff487", 0.75 * alpha);
  canvas.drawCircle(x, y, radius, makeFillPaint("#fff9d1", alpha));
}

function createGildingShader(centerX: number, halfWidth: number): SkShader {
  return createLinearShader(centerX - halfWidth, 0, centerX + halfWidth, 0, GILDING_STOPS);
}

function pickWindowTone(lightSample: number): string {
  if (lightSample > 0.87) return "#fffdc3";
  if (lightSample > 0.25) return "#ffcb53";
  if (lightSample > 0.12) return "#e38b17";
  return "#6f2b0d";
}

function drawFacade(
  canvas: SkCanvas,
  x: number,
  y: number,
  width: number,
  height: number,
  step: number,
  isBright: boolean,
  alpha: number,
  nextUnit: () => number,
): void {
  const wallShader = createLinearShader(x, 0, x + width, 0, [
    "#551705",
    "#bc6b15",
    "#6d250a",
    "#250e12",
    "#83350b",
    "#381008",
  ]);
  fillRectSkia(canvas, x, y, width, height, wallShader, alpha);

  for (let colX = x + 1; colX < x + width - 1; colX += step) {
    const windowWidth = Math.min(x + width - colX - 1, step * 0.65);
    if (windowWidth <= 0) break;
    for (let rowY = y + 2; rowY < y + height - 2; rowY += step * 1.35) {
      fillRectSkia(
        canvas,
        colX,
        rowY,
        windowWidth,
        step * (isBright ? 0.95 : 0.72),
        pickWindowTone(nextUnit()),
        alpha,
      );
    }
    if (isBright) {
      strokeLineSkia(canvas, colX - 1, y, colX - 1, y + height, "#ffdc89", 0.72, alpha);
    }
  }

  fillRectSkia(canvas, x - 1, y - 1, width + 2, 1.3, "#ffe883", alpha);
  fillRectSkia(canvas, x - 1, y + 1, width + 2, 0.72, "#ffb02e", alpha);
  drawGlowSkia(canvas, x + width * 0.5, y, width * 0.8, 6, "#ffd54d", 0.53 * alpha);
}

function drawFerrisWheel(
  canvas: SkCanvas,
  centerX: number,
  centerY: number,
  radius: number,
  seaY: number,
  alpha: number,
): void {
  drawGlowSkia(canvas, centerX, centerY, radius * 1.46, radius * 1.42, "#eb4885", 0.25 * alpha);

  for (const ratio of [1, 0.94, 0.71, 0.34]) {
    const ringRadius = radius * ratio;
    const isInner = ratio < 0.9;
    canvas.drawCircle(
      centerX,
      centerY,
      ringRadius,
      makeStrokePaint(isInner ? "#fff1aa98" : "#ffe885", isInner ? 0.67 : 1.38, alpha),
    );
  }

  for (let index = 0; index < 36; index += 1) {
    const angle = (index * TAU) / 36;
    const podX = centerX + Math.cos(angle) * radius;
    const podY = centerY + Math.sin(angle) * radius;
    strokeLineSkia(canvas, centerX, centerY, podX, podY, "#fff2a0b8", 0.68, alpha);
    strokeLineSkia(
      canvas,
      podX,
      podY,
      centerX + radius * 0.68 * Math.cos(angle + 0.25),
      centerY + radius * 0.68 * Math.sin(angle + 0.25),
      "#ffca62b3",
      0.89,
      alpha,
    );
    canvas.drawCircle(
      podX,
      podY,
      2.08,
      makeFillPaint(index % 3 === 0 ? "#ff9f88" : "#ffdc77", alpha),
    );
    canvas.drawCircle(podX, podY, 0.93, makeFillPaint("#fffcd6", alpha));
    if (index % 3 === 0) {
      drawGlowSkia(canvas, podX, podY, 9, 9, "#fc8c33", 0.8 * alpha);
    }
  }

  for (const side of [-1, 1] as const) {
    strokeLineSkia(canvas, centerX, centerY, centerX + side * 17, seaY, "#ffdc71", 2.7, alpha);
  }
  drawLamp(canvas, centerX, centerY, 3.8, alpha);
}

function drawHighrise(
  canvas: SkCanvas,
  centerX: number,
  width: number,
  height: number,
  seaY: number,
  alpha: number,
  nextUnit: () => number,
): void {
  const topY = seaY - height;
  drawFacade(canvas, centerX - width * 0.5, topY, width, height, 4.2, true, alpha, nextUnit);

  for (let tier = 0; tier < 3; tier += 1) {
    const crownWidth = width * (1.05 - tier * 0.19);
    const crownY = topY - tier * 4;
    fillRectSkia(
      canvas,
      centerX - crownWidth * 0.5,
      crownY - 4,
      crownWidth,
      4,
      createGildingShader(centerX, crownWidth * 0.5),
      alpha,
    );
    strokeLineSkia(
      canvas,
      centerX - crownWidth * 0.5,
      crownY,
      centerX + crownWidth * 0.5,
      crownY,
      "#fff6ab",
      0.94,
      alpha,
    );
  }

  strokeLineSkia(canvas, centerX, topY - 25, centerX, topY - 11, SKY_GOLD, 1.2, alpha);
  drawTwinkleSkia(canvas, centerX, topY - 24, 7, "#ffdb80", 0.9 * alpha);
}

function drawBeaconTower(canvas: SkCanvas, baseX: number, seaY: number, alpha: number): void {
  const towerScale = seaY / 130;
  canvas.save();
  canvas.translate(baseX, seaY);
  canvas.scale(towerScale, towerScale);

  drawGlowSkia(canvas, 0, -66, 57, 99, "#ffc121", 0.85 * alpha);
  fillPolygonSkia(
    canvas,
    [
      [-33, 0],
      [-17, -20],
      [-9, -35],
      [-5, -75],
      [5, -75],
      [9, -35],
      [17, -20],
      [33, 0],
    ],
    createGildingShader(0, 12),
    alpha,
  );

  for (let rib = -4; rib <= 4; rib += 1) {
    const offset = rib * 0.24;
    const builder = Skia.PathBuilder.Make();
    builder.moveTo(offset * 4, -79);
    builder.cubicTo(offset * 8, -22, offset * 13, -17, offset * 36, 0);
    canvas.drawPath(
      builder.detach(),
      makeStrokePaint(rib % 2 === 0 ? "#ffad17" : "#fff59f", 1.16, alpha),
    );
  }

  for (let level = 0; level < 4; level += 1) {
    const halfWidth = 9 + 5 * level;
    const levelY = -77 - 4 * level;
    fillPolygonSkia(
      canvas,
      [
        [-halfWidth, levelY],
        [halfWidth, levelY],
        [halfWidth - 5, levelY + 5],
        [5 - halfWidth, levelY + 5],
      ],
      createGildingShader(0, halfWidth),
      alpha,
    );
    strokeLineSkia(canvas, -halfWidth - 1, levelY, halfWidth + 1, levelY, "#fff5ad", 1.45, alpha);
  }

  for (let spire = -3; spire <= 3; spire += 1) {
    const spireHeight = 8 + (3 - Math.abs(spire)) * 4.9;
    fillRectSkia(
      canvas,
      spire * 6 - 2.65,
      -89 - spireHeight,
      5.3,
      spireHeight,
      createGildingShader(spire * 6, 2.65),
      alpha,
    );
    strokeLineSkia(
      canvas,
      spire * 6,
      -89 - spireHeight - 4,
      spire * 6,
      -89 - spireHeight,
      "#fffbd5",
      0.88,
      alpha,
    );
    canvas.drawCircle(spire * 6, -89 - spireHeight - 4, 0.97, makeFillPaint("#fffde0", alpha));
  }

  for (let ringIndex = 0; ringIndex < 3; ringIndex += 1) {
    const rx = 24 - ringIndex;
    const ringY = -88 - ringIndex * 3;
    canvas.drawOval(
      Skia.XYWHRect(-rx, ringY - 2.6, rx * 2, 5.2),
      makeStrokePaint("#fff59e", 1.12, alpha),
    );
  }

  strokeLineSkia(canvas, 0, -125, 0, -105, "#ffe088", 1.77, alpha);
  drawTwinkleSkia(canvas, 0, -120, 15, "#ffeba5", alpha);
  drawGlowSkia(canvas, 0, -88, 46, 8, "#ffe668", 0.93 * alpha);
  canvas.restore();
}

function drawVerticalLightPillars(
  canvas: SkCanvas,
  seaY: number,
  alpha: number,
  nextUnit: () => number,
): void {
  for (const xPos of [12, 70, 257, 535, 686, 792]) {
    const beamWidth = nextUnit() * 2 + 1;
    canvas.save();
    canvas.translate(xPos, seaY);
    drawGlowSkia(canvas, 0, -55, 14, 140, "#ffbd1a", 0.71 * alpha);
    fillRectSkia(
      canvas,
      -beamWidth * 0.5,
      -seaY,
      beamWidth,
      seaY,
      createLinearShader(0, 0, 0, -seaY, ["#fff49c", "#ffd633", "#fff78c", "#ffdf3c00"]),
      alpha,
    );
    canvas.restore();
  }
}

function drawWaterfrontSide(
  canvas: SkCanvas,
  side: -1 | 1,
  seaY: number,
  alpha: number,
  nextUnit: () => number,
): void {
  canvas.save();
  canvas.translate(STAGE_CENTER_X, 0);
  canvas.scale(side, 1);

  for (let index = 0; index < 4; index += 1) {
    const buildingX = 125 + index * 77;
    const buildingY = seaY - 8 - index * 5.5;
    drawFacade(canvas, buildingX, buildingY, 69, seaY - buildingY, 4.7, true, alpha, nextUnit);
    const archPaint = makeFillPaint("#38120b", alpha);
    for (let arch = 0; arch < 7; arch += 1) {
      const archCenterX = buildingX + 5 + arch * 10;
      canvas.drawArc(
        Skia.XYWHRect(archCenterX - 3.5, buildingY + 5.5, 7, 7),
        180,
        180,
        true,
        archPaint,
      );
      fillRectSkia(
        canvas,
        buildingX + 1.5 + arch * 10,
        buildingY + 9,
        7,
        Math.max(0, seaY - buildingY - 9),
        "#38120b",
        alpha,
      );
    }
    for (let lampIndex = 0; lampIndex < 10; lampIndex += 1) {
      drawLamp(canvas, buildingX + lampIndex * 7.5, buildingY - 1, 0.84, 0.84 * alpha);
    }
  }

  for (let span = 0; span < 3; span += 1) {
    const spanX = 91 + span * 105;
    const builder = Skia.PathBuilder.Make();
    builder.moveTo(spanX, seaY);
    builder.quadTo(spanX + 52, seaY - 18, spanX + 105, seaY);
    canvas.drawPath(builder.detach(), makeStrokePaint("#ffdf68", 1.5, alpha));
  }
  canvas.restore();
}

function drawWaterReflections(
  canvas: SkCanvas,
  horizonY: number,
  seaY: number,
  alpha: number,
  nextUnit: () => number,
): void {
  fillRectSkia(
    canvas,
    0,
    seaY,
    STAGE_LOGICAL_WIDTH,
    horizonY - seaY + 18,
    createLinearShader(0, seaY, 0, horizonY, ["#76370d", "#2b1018", "#09060d"]),
    alpha,
  );

  for (let index = 0; index < 235; index += 1) {
    const xPos = nextUnit() * STAGE_LOGICAL_WIDTH;
    const brightness = nextUnit();
    if (Math.abs(xPos - STAGE_CENTER_X) < 98) continue;
    drawGlowSkia(canvas, xPos, seaY, 10, 36, "#ffac16", brightness * 0.49 * alpha);
    for (let streak = 0; streak < 16; streak += 1) {
      const dropY = nextUnit() ** 1.68 * (horizonY - seaY - 2);
      const streakX = xPos + (nextUnit() - 0.5) * (6 + dropY * 0.62);
      const streakW = brightness * (1 + nextUnit() * 7);
      const streakH = 0.29 + nextUnit() * 0.56;
      fillRectSkia(
        canvas,
        streakX,
        seaY + dropY,
        streakW,
        streakH,
        nextUnit() < 0.3 ? "#fff7cb9b" : "#ffca6095",
        alpha,
      );
    }
  }
}

export function drawGoldenSkylineSkia(
  canvas: SkCanvas,
  stageHeight: number,
  horizonY: number,
  skyAlpha: number,
  nextUnit: () => number,
): void {
  const seaY = horizonY * 0.69;
  fillRectSkia(
    canvas,
    0,
    0,
    STAGE_LOGICAL_WIDTH,
    stageHeight,
    createLinearShader(0, 0, 0, seaY, ["#060312", "#1e0b20", "#451526", "#c3641b"]),
  );

  for (let index = 0; index < 300; index += 1) {
    const starX = nextUnit() * STAGE_LOGICAL_WIDTH;
    const starY = nextUnit() * seaY;
    const starRadius = nextUnit() ** 3 * 0.94 + 0.21;
    canvas.drawCircle(
      starX,
      starY,
      starRadius,
      makeFillPaint(nextUnit() < 0.6 ? "#fff4c9ba" : "#ffd7799e", skyAlpha),
    );
  }

  drawGlowSkia(canvas, 622, seaY - 45, 223, 141, "#ffa400", 0.6 * skyAlpha);
  drawGlowSkia(canvas, 140, seaY - 36, 187, 136, "#ffb700", 0.49 * skyAlpha);

  const searchlightShader = createLinearShader(0, seaY, 0, 0, [
    "#ffdf80ad",
    "#ffc6653d",
    "#ffdc3b00",
  ]);
  for (const originX of [21, 62, 179, 252, 559, 620, 709, 760]) {
    const direction = originX < STAGE_CENTER_X ? 1 : -1;
    const spread = 12 + nextUnit() * 13;
    fillPolygonSkia(
      canvas,
      [
        [originX, seaY],
        [originX + direction * 65 + spread, -12],
        [originX + direction * 65 - spread, -12],
      ],
      searchlightShader,
      skyAlpha,
    );
  }

  for (let layer = 0; layer < 3; layer += 1) {
    let cursorX = -5;
    while (cursorX < STAGE_LOGICAL_WIDTH) {
      const buildingWidth = 7 + nextUnit() * 19;
      const buildingHeight = (7 + nextUnit() ** 2 * 54) * (1 - 0.28 * layer);
      drawFacade(
        canvas,
        cursorX,
        seaY - buildingHeight,
        buildingWidth,
        buildingHeight,
        2.8,
        false,
        skyAlpha,
        nextUnit,
      );
      cursorX += buildingWidth + nextUnit() * 3;
    }
  }

  drawFerrisWheel(canvas, 165, seaY - 44, seaY * 0.402, seaY, skyAlpha);

  const highrises: readonly (readonly [number, number, number])[] = [
    [41, 40, seaY * 0.5],
    [96, 36, seaY * 0.56],
    [235, 25, seaY * 0.39],
    [555, 27, seaY * 0.35],
    [723, 51, seaY * 0.49],
    [776, 33, seaY * 0.57],
  ];
  for (const [cx, width, height] of highrises) {
    drawHighrise(canvas, cx, width, height, seaY, skyAlpha, nextUnit);
  }

  drawBeaconTower(canvas, 627, seaY, skyAlpha);
  drawVerticalLightPillars(canvas, seaY, skyAlpha, nextUnit);
  drawWaterfrontSide(canvas, -1, seaY, skyAlpha, nextUnit);
  drawWaterfrontSide(canvas, 1, seaY, skyAlpha, nextUnit);
  drawWaterReflections(canvas, horizonY, seaY, skyAlpha, nextUnit);
}
