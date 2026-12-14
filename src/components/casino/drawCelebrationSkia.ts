import { BlendMode, type SkCanvas, Skia } from "@shopify/react-native-skia";
import { easeOutCubic, pulseWave } from "@/domain/chips/betMotion";
import { STAGE_CENTER_X, STAGE_TILT_RATIO } from "@/domain/chips/betMotion.data";
import type { BetShow } from "@/domain/chips/betShowBuilder";
import { TIER_LOOKS } from "./palette.data";
import {
  createLinearShader,
  drawGlowSkia,
  drawTwinkleSkia,
  makeFillPaint,
  makeStrokePaint,
  RAD_TO_DEG,
} from "./skiaPrimitives";

function drawFireworkBurst(
  canvas: SkCanvas,
  show: BetShow,
  centerX: number,
  centerY: number,
  radius: number,
  progress: number,
  count: number,
): void {
  "worklet";
  if (progress <= 0 || progress >= 1) return;
  const opacity = pulseWave(progress ** 0.49);
  drawGlowSkia(
    canvas,
    centerX,
    centerY,
    radius * 0.99,
    radius * 0.99,
    "#ffb55e",
    opacity * 0.14,
    0,
    BlendMode.Screen,
  );

  for (let index = 0; index < count; index += 1) {
    const particle = show.particles[index];
    if (!particle) continue;
    const angle = index * 2.399;
    const reach = radius * (0.5 + particle.unit * 0.57);
    const dirX = Math.cos(angle) * reach;
    const dirY = Math.sin(angle) * reach;
    const easeNow = 1 - (1 - progress) ** 3.8;
    const px = centerX + dirX * easeNow;
    const py = centerY + dirY * easeNow + progress * progress * radius * 0.49;

    const previousProgress = Math.max(0, progress - 0.075);
    const easePrev = 1 - (1 - previousProgress) ** 3.8;
    const prevX = centerX + dirX * easePrev;
    const prevY = centerY + dirY * easePrev + previousProgress * previousProgress * radius * 0.49;

    canvas.drawLine(
      prevX,
      prevY,
      px,
      py,
      makeStrokePaint(particle.tone, 0.91, opacity, BlendMode.Screen),
    );
    canvas.drawCircle(
      px,
      py,
      0.67 + particle.unit * 0.45,
      makeFillPaint(particle.tone, opacity, BlendMode.Screen),
    );
    if (index % 3 === 0) {
      drawGlowSkia(canvas, px, py, 4, 4, particle.tone, 0.71 * opacity, 0, BlendMode.Screen);
    }
  }
}

function drawFountainJets(
  canvas: SkCanvas,
  show: BetShow,
  side: -1 | 1,
  afterEndSec: number,
  baseY: number,
  isHighTier: boolean,
  hue: string,
): void {
  "worklet";
  const jetDuration = isHighTier ? 1.32 : 1.06;
  const jetMaxHeight = isHighTier ? 42 : 68;
  const dxStep = isHighTier ? 3 : 4.8;

  for (let jetIndex = 0; jetIndex < 10; jetIndex += 1) {
    const originX = STAGE_CENTER_X + side * (118 + jetIndex * 24);
    const phase = (afterEndSec + 0.17 - jetIndex * 0.016) / jetDuration;
    if (phase <= 0 || phase >= 1) continue;
    const pulse = pulseWave(phase ** 0.65);
    const height = pulse * (18 + Math.sin((Math.PI * (jetIndex + 1)) / 11) ** 2 * jetMaxHeight);

    for (let stream = -3; stream <= 3; stream += 1) {
      const dx = stream * dxStep * pulse;
      const shader = createLinearShader(originX, baseY, originX, baseY - height, [
        "#fff5ca15",
        stream % 2 === 0 ? "#ffe29ca2" : `${hue}94`,
        "#fffcde",
      ]);
      const builder = Skia.PathBuilder.Make();
      builder.moveTo(originX, baseY);
      builder.quadTo(
        originX + dx * 0.45,
        baseY - height * 1.32,
        originX + dx,
        baseY - height * (0.87 - 0.024 * stream * stream),
      );
      canvas.drawPath(builder.detach(), makeStrokePaint(shader, 1.2, 1, BlendMode.Screen));

      const particle = show.particles[jetIndex * 7 + stream + 3];
      const delay = particle ? particle.delay : 0.25;
      const cycle = phase * 4.2 + delay;
      const droplet = cycle - Math.floor(cycle);
      canvas.drawCircle(
        originX + dx * (1 + 0.9 * droplet),
        baseY -
          height *
            (0.87 -
              0.024 * stream * stream +
              0.24 * Math.sin(Math.PI * droplet) -
              droplet * droplet * 0.7),
        0.6 + pulse * 0.6,
        makeFillPaint(hue, 1, BlendMode.Screen),
      );
    }

    drawGlowSkia(canvas, originX, baseY, 18, height * 0.84, hue, 0.47 * pulse, 0, BlendMode.Screen);
    drawGlowSkia(canvas, originX, baseY + 9, 10, 17, hue, 0.64 * pulse, 0, BlendMode.Screen);
  }
}

