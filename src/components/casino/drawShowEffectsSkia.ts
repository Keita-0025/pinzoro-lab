import {
  createPicture,
  type SkCanvas,
  type SkPath,
  type SkPicture,
} from "@shopify/react-native-skia";
import {
  type ChipBodyPose,
  clamp01,
  evaluateChipBodyPose,
  pulseWave,
} from "@/domain/chips/betMotion";
import {
  STAGE_CENTER_X,
  STAGE_LOGICAL_WIDTH,
  STAGE_TILT_RATIO,
} from "@/domain/chips/betMotion.data";
import type { ChipBodySpec } from "@/domain/chips/betShowBody";
import type { BetShow } from "@/domain/chips/betShowBuilder";
import { drawTierLightsAndPulsesSkia } from "./drawCelebrationSkia";
import { drawChipGleamSkia, drawChipSkia } from "./drawChipSkia";
import { TIER_LOOKS } from "./palette.data";
import {
  type CasinoSkiaFonts,
  createRadialShader,
  drawCenteredTextSkia,
  makeFillPaint,
} from "./skiaPrimitives";

interface PositionedChipBody {
  readonly body: ChipBodySpec;
  readonly pose: ChipBodyPose;
}

function drawChipShadows(
  canvas: SkCanvas,
  positioned: readonly PositionedChipBody[],
  tableCenterY: number,
): void {
  "worklet";
  for (let index = 0; index < positioned.length; index += 1) {
    const entry = positioned[index];
    if (!entry) continue;
    const { body, pose } = entry;
    const screenX = STAGE_CENTER_X + pose.x;
    const screenY = tableCenterY + STAGE_TILT_RATIO * pose.y;
    const shadowAlpha = pose.alpha * (0.91 - 0.65 * clamp01(pose.air / 92));
    const shadowRadius = body.radius * (1.36 + Math.min(pose.air, 85) * 0.003);

    canvas.save();
    canvas.translate(screenX + 3, screenY + 7);
    canvas.scale(1 - 0.1 * pose.edge, STAGE_TILT_RATIO * (1 - 0.59 * pose.edge));
    canvas.drawCircle(
      0,
      0,
      shadowRadius,
      makeFillPaint(
        createRadialShader(0, 0, shadowRadius, [
          "#000000",
          "#000000",
          "#000000ee",
          "#00000066",
          "#00000000",
        ]),
        shadowAlpha,
      ),
    );
    canvas.restore();
  }
}

function drawSingleChipBodyStack(
  canvas: SkCanvas,
  entry: PositionedChipBody,
  show: BetShow,
  playbackSec: number,
  tableCenterY: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const { body, pose } = entry;
  const look = TIER_LOOKS[show.tier];
  const screenX = STAGE_CENTER_X + pose.x;
  const screenY = tableCenterY + STAGE_TILT_RATIO * pose.y - pose.z * 0.82;
  const gleamPulse = show.tier < 2 ? 0 : pulseWave((playbackSec - body.hitSec) / 0.215);

  for (let stackIndex = 0; stackIndex < body.ids.length; stackIndex += 1) {
    const chipId = body.ids[stackIndex];
    const faceSeed = body.faces[stackIndex];
    if (chipId === undefined || !faceSeed) continue;
    const chipY = screenY - stackIndex * body.stackStep * 0.82;
    const spinAngle = Math.atan2(
      Math.sin(pose.angle + faceSeed.angle),
      Math.cos(pose.angle + faceSeed.angle),
    );
    const isTopChip = stackIndex === body.ids.length - 1;

    if (stackIndex > 0) {
      canvas.save();
      canvas.translate(screenX, chipY + 6);
      canvas.scale(1, STAGE_TILT_RATIO);
      canvas.drawCircle(0, 0, body.radius * 1.03, makeFillPaint("#05010a69", pose.alpha));
      canvas.restore();
    }

    drawChipSkia(
      canvas,
      {
        chipIndex: chipId,
        x: screenX,
        y: chipY,
        radius: body.radius,
        pitch: pose.pitch,
        spin: spinAngle,
        roll: pose.roll,
        light: faceSeed.light + pose.rise * 1.02,
        compact: show.tier === 0,
        covered: !isTopChip,
        alpha: pose.alpha,
      },
      fonts,
      spadePath,
    );

    if (isTopChip && gleamPulse > 0) {
      drawChipGleamSkia(
        canvas,
        screenX,
        chipY,
        body.radius,
        pose.pitch,
        -2.14,
        gleamPulse * 0.69 * pose.alpha,
        look.tint,
      );
    }

    if (show.tier === 0) {
      canvas.save();
      canvas.translate(screenX, chipY);
      canvas.scale(1, STAGE_TILT_RATIO);
      canvas.drawCircle(0, 0, body.radius, makeFillPaint("#19121c75", pose.alpha));
      canvas.restore();
    }
  }
}

function drawChipShadowsAndBodies(
  canvas: SkCanvas,
  show: BetShow,
  playbackSec: number,
  stageHeight: number,
  tableCenterY: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const positioned: PositionedChipBody[] = [];
  for (let index = 0; index < show.bodies.length; index += 1) {
    const body = show.bodies[index];
    if (!body || playbackSec < body.startSec) continue;
    positioned.push({
      body,
      pose: evaluateChipBodyPose(body, playbackSec, stageHeight, tableCenterY, STAGE_TILT_RATIO),
    });
  }

  positioned.sort(
    (left, right) => left.body.y - right.body.y || left.body.order - right.body.order,
  );
  drawChipShadows(canvas, positioned, tableCenterY);

  for (let index = 0; index < positioned.length; index += 1) {
    const entry = positioned[index];
    if (!entry) continue;
    drawSingleChipBodyStack(canvas, entry, show, playbackSec, tableCenterY, fonts, spadePath);
  }
}

export function createShowFramePicture(
  show: BetShow,
  playbackSec: number,
  stageHeight: number,
  breakdownLabel: string,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): SkPicture {
  "worklet";
  const horizonY = stageHeight * 0.345;
  const tableCenterY = stageHeight * 0.641;
  const afterEndSec = playbackSec - show.endSec;

  return createPicture(
    (canvas) => {
      drawTierLightsAndPulsesSkia(
        canvas,
        show,
        playbackSec,
        afterEndSec,
        stageHeight,
        horizonY,
        tableCenterY,
      );
      drawChipShadowsAndBodies(
        canvas,
        show,
        playbackSec,
        stageHeight,
        tableCenterY,
        fonts,
        spadePath,
      );

      const labelAlpha = clamp01((afterEndSec + 0.02) / 0.17);
      if (labelAlpha > 0.001 && breakdownLabel.length > 0) {
        const labelFont = stageHeight > 600 ? fonts.breakdownTall : fonts.breakdownWide;
        drawCenteredTextSkia(
          canvas,
          breakdownLabel,
          STAGE_CENTER_X,
          stageHeight - 24,
          labelFont,
          makeFillPaint("#f2e6cf", labelAlpha),
          STAGE_LOGICAL_WIDTH - 48,
          "alphabetic",
        );
      }
    },
    { width: STAGE_LOGICAL_WIDTH, height: stageHeight },
  );
}
