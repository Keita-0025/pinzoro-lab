import { describe, expect, it } from "vitest";
import { CUTIN_DEFINITIONS, CUTIN_KINDS } from "@/domain/games/chinchiro/cutin.data";
import {
  evaluateChanceSlashFrame,
  resolveBannerCutinFamily,
  resolveChanceBandHeight,
  resolveSecondaryBandStartX,
} from "@/domain/games/chinchiro/cutinMotion";
import {
  CHANCE_CUTIN_KINDS,
  CHANCE_SLASH_TIER_SPECS,
  CHANCE_SLASH_TIMING,
  DANGER_BANNER_CUTIN_KINDS,
  DANGER_NOISE_TIMING,
} from "@/domain/games/chinchiro/cutinMotion.data";
import { evaluateDangerNoiseFrame } from "@/domain/games/chinchiro/dangerCutinMotion";

describe("resolveBannerCutinFamily", () => {
  it("チャンス系5種・危険系2種・非バナー4種を正確に分類する", () => {
    for (const kind of CHANCE_CUTIN_KINDS) {
      expect(resolveBannerCutinFamily(kind)).toBe("chance_slash");
    }
    expect(resolveBannerCutinFamily("gray")).toBe("danger_gray");
    expect(resolveBannerCutinFamily("black")).toBe("danger_black");

    for (const nonBanner of ["vip_hip", "vip_cleavage", "vip_mpose", "blood"] as const) {
      expect(resolveBannerCutinFamily(nonBanner)).toBe("none");
    }
    expect(CUTIN_KINDS).toHaveLength(11);
  });
});