function drawSweepingBeams(
  canvas: SkCanvas,
  side: -1 | 1,
  afterEndSec: number,
  baseY: number,
  hue: string,
  opacity: number,
): void {
  "worklet";
  if (opacity <= 0.001) return;
  for (let beam = 0; beam < 5; beam += 1) {
    const originX = STAGE_CENTER_X + side * (118 + beam * 59);
    const swayX = Math.sin((afterEndSec + 0.12) * 5 + beam * 0.45) * 101;
    const beamPath = Skia.Path.Polygon(
      [
        Skia.Point(originX, baseY),
        Skia.Point(originX + swayX - 22, 0),
        Skia.Point(originX + swayX + 22, 0),
      ],
      true,
    );
    const beamShader = createLinearShader(originX, baseY, originX + swayX, 0, [
      `${hue}4d`,
      `${hue}07`,
      "#ffd06500",
    ]);
    canvas.drawPath(beamPath, makeFillPaint(beamShader, opacity, BlendMode.Screen));
  }
}

function drawCelebrationSparklers(
  canvas: SkCanvas,
  show: BetShow,
  afterEndSec: number,
  tableCenterY: number,
  sparkCount: number,
): void {
  "worklet";
  for (let index = 0; index < sparkCount; index += 1) {
    const particle = show.particles[index];
    if (!particle) continue;
    const progress = (afterEndSec + 0.18 - particle.delay * 0.32) / 1.04;
    if (progress < 0 || progress >= 1) continue;
    const px =
      STAGE_CENTER_X +
      Math.cos(particle.angle) * (78 + 330 * easeOutCubic(progress) * particle.speed);
    const py =
      tableCenterY +
      Math.sin(particle.angle) * 166 * progress -
      177 * progress +
      202 * progress * progress;
    drawTwinkleSkia(
      canvas,
      px,
      py,
      particle.width * 1.48,
      particle.tone,
      pulseWave(progress),
      BlendMode.Screen,
    );
  }
}

function drawGoldFoilConfetti(
  canvas: SkCanvas,
  show: BetShow,
  afterEndSec: number,
  stageHeight: number,
  horizonY: number,
): void {
  "worklet";
  for (let index = 0; index < 105; index += 1) {
    const particle = show.particles[index];
    if (!particle) continue;
    const progress = (afterEndSec + 0.15 - particle.delay * 0.67) / 1.18;
    if (progress < 0 || progress >= 1) continue;
    const px = particle.x + 36 * Math.sin(particle.angle + progress * 5);
    const py = (stageHeight + 36) * (progress * 0.69 + 0.31 * progress * progress) - 12;
    if (Math.abs(px - STAGE_CENTER_X) < 124 && py < horizonY + 15) continue;

    canvas.save();
    canvas.translate(px, py);
    canvas.rotate(particle.spin * progress * RAD_TO_DEG, 0, 0);
    canvas.scale(0.17 + Math.abs(Math.cos(11 * progress + particle.angle)), 1);
    const foilShader = createLinearShader(
      -particle.width,
      -particle.width,
      particle.width,
      particle.width,
      ["#a9630f", "#ffdf83", "#ffffff", "#ffbf36", "#bb741a"],
    );
    canvas.drawRect(
      Skia.XYWHRect(
        -particle.width * 0.48,
        -particle.width,
        particle.width * 0.96,
        particle.width * 1.94,
      ),
      makeFillPaint(foilShader, pulseWave(progress) * 0.92, BlendMode.Screen),
    );
    canvas.restore();
  }
}

