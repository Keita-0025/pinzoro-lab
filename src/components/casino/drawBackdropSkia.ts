import {
  AlphaType,
  ClipOp,
  ColorType,
  createPicture,
  FilterMode,
  MipmapMode,
  type SkCanvas,
  Skia,
  type SkPath,
  type SkPicture,
  type SkShader,
  StrokeCap,
  StrokeJoin,
  TileMode,
} from "@shopify/react-native-skia";
import { resolveBetTier } from "@/domain/chips/betMotion";
import {
  type BetTierIndex,
  STAGE_CENTER_X,
  STAGE_LOGICAL_WIDTH,
} from "@/domain/chips/betMotion.data";
import { drawGoldenSkylineSkia } from "./drawSkylineSkia";
import { RAIL_METAL_STOPS, SIGNATURE_GOLD_STOPS, TIER_LOOKS } from "./palette.data";
import { PINZORO_SIGNATURE_COMMANDS } from "./pinzoroSignature.data";
import {
  type CasinoSkiaFonts,
  createLinearShader,
  drawCenteredTextSkia,
  drawGlowSkia,
  fillPolygonSkia,
  fillRectSkia,
  makeFillPaint,
  makeStrokePaint,
  parseSvgPathSafe,
  RAD_TO_DEG,
  strokeLineSkia,
} from "./skiaPrimitives";

const TAU = Math.PI * 2;
const SKY_GOLD = "#ffda79";

let cachedFeltShader: SkShader | null = null;
let cachedSignaturePaths:
  | readonly { readonly kind: "stroke" | "fill"; readonly path: SkPath; readonly width: number }[]
  | null = null;

function getFeltNoiseShader(): SkShader | null {
  if (cachedFeltShader) return cachedFeltShader;
  const size = 220;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 172;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    seed = (seed * 16807) % 2147483647;
    const shade = seed % 2 === 1 ? 255 : 0;
    pixels[offset] = shade;
    pixels[offset + 1] = shade;
    pixels[offset + 2] = shade;
    pixels[offset + 3] = seed % 15;
  }
  const image = Skia.Image.MakeImage(
    { width: size, height: size, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 },
    Skia.Data.fromBytes(pixels),
    size * 4,
  );
  if (!image) return null;
  cachedFeltShader = image.makeShaderOptions(
    TileMode.Repeat,
    TileMode.Repeat,
    FilterMode.Nearest,
    MipmapMode.None,
  );
  return cachedFeltShader;
}

function getSignaturePaths() {
  if (cachedSignaturePaths) return cachedSignaturePaths;
  const compiled: {
    readonly kind: "stroke" | "fill";
    readonly path: SkPath;
    readonly width: number;
  }[] = [];
  for (const command of PINZORO_SIGNATURE_COMMANDS) {
    const path = parseSvgPathSafe(command.svg);
    if (!path) continue;
    compiled.push({
      kind: command.kind,
      path,
      width: command.kind === "stroke" ? command.width : 0,
    });
  }
  cachedSignaturePaths = compiled;
  return compiled;
}