describe("chance slash tier progression and timeline", () => {
  it("blue→green→yellow→red→rainbowのランク昇格差が単調強化される", () => {
    const tiers = CHANCE_CUTIN_KINDS.map((kind) => CHANCE_SLASH_TIER_SPECS[kind]);

    for (let i = 1; i < tiers.length; i += 1) {
      const prev = tiers[i - 1];
      const next = tiers[i];
      expect(prev).toBeDefined();
      expect(next).toBeDefined();
      if (!prev || !next) continue;

      expect(next.rank).toBe(prev.rank + 1);
      expect(next.bandHeightRatio).toBeGreaterThan(prev.bandHeightRatio);
      expect(resolveChanceBandHeight(next.kind, 844)).toBeGreaterThan(
        resolveChanceBandHeight(prev.kind, 844),
      );
      expect(next.speedLineCount).toBeGreaterThan(prev.speedLineCount);
      expect(next.sparkCount).toBeGreaterThan(prev.sparkCount);
      expect(next.shakeAmplitudePx).toBeGreaterThan(prev.shakeAmplitudePx);
      expect(next.secondaryBandCount).toBeGreaterThanOrEqual(prev.secondaryBandCount);
    }

    expect(CHANCE_SLASH_TIER_SPECS.blue.secondaryBandCount).toBe(1);
    expect(CHANCE_SLASH_TIER_SPECS.green.secondaryBandCount).toBe(1);
    expect(CHANCE_SLASH_TIER_SPECS.yellow.secondaryBandCount).toBe(2);
    expect(CHANCE_SLASH_TIER_SPECS.red.secondaryBandCount).toBe(2);
    expect(CHANCE_SLASH_TIER_SPECS.rainbow.secondaryBandCount).toBe(3);

    expect(CHANCE_SLASH_TIER_SPECS.blue.hasShockwaveRing).toBe(false);
    expect(CHANCE_SLASH_TIER_SPECS.green.hasShockwaveRing).toBe(false);
    expect(CHANCE_SLASH_TIER_SPECS.yellow.hasShockwaveRing).toBe(true);
    expect(CHANCE_SLASH_TIER_SPECS.red.hasShockwaveRing).toBe(true);
    expect(CHANCE_SLASH_TIER_SPECS.rainbow.hasShockwaveRing).toBe(true);

    expect(CHANCE_SLASH_TIER_SPECS.yellow.hasFlashBurst).toBe(false);
    expect(CHANCE_SLASH_TIER_SPECS.red.hasFlashBurst).toBe(true);
    expect(CHANCE_SLASH_TIER_SPECS.rainbow.hasFlashBurst).toBe(true);
  });

  it("入場(0-145ms)で先制ブレード一閃→主帯スナップ展開→着地衝撃、退場(ラスト155ms)で斜め抜け＆一閃収束する", () => {
    const durationMs = CUTIN_DEFINITIONS.red.durationMs;

    const earlyBlade = evaluateChanceSlashFrame("red", 36, durationMs, false);
    expect(earlyBlade.phase).toBe("entry");
    expect(earlyBlade.angleDeg).toBe(CHANCE_SLASH_TIMING.angleDeg);
    expect(earlyBlade.textAngleDeg).toBe(CHANCE_SLASH_TIMING.textAngleDeg);
    expect(earlyBlade.bladeFlashAlpha).toBeGreaterThan(0.7);
    expect(earlyBlade.bandSlideNorm).toBeLessThan(-0.5);

    const impact = evaluateChanceSlashFrame("red", 132, durationMs, false);
    expect(Math.hypot(impact.shakeX, impact.shakeY)).toBeGreaterThan(1);
    expect(impact.shockwaveAlpha).toBeGreaterThan(0);
    expect(impact.flashBurstAlpha).toBeGreaterThan(0);
    expect(impact.textGhostAlpha).toBeGreaterThan(0);

    const blueImpact = evaluateChanceSlashFrame(
      "blue",
      132,
      CUTIN_DEFINITIONS.blue.durationMs,
      false,
    );
    expect(blueImpact.shockwaveAlpha).toBe(0);
    expect(blueImpact.flashBurstAlpha).toBe(0);
    expect(Math.hypot(impact.shakeX, impact.shakeY)).toBeGreaterThan(
      Math.hypot(blueImpact.shakeX, blueImpact.shakeY),
    );

    const sustain = evaluateChanceSlashFrame("red", 560, durationMs, false);
    expect(sustain.phase).toBe("sustain");
    expect(sustain.bandSlideNorm).toBe(0);
    expect(sustain.bandScaleY).toBe(1);
    expect(sustain.bandAlpha).toBe(1);
    expect(sustain.textAlpha).toBe(1);
    expect(sustain.textTranslateXNorm).toBe(0);
    expect(sustain.shakeX).toBe(0);
    expect(sustain.shakeY).toBe(0);

    const exitMid = evaluateChanceSlashFrame("red", durationMs - 65, durationMs, false);
    expect(exitMid.phase).toBe("exit");
    expect(exitMid.bandSlideNorm).toBeGreaterThan(0.15);
    expect(exitMid.bandScaleY).toBeLessThan(0.5);
    expect(exitMid.exitConvergenceAlpha).toBeGreaterThan(0.5);
    expect(exitMid.textTranslateXNorm).toBeGreaterThan(0.1);

    const exitEnd = evaluateChanceSlashFrame("red", durationMs, durationMs, false);
    expect(exitEnd.bandAlpha).toBe(0);
    expect(exitEnd.vignetteAlpha).toBe(0);
    expect(exitEnd.textAlpha).toBe(0);
  });

  it("セカンダリ光帯は主帯と逆方向（右→左）へスライドする", () => {
    const xEarly = resolveSecondaryBandStartX(1000, 620, 0.1, 1, false);
    const xMid = resolveSecondaryBandStartX(1000, 620, 0.3, 1, false);
    const xLate = resolveSecondaryBandStartX(1000, 620, 0.5, 1, false);
    expect(xMid).toBeLessThan(xEarly);
    expect(xLate).toBeLessThan(xMid);

    const xReducedA = resolveSecondaryBandStartX(1000, 620, 0.1, 1, true);
    const xReducedB = resolveSecondaryBandStartX(1000, 620, 0.5, 1, true);
    expect(xReducedA).toBe(xReducedB);
  });

  it("reducedMotion時はシェイク・フラッシュ・衝撃波・ゴースト残像を止め、斜め帯の静止構図になる", () => {
    for (const kind of CHANCE_CUTIN_KINDS) {
      const durationMs = CUTIN_DEFINITIONS[kind].durationMs;
      for (const sampleMs of [0, 50, 130, 500, durationMs - 160]) {
        const frame = evaluateChanceSlashFrame(kind, sampleMs, durationMs, true);
        expect(frame.angleDeg).toBe(-10);
        expect(frame.bandSlideNorm).toBe(0);
        expect(frame.bandScaleY).toBe(1);
        expect(frame.bandAlpha).toBe(1);
        expect(frame.shakeX).toBe(0);
        expect(frame.shakeY).toBe(0);
        expect(frame.shockwaveAlpha).toBe(0);
        expect(frame.flashBurstAlpha).toBe(0);
        expect(frame.textGhostAlpha).toBe(0);
        expect(frame.textTranslateXNorm).toBe(0);
      }
    }
  });
});

