import {
  BlendMode,
  ClipOp,
  createPicture,
  matchFont,
  type SkCanvas,
  type SkFont,
  Skia,
  type SkPath,
  type SkPicture,
  StrokeCap,
  StrokeJoin,
} from "@shopify/react-native-skia";
import { Platform } from "react-native";
import { SIGNATURE_GOLD_STOPS } from "@/components/casino/palette.data";
import { PINZORO_SIGNATURE_COMMANDS } from "@/components/casino/pinzoroSignature.data";
import {
  createLinearShader,
  drawCenteredTextSkia,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
  parseSvgPathSafe,
  RAD_TO_DEG,
} from "@/components/casino/skiaPrimitives";
import {
  SLOT_CANVAS_HEIGHT,
  SLOT_CANVAS_WIDTH,
  SLOT_LAYOUT,
} from "@/domain/games/chinchiro/slotMotion.data";
import {
  drawKissMarkPlacement,
  getSharedKissMarkPicture,
} from "@/features/games/chinchiro/renderers/slot/drawKissMarkSkia";
import {
  drawPinzoroFreezeOverlay,
  drawVipLoungeBackdrop,
} from "@/features/games/chinchiro/renderers/slot/drawSlotBackdropSkia";
import {
  drawButtonDeckSkia,
  drawMidStripSkia,
  type SlotControlsDrawState,
} from "@/features/games/chinchiro/renderers/slot/drawSlotControlsSkia";
import {
  drawReelStageSkia,
  type ReelStageDrawState,
} from "@/features/games/chinchiro/renderers/slot/drawSlotDiceSkia";
import { MARQUEE_KISS_PLACEMENT } from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";
import {
  LUXURY_NORMAL_PALETTE,
  LUXURY_VITA_PALETTE,
  PIANO_BLACK_SHELL_STOPS,
  type SlotPalette,
} from "@/features/games/chinchiro/renderers/slot/slotVisuals.data";

interface CompiledSlotSignaturePath {
  readonly kind: "stroke" | "fill";
  readonly path: SkPath;
  readonly width: number;
}

export interface SlotSkiaResources {
  readonly signaturePaths: readonly CompiledSlotSignaturePath[];
  readonly normalKissPicture: SkPicture;
  readonly vitaKissPicture: SkPicture;
  readonly pillFont: SkFont;
  readonly marqueeEyebrowFont: SkFont;
  readonly marqueeMultiplierFont: SkFont;
  readonly marqueeSubtitleFont: SkFont;
  readonly microLabelFont: SkFont;
}

export type MarqueeDisplayMode = "signature" | "tenpai" | "vita" | "result" | "pinzoro";

export interface SlotFrameSnapshot {
  readonly reelStage: ReelStageDrawState;
  readonly controls: SlotControlsDrawState;
  readonly marqueeMode: MarqueeDisplayMode;
  readonly marqueeEyebrow: string;
  readonly marqueeHeadline: string;
  readonly topPillText: string;
  readonly pinzoroFreezeStartMs: number;
}

let cachedSlotResources: SlotSkiaResources | null = null;

function matchSlotFontSafe(
  fontFamily: string | undefined,
  fontSize: number,
  fontWeight: "400" | "600" | "700" | "bold",
): SkFont {
  try {
    return matchFont({ fontFamily, fontSize, fontWeight });
  } catch {
    return matchFont({ fontFamily: "System", fontSize });
  }
}

export function getSharedSlotSkiaResources(): SlotSkiaResources {
  if (cachedSlotResources) return cachedSlotResources;
  const serifFamily = Platform.select({ ios: "Baskerville", default: "serif" });
  const sansFamily = Platform.select({ ios: "Helvetica Neue", default: "sans-serif" });

  const signaturePaths: CompiledSlotSignaturePath[] = [];
  for (const command of PINZORO_SIGNATURE_COMMANDS) {
    const parsed = parseSvgPathSafe(command.svg);
    if (!parsed) continue;
    signaturePaths.push({
      kind: command.kind,
      path: parsed,
      width: command.kind === "stroke" ? command.width : 0,
    });
  }

  cachedSlotResources = {
    signaturePaths,
    normalKissPicture: getSharedKissMarkPicture(false),
    vitaKissPicture: getSharedKissMarkPicture(true),
    pillFont: matchSlotFontSafe(sansFamily, 18, "700"),
    marqueeEyebrowFont: matchSlotFontSafe(sansFamily, 17, "700"),
    marqueeMultiplierFont: matchSlotFontSafe(serifFamily, 78, "bold"),
    marqueeSubtitleFont: matchSlotFontSafe(serifFamily, 36, "bold"),
    microLabelFont: matchSlotFontSafe(sansFamily, 15, "700"),
  };
  return cachedSlotResources;
}