function drawTierFourAndFiveEffects(
  canvas: SkCanvas,
  show: BetShow,
  afterEndSec: number,
  stageHeight: number,
  horizonY: number,
  tableCenterY: number,
): void {
  "worklet";
  const isHighTier = show.tier === 5;
  const baseY = horizonY * 0.74;
  const wallFactor = pulseWave((afterEndSec + 0.19) / (isHighTier ? 1.52 : 1.15));
  const hue = isHighTier ? "#ffe393" : "#ffbd54";

  for (const side of [-1, 1] as const) {
    drawGlowSkia(
      canvas,
      STAGE_CENTER_X + 387 * side,
      (horizonY + stageHeight) * 0.5,
      109,
      221,
      hue,
      0.18 * wallFactor,
      0,
      BlendMode.Screen,
    );
    drawFountainJets(canvas, show, side, afterEndSec, baseY, isHighTier, hue);
    drawSweepingBeams(canvas, side, afterEndSec, baseY, hue, wallFactor);
  }

  drawCelebrationSparklers(canvas, show, afterEndSec, tableCenterY, isHighTier ? 95 : 54);
  if (!isHighTier) return;

  drawFireworkBurst(canvas, show, 107, horizonY * 0.362, 86, (afterEndSec + 0.13) / 1.13, 100);
  drawFireworkBurst(canvas, show, 691, horizonY * 0.33, 91, (afterEndSec + 0.037) / 1.15, 103);
  drawFireworkBurst(canvas, show, 218, horizonY * 0.29, 60, (afterEndSec - 0.247) / 0.96, 69);
  drawFireworkBurst(canvas, show, 596, horizonY * 0.33, 68, (afterEndSec - 0.36) / 1.11, 84);
  drawFireworkBurst(canvas, show, 70, horizonY * 0.3, 47, (afterEndSec - 0.55) / 0.94, 65);
  drawGoldFoilConfetti(canvas, show, afterEndSec, stageHeight, horizonY);
}

function drawTierThreeWallWash(
  canvas: SkCanvas,
  show: BetShow,
  afterEndSec: number,
  horizonY: number,
): void {
  "worklet";
  const look = TIER_LOOKS[show.tier];
  const wash = pulseWave((afterEndSec + 0.19) / 0.89);
  for (const side of [-1, 1] as const) {
    drawGlowSkia(
      canvas,
      STAGE_CENTER_X + 234 * side,
      horizonY * 0.57,
      176,
      101,
      look.accent,
      wash * 0.37,
      0,
      BlendMode.Screen,
    );
    drawGlowSkia(
      canvas,
      STAGE_CENTER_X + 221 * side,
      horizonY * 0.8,
      88,
      16,
      look.accent,
      wash * 0.52,
      0,
      BlendMode.Screen,
    );
    drawGlowSkia(
      canvas,
      STAGE_CENTER_X + 232 * side,
      horizonY,
      251,
      3,
      look.tint,
      wash * 0.68,
      0,
      BlendMode.Screen,
    );
  }
}

function drawRisingTableDust(
  canvas: SkCanvas,
  show: BetShow,
  afterEndSec: number,
  stageHeight: number,
  horizonY: number,
): void {
  "worklet";
  const look = TIER_LOOKS[show.tier];
  const dustCount = show.tier === 5 ? 68 : 34;
  for (let index = 0; index < dustCount; index += 1) {
    const particle = show.particles[index];
    if (!particle) continue;
    const progress = (afterEndSec + 0.25 - particle.unit * 0.23) / 0.87;
    if (progress <= 0 || progress >= 1) continue;
    const py = horizonY + 18 + particle.delay * (stageHeight - horizonY - 27) - 60 * progress;
    drawTwinkleSkia(
      canvas,
      particle.x,
      py,
      particle.width * 1.3,
      look.tint,
      pulseWave(progress) * 0.82,
      BlendMode.Screen,
    );
  }
}

function drawLandingPulses(
  canvas: SkCanvas,
  show: BetShow,
  playbackSec: number,
  tableCenterY: number,
): void {
  "worklet";
  const look = TIER_LOOKS[show.tier];
  for (let index = 0; index < show.pulses.length; index += 1) {
    const landing = show.pulses[index];
    if (!landing) continue;
    const glowFactor = pulseWave((playbackSec - landing.timeSec) / 0.255);
    if (glowFactor > 0) {
      drawGlowSkia(
        canvas,
        STAGE_CENTER_X + landing.x,
        tableCenterY + STAGE_TILT_RATIO * landing.y,
        120,
        78,
        look.tint,
        glowFactor * 0.25,
        0,
        BlendMode.Screen,
      );
    }
  }
}

export function drawTierLightsAndPulsesSkia(
  canvas: SkCanvas,
  show: BetShow,
  playbackSec: number,
  afterEndSec: number,
  stageHeight: number,
  horizonY: number,
  tableCenterY: number,
): void {
  "worklet";
  if (show.tier >= 4) {
    drawTierFourAndFiveEffects(canvas, show, afterEndSec, stageHeight, horizonY, tableCenterY);
  }
  if (show.tier >= 3) {
    drawTierThreeWallWash(canvas, show, afterEndSec, horizonY);
  }
  if (show.tier >= 4) {
    drawRisingTableDust(canvas, show, afterEndSec, stageHeight, horizonY);
  }
  if (show.tier >= 2) {
    drawLandingPulses(canvas, show, playbackSec, tableCenterY);
  }
}