describe("danger noise cutin timeline (gray vs black)", () => {
  it("grayはブラックアウト・スタッター・RGB色収差を使わず、ゆっくり沈降しながら微拡大して浮かぶ", () => {
    const durationMs = CUTIN_DEFINITIONS.gray.durationMs;
    const early = evaluateDangerNoiseFrame("gray", 40, durationMs, false);
    const mid = evaluateDangerNoiseFrame("gray", 560, durationMs, false);
    const late = evaluateDangerNoiseFrame("gray", 920, durationMs, false);
    const end = evaluateDangerNoiseFrame("gray", durationMs, durationMs, false);

    expect(early.blackoutAlpha).toBe(0);
    expect(mid.blackoutAlpha).toBe(0);
    expect(mid.crimsonPulseAlpha).toBe(0);
    expect(mid.chromaticOffsetPx).toBe(0);
    expect(mid.stutterOffsetX).toBe(0);
    expect(mid.sliceGlitchActive).toBe(false);
    expect(late.bandOffsetYNorm).toBeGreaterThan(early.bandOffsetYNorm);
    expect(late.textScale).toBeGreaterThan(early.textScale);
    expect(end.bandAlpha).toBe(0);
    expect(end.textAlpha).toBe(0);
  });

  it("blackは0-75msで電源落ち暗転し、その後シャッター沈下・深紅脈動・スタッター・RGB色収差・退場フリッカーを行う", () => {
    const durationMs = CUTIN_DEFINITIONS.black.durationMs;

    const blackout = evaluateDangerNoiseFrame("black", 30, durationMs, false);
    expect(blackout.phase).toBe("blackout");
    expect(blackout.blackoutAlpha).toBeGreaterThan(0.9);
    expect(blackout.bandAlpha).toBe(0);
    expect(blackout.textAlpha).toBe(0);

    const blackoutFlash = evaluateDangerNoiseFrame(
      "black",
      DANGER_NOISE_TIMING.blackoutEndMs * 0.78,
      durationMs,
      false,
    );
    expect(blackoutFlash.blackoutScanFlashAlpha).toBeGreaterThan(0);

    const shutterEntry = evaluateDangerNoiseFrame("black", 110, durationMs, false);
    expect(shutterEntry.phase).toBe("entry");
    expect(shutterEntry.blackoutAlpha).toBe(0);
    expect(shutterEntry.bandOffsetYNorm).toBeLessThan(0);
    expect(shutterEntry.bandAlpha).toBeGreaterThan(0);

    let sawStutter = false;
    let sawSliceGlitch = false;
    for (let ms = 220; ms <= 900; ms += 20) {
      const f = evaluateDangerNoiseFrame("black", ms, durationMs, false);
      expect(f.crimsonPulseAlpha).toBeGreaterThan(0);
      expect(f.chromaticOffsetPx).toBeGreaterThanOrEqual(2);
      if (Math.abs(f.stutterOffsetX) >= 6) sawStutter = true;
      if (f.sliceGlitchActive) sawSliceGlitch = true;
    }
    expect(sawStutter).toBe(true);
    expect(sawSliceGlitch).toBe(true);

    const exitSamples: number[] = [];
    for (let ms = durationMs - DANGER_NOISE_TIMING.blackExitMs + 10; ms <= durationMs; ms += 18) {
      exitSamples.push(evaluateDangerNoiseFrame("black", ms, durationMs, false).flickerAlpha);
    }
    expect(Math.min(...exitSamples)).toBeLessThan(0.2);
    expect(Math.max(...exitSamples)).toBeGreaterThan(0.5);
    expect(evaluateDangerNoiseFrame("black", durationMs, durationMs, false).flickerAlpha).toBe(0);
  });

  it("危険系2種はreducedMotion時にブラックアウト・スタッター・フリッカーを止めて静止構図になる", () => {
    for (const kind of DANGER_BANNER_CUTIN_KINDS) {
      const durationMs = CUTIN_DEFINITIONS[kind].durationMs;
      for (const sampleMs of [0, 40, 300, 700, durationMs - 140]) {
        const frame = evaluateDangerNoiseFrame(kind, sampleMs, durationMs, true);
        expect(frame.blackoutAlpha).toBe(0);
        expect(frame.stutterOffsetX).toBe(0);
        expect(frame.stutterOffsetY).toBe(0);
        expect(frame.sliceGlitchActive).toBe(false);
        expect(frame.bandAlpha).toBeGreaterThan(0.8);
        expect(frame.textAlpha).toBe(1);
      }
    }
    const blackReduced = evaluateDangerNoiseFrame("black", 500, 1180, true);
    expect(blackReduced.crimsonPulseAlpha).toBeGreaterThan(0);
    expect(blackReduced.chromaticOffsetPx).toBeGreaterThan(0);
  });
});

function expectAllNumbersFinite(frame: object): void {
  for (const value of Object.values(frame)) {
    if (typeof value === "number") {
      expect(Number.isFinite(value)).toBe(true);
    }
  }
}

describe("cutinMotion boundary clamping", () => {
  it("範囲外の時刻や不正なdurationMsでもNaNやInfinityを出さず安全にクランプする", () => {
    for (const elapsed of [-100, 0, 5000, Number.NaN]) {
      for (const duration of [0, -50, 1120, Number.NaN]) {
        expectAllNumbersFinite(evaluateChanceSlashFrame("rainbow", elapsed, duration, false));
        expectAllNumbersFinite(evaluateDangerNoiseFrame("black", elapsed, duration, false));
      }
    }
  });
});