function drawTopMetaPill(canvas: SkCanvas, text: string, palette: SlotPalette, font: SkFont): void {
  "worklet";
  if (text.length === 0) return;
  const pill = SLOT_LAYOUT.topPill;
  const rrect = Skia.RRectXY(
    Skia.XYWHRect(pill.x, pill.y, pill.w, pill.h),
    pill.h * 0.5,
    pill.h * 0.5,
  );
  canvas.drawRRect(rrect, makeFillPaint("#11040a", 0.84));
  canvas.drawRRect(rrect, makeStrokePaint(palette.accentMain, 1.5, 0.56));
  drawCenteredTextSkia(
    canvas,
    text,
    pill.x + pill.w * 0.5,
    pill.y + pill.h * 0.5 + 1,
    font,
    makeFillPaint(palette.accentBright, 0.94),
    pill.w - 32,
  );
}

function drawCabinetShell(canvas: SkCanvas, palette: SlotPalette): void {
  "worklet";
  const cab = SLOT_LAYOUT.cabinet;
  const outerRRect = Skia.RRectXY(Skia.XYWHRect(cab.x, cab.y, cab.w, cab.h), 32, 32);

  canvas.drawRRect(
    Skia.RRectXY(Skia.XYWHRect(cab.x + 4, cab.y + 12, cab.w, cab.h), 32, 32),
    makeFillPaint("#020003", 0.78),
  );

  const frameShader = createLinearShader(
    cab.x,
    cab.y,
    cab.x + cab.w,
    cab.y + cab.h,
    palette.frameStops,
  );
  canvas.drawRRect(outerRRect, makeFillPaint(frameShader));

  const bodyRRect = Skia.RRectXY(
    Skia.XYWHRect(cab.x + 8, cab.y + 8, cab.w - 16, cab.h - 16),
    26,
    26,
  );
  const bodyShader = createLinearShader(
    cab.x,
    cab.y,
    cab.x + cab.w,
    cab.y,
    PIANO_BLACK_SHELL_STOPS,
  );
  canvas.drawRRect(bodyRRect, makeFillPaint(bodyShader));

  canvas.drawRect(
    Skia.XYWHRect(cab.x + 12, cab.y + 42, 6, cab.h - 84),
    makeFillPaint("#2c2428", 0.72),
  );
  canvas.drawRect(
    Skia.XYWHRect(cab.x + cab.w - 18, cab.y + 42, 6, cab.h - 84),
    makeFillPaint("#2c2428", 0.72),
  );

  const browShader = createLinearShader(cab.x + 40, cab.y + 10, cab.x + cab.w - 40, cab.y + 10, [
    "#ffffff00",
    "#ffffff52",
    "#fff6d682",
    "#ffffff52",
    "#ffffff00",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(cab.x + 40, cab.y + 10, cab.w - 80, 3.5),
    makeFillPaint(browShader),
  );
  canvas.drawRRect(bodyRRect, makeStrokePaint(palette.accentMain, 1.4, 0.32));
}

function drawSignatureLogo(
  canvas: SkCanvas,
  paths: readonly CompiledSlotSignaturePath[],
  centerX: number,
  centerY: number,
  scale: number,
  isVita: boolean,
): void {
  "worklet";
  const stops = isVita ? ["#ffe5f4", "#ff74c6", "#ff3ba8", "#ffc4e6"] : SIGNATURE_GOLD_STOPS;
  const shader = createLinearShader(20, 0, 290, 56, stops);
  canvas.save();
  canvas.translate(centerX, centerY);
  canvas.rotate(-0.045 * RAD_TO_DEG, 0, 0);
  canvas.scale(scale, scale * 0.94);
  canvas.translate(-156, -46);

  const fillPaint = makeFillPaint(shader, 0.98);
  for (let i = 0; i < paths.length; i += 1) {
    const entry = paths[i];
    if (!entry) continue;
    if (entry.kind === "fill") {
      canvas.drawPath(entry.path, fillPaint);
    } else {
      const strokePaint = makeStrokePaint(shader, entry.width, 0.98);
      strokePaint.setStrokeCap(StrokeCap.Round);
      strokePaint.setStrokeJoin(StrokeJoin.Round);
      canvas.drawPath(entry.path, strokePaint);
    }
  }
  canvas.restore();
}

function drawMarqueePanel(
  canvas: SkCanvas,
  snapshot: SlotFrameSnapshot,
  palette: SlotPalette,
  resources: SlotSkiaResources,
  kissPicture: SkPicture,
): void {
  "worklet";
  const mq = SLOT_LAYOUT.marquee;
  const rrect = Skia.RRectXY(Skia.XYWHRect(mq.x, mq.y, mq.w, mq.h), 18, 18);

  canvas.save();
  canvas.clipRRect(rrect, ClipOp.Intersect, true);

  const bgShader = createLinearShader(mq.x, mq.y, mq.x, mq.y + mq.h, palette.marqueeBgStops);
  canvas.drawRect(Skia.XYWHRect(mq.x, mq.y, mq.w, mq.h), makeFillPaint(bgShader));

  drawGlowSkia(
    canvas,
    mq.x + mq.w * 0.5,
    mq.y + mq.h * 0.5,
    mq.w * 0.56,
    mq.h * 0.72,
    snapshot.reelStage.isVitaActive ? "#ff4eb8" : "#c78528",
    snapshot.marqueeMode === "signature" ? 0.24 : 0.42,
    0,
    BlendMode.Plus,
  );

  if (snapshot.marqueeMode === "vita") {
    const roseBand = createLinearShader(mq.x, mq.y + 12, mq.x + mq.w, mq.y + 12, [
      "#ff36a300",
      "#ff36a37a",
      "#ff77ccaa",
      "#ff36a37a",
      "#ff36a300",
    ]);
    canvas.drawRect(Skia.XYWHRect(mq.x, mq.y + 12, mq.w, 34), makeFillPaint(roseBand));
  }

  drawKissMarkPlacement(canvas, MARQUEE_KISS_PLACEMENT, kissPicture);

  const cx = mq.x + mq.w * 0.5;
  if (snapshot.marqueeMode === "signature") {
    drawSignatureLogo(canvas, resources.signaturePaths, cx, mq.y + 68, 1.05, false);
    drawCenteredTextSkia(
      canvas,
      snapshot.marqueeEyebrow,
      cx,
      mq.y + 132,
      resources.marqueeEyebrowFont,
      makeFillPaint("#f6d395", 0.86),
      mq.w - 40,
    );
  } else if (snapshot.marqueeMode === "pinzoro") {
    drawSignatureLogo(canvas, resources.signaturePaths, cx - 72, mq.y + 84, 0.88, false);
    const goldTextShader = createLinearShader(0, mq.y + 34, 0, mq.y + 128, [
      "#ffffff",
      "#fff2be",
      "#f0b748",
    ]);
    drawCenteredTextSkia(
      canvas,
      snapshot.marqueeHeadline,
      cx + 152,
      mq.y + 86,
      resources.marqueeMultiplierFont,
      makeFillPaint(goldTextShader),
      180,
    );
  } else {
    drawCenteredTextSkia(
      canvas,
      snapshot.marqueeEyebrow,
      cx,
      mq.y + 31,
      resources.marqueeEyebrowFont,
      makeFillPaint(snapshot.reelStage.isVitaActive ? "#ffd4ed" : "#f6d395", 0.94),
      mq.w - 40,
    );
    const isLargeMultiplier = snapshot.marqueeHeadline.length <= 4;
    const headlineFont = isLargeMultiplier
      ? resources.marqueeMultiplierFont
      : resources.marqueeSubtitleFont;
    const headlineShader = createLinearShader(0, mq.y + 52, 0, mq.y + 144, [
      "#ffffff",
      snapshot.reelStage.isVitaActive ? "#ffcce9" : "#fff1c2",
      palette.accentMain,
    ]);
    drawCenteredTextSkia(
      canvas,
      snapshot.marqueeHeadline,
      cx,
      mq.y + 104,
      headlineFont,
      makeFillPaint(headlineShader),
      mq.w - 44,
    );
  }

  const glassReflect = createLinearShader(mq.x, mq.y, mq.x, mq.y + 64, [
    "#ffffff2e",
    "#ffffff0a",
    "#ffffff00",
  ]);
  canvas.drawRect(Skia.XYWHRect(mq.x, mq.y, mq.w, 64), makeFillPaint(glassReflect));

  canvas.restore();

  const frameShader = createLinearShader(mq.x, mq.y, mq.x + mq.w, mq.y, palette.frameStops);
  canvas.drawRRect(rrect, makeStrokePaint(frameShader, 2.4, 0.88));
}

export function createSlotFramePicture(
  snapshot: SlotFrameSnapshot,
  resources: SlotSkiaResources,
): SkPicture {
  "worklet";
  const palette = snapshot.reelStage.isVitaActive ? LUXURY_VITA_PALETTE : LUXURY_NORMAL_PALETTE;
  const kissPicture = snapshot.reelStage.isVitaActive
    ? resources.vitaKissPicture
    : resources.normalKissPicture;

  return createPicture(
    (canvas) => {
      drawVipLoungeBackdrop(
        canvas,
        palette,
        snapshot.reelStage.ambientSec,
        snapshot.reelStage.reducedMotion,
        kissPicture,
      );
      drawTopMetaPill(canvas, snapshot.topPillText, palette, resources.pillFont);
      drawCabinetShell(canvas, palette);
      drawMarqueePanel(canvas, snapshot, palette, resources, kissPicture);
      drawReelStageSkia(canvas, snapshot.reelStage, palette);
      drawMidStripSkia(canvas, snapshot.controls, palette, resources.microLabelFont);
      drawButtonDeckSkia(canvas, snapshot.controls, palette, kissPicture);
      drawPinzoroFreezeOverlay(
        canvas,
        snapshot.reelStage.clockMs,
        snapshot.pinzoroFreezeStartMs,
        snapshot.reelStage.reducedMotion,
      );
    },
    { width: SLOT_CANVAS_WIDTH, height: SLOT_CANVAS_HEIGHT },
  );
}