function createDeterministicUnitRng(initialSeed: number): () => number {
  let state = initialSeed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function drawPinzoroSignature(
  canvas: SkCanvas,
  centerX: number,
  centerY: number,
  alpha: number,
  scaleMultiplier = 1,
): void {
  const paths = getSignaturePaths();
  const goldShader = createLinearShader(20, 0, 289, 49, SIGNATURE_GOLD_STOPS);

  canvas.save();
  canvas.translate(centerX, centerY);
  canvas.rotate(-0.073 * RAD_TO_DEG, 0, 0);
  canvas.scale(1.13 * scaleMultiplier, 1.02 * scaleMultiplier);
  canvas.translate(-156, -45);

  const fillPaint = makeFillPaint(goldShader, alpha);
  for (const entry of paths) {
    if (entry.kind === "fill") {
      canvas.drawPath(entry.path, fillPaint);
    } else {
      const strokePaint = makeStrokePaint(goldShader, entry.width, alpha);
      strokePaint.setStrokeCap(StrokeCap.Round);
      strokePaint.setStrokeJoin(StrokeJoin.Round);
      canvas.drawPath(entry.path, strokePaint);
    }
  }
  canvas.restore();
}

function buildRailPath(horizonY: number, stageHeight: number, offsetY: number): SkPath {
  const builder = Skia.PathBuilder.Make();
  builder.moveTo(-10, stageHeight + 1);
  builder.lineTo(-10, horizonY + offsetY + 23);
  builder.quadTo(STAGE_CENTER_X, horizonY + offsetY - 23, 810, horizonY + offsetY + 23);
  builder.lineTo(810, stageHeight + 1);
  builder.close();
  return builder.detach();
}

function drawFeltGoldLeafSide(
  canvas: SkCanvas,
  side: -1 | 1,
  horizonY: number,
  stageHeight: number,
  railAlpha: number,
  nextUnit: () => number,
): void {
  const bottomAccentShader = createLinearShader(146, 0, 385, 0, [
    "#eabc7400",
    "#ffd88a9a",
    "#d7a24d55",
  ]);
  canvas.save();
  canvas.translate(STAGE_CENTER_X, 0);
  canvas.scale(side, 1);

  for (let index = 0; index < 314; index += 1) {
    const flakeX = 400 - nextUnit() ** 2 * 121;
    const flakeY = horizonY + nextUnit() * (stageHeight - horizonY);
    const flakeSize = 0.39 + nextUnit() ** 4 * 2.14;
    const flakeAngle = TAU * nextUnit();
    const flakeAlpha = railAlpha * (0.28 + 0.71 * nextUnit());
    const flakeColor = nextUnit() < 0.33 ? "#ffefae" : "#ecb862";
    canvas.save();
    canvas.translate(flakeX, flakeY);
    canvas.rotate(flakeAngle * RAD_TO_DEG, 0, 0);
    fillPolygonSkia(
      canvas,
      [
        [0, -flakeSize],
        [flakeSize * 0.69, -flakeSize * 0.36],
        [flakeSize * 0.49, flakeSize],
        [-flakeSize * 0.26, flakeSize],
        [-flakeSize * 0.66, -flakeSize * 0.14],
      ],
      flakeColor,
      flakeAlpha,
    );
    canvas.restore();
  }

  for (let index = 0; index < 135; index += 1) {
    const dustX = 154 + nextUnit() * 247;
    const dustY = horizonY + 15 + 22 * (dustX / 400) ** 2 + 23 * nextUnit() ** 3;
    const dustRadius = nextUnit() ** 3 * 1.11 + 0.12;
    canvas.drawCircle(dustX, dustY, dustRadius, makeFillPaint("#ffd9889c", railAlpha));
  }

  strokeLineSkia(
    canvas,
    145,
    stageHeight - 30,
    385,
    stageHeight - 30,
    bottomAccentShader,
    0.85,
    railAlpha,
  );
  canvas.restore();
}

function drawFeltTableAndGoldLeaf(
  canvas: SkCanvas,
  stageHeight: number,
  horizonY: number,
  tableCenterY: number,
  tier: BetTierIndex,
  nextUnit: () => number,
  signatureOffsetY = -20,
  signatureScale = 1,
): void {
  const look = TIER_LOOKS[tier];
  const railMetalShader = createLinearShader(0, 0, STAGE_LOGICAL_WIDTH, 0, RAIL_METAL_STOPS);
  const railLeatherShader = createLinearShader(0, horizonY - 17, 0, horizonY + 22, [
    "#491624",
    "#180810",
    "#320d1c",
    "#0c0506",
  ]);

  const railLayers: readonly (readonly [number, string | SkShader])[] = [
    [-18, "#04070c"],
    [-17, railMetalShader],
    [-15, railLeatherShader],
    [-4, railMetalShader],
    [-0.9, "#121212"],
  ];
  for (const [offset, fill] of railLayers) {
    canvas.drawPath(buildRailPath(horizonY, stageHeight, offset), makeFillPaint(fill));
  }

  const velvetClipPath = buildRailPath(horizonY, stageHeight, 2);
  canvas.drawPath(velvetClipPath, makeFillPaint(look.velvet));

  canvas.save();
  canvas.clipPath(velvetClipPath, ClipOp.Intersect, true);
  fillRectSkia(canvas, 0, horizonY, STAGE_LOGICAL_WIDTH, stageHeight, look.shade);
  drawGlowSkia(canvas, STAGE_CENTER_X, tableCenterY + 10, 524, stageHeight * 0.59, look.velvet, 1);
  drawGlowSkia(
    canvas,
    STAGE_CENTER_X,
    tableCenterY + 16,
    STAGE_CENTER_X,
    stageHeight * 0.485,
    "#eb2d4a",
    tier === 0 ? 0.03 : 0.101,
  );

  for (let stitch = 0; stitch < 2; stitch += 1) {
    const stitchY = horizonY + 14 + stitch * 4;
    const builder = Skia.PathBuilder.Make();
    builder.moveTo(0, stitchY + 22);
    builder.quadTo(STAGE_CENTER_X, stitchY - 22, STAGE_LOGICAL_WIDTH, stitchY + 22);
    canvas.drawPath(
      builder.detach(),
      makeStrokePaint(railMetalShader, stitch === 0 ? 1.07 : 0.44, look.railAlpha),
    );
  }

  drawFeltGoldLeafSide(canvas, -1, horizonY, stageHeight, look.railAlpha, nextUnit);
  drawFeltGoldLeafSide(canvas, 1, horizonY, stageHeight, look.railAlpha, nextUnit);
  drawPinzoroSignature(
    canvas,
    STAGE_CENTER_X,
    tableCenterY + signatureOffsetY,
    tier === 0 ? 0.43 : 0.89,
    signatureScale,
  );

  const feltShader = getFeltNoiseShader();
  if (feltShader) {
    fillRectSkia(canvas, 0, 0, STAGE_LOGICAL_WIDTH, stageHeight, feltShader);
  }
  canvas.restore();

  fillRectSkia(
    canvas,
    0,
    stageHeight - 67,
    STAGE_LOGICAL_WIDTH,
    68,
    createLinearShader(0, stageHeight - 67, 0, stageHeight, ["#15030800", "#15000884"]),
  );
}

export function createBackdropPicture(
  amount: number,
  stageHeight: number,
  fonts: CasinoSkiaFonts,
): SkPicture {
  const tier = resolveBetTier(amount);
  const look = TIER_LOOKS[tier];
  const horizonY = stageHeight * 0.345;
  const tableCenterY = stageHeight * 0.641;
  const nextUnit = createDeterministicUnitRng(14281);

  return createPicture(
    (canvas) => {
      drawGoldenSkylineSkia(canvas, stageHeight, horizonY, look.skyAlpha, nextUnit);
      fillRectSkia(
        canvas,
        0,
        0,
        STAGE_LOGICAL_WIDTH,
        horizonY + 1,
        createLinearShader(0, 0, STAGE_LOGICAL_WIDTH, 0, [
          "#1409114a",
          "#12071600",
          "#12071600",
          "#120616dc",
          "#110715ff",
          "#120616dc",
          "#12071600",
          "#12071600",
          "#1409114a",
        ]),
      );

      const labelY = horizonY * 0.45;
      const eyebrowFont = stageHeight > 600 ? fonts.betEyebrowTall : fonts.betEyebrowWide;
      const amountFont = stageHeight > 600 ? fonts.betAmountTall : fonts.betAmountWide;
      drawCenteredTextSkia(
        canvas,
        "B   E   T",
        STAGE_CENTER_X,
        labelY - 47,
        eyebrowFont,
        makeFillPaint(SKY_GOLD),
      );
      for (const side of [-1, 1] as const) {
        strokeLineSkia(
          canvas,
          STAGE_CENTER_X + 42 * side,
          labelY - 47,
          STAGE_CENTER_X + 92 * side,
          labelY - 47,
          createLinearShader(STAGE_CENTER_X + 42 * side, 0, STAGE_CENTER_X + 92 * side, 0, [
            `${SKY_GOLD}b8`,
            `${SKY_GOLD}00`,
          ]),
          0.88,
        );
      }

      const amountShader = createLinearShader(0, labelY - 27, 0, labelY + 39, [
        "#ffffff",
        "#fff7df",
        look.tint,
      ]);
      drawCenteredTextSkia(
        canvas,
        amount.toLocaleString("en-US"),
        STAGE_CENTER_X,
        labelY + 11,
        amountFont,
        makeFillPaint(amountShader),
        STAGE_LOGICAL_WIDTH - 64,
      );

      drawFeltTableAndGoldLeaf(canvas, stageHeight, horizonY, tableCenterY, tier, nextUnit);
    },
    { width: STAGE_LOGICAL_WIDTH, height: stageHeight },
  );
}

export function createHeroBackdropPicture(stageHeight: number): SkPicture {
  const tier: BetTierIndex = 5;
  const horizonY = stageHeight * 0.44;
  const tableCenterY = stageHeight * 0.72;
  const nextUnit = createDeterministicUnitRng(14281);

  return createPicture(
    (canvas) => {
      drawGoldenSkylineSkia(canvas, stageHeight, horizonY, 0.94, nextUnit);
      drawFeltTableAndGoldLeaf(
        canvas,
        stageHeight,
        horizonY,
        tableCenterY,
        tier,
        nextUnit,
        -6,
        1.18,
      );
    },
    { width: STAGE_LOGICAL_WIDTH, height: stageHeight },
  );
}

export function createSignatureCrestPicture(width = 360, height = 110): SkPicture {
  return createPicture(
    (canvas) => {
      const nextUnit = createDeterministicUnitRng(88421);
      fillRectSkia(
        canvas,
        0,
        0,
        width,
        height,
        createLinearShader(0, 0, width, height, ["#2c0a16", "#59132b", "#2a0814"]),
      );
      drawGlowSkia(
        canvas,
        width * 0.5,
        height * 0.52,
        width * 0.55,
        height * 0.68,
        "#a6173c",
        0.75,
      );
      for (let index = 0; index < 90; index += 1) {
        const flakeX = nextUnit() * width;
        const flakeY = nextUnit() * height;
        const size = 0.5 + nextUnit() ** 3 * 2.1;
        canvas.drawCircle(
          flakeX,
          flakeY,
          size,
          makeFillPaint(nextUnit() < 0.4 ? "#ffefae" : "#ecb862", 0.35 + nextUnit() * 0.45),
        );
      }
      drawPinzoroSignature(canvas, width * 0.5, height * 0.5, 0.96, 0.82);
    },
    { width, height },
  );
}
