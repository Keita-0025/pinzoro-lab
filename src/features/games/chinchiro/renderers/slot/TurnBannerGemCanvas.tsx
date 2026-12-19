import {
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  rect,
  Skia,
  type SkPath,
  vec,
} from "@shopify/react-native-skia";
import { useEffect, useMemo } from "react";
import { StyleSheet } from "react-native";
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { PARENT_GOLD_DECORATION, type PlayerGemPalette } from "@/domain/session/playerColors.data";
import {
  TURN_BANNER_CHILD_BAR_HEIGHT,
  TURN_BANNER_CHILD_GLOW_ALPHA,
  TURN_BANNER_CHILD_HAIRLINE_HEIGHT,
  TURN_BANNER_CHILD_HAIRLINE_INSET,
  TURN_BANNER_DUST_DOTS,
  TURN_BANNER_GLOW_BLEED,
  TURN_BANNER_PARENT_BAR_HEIGHT,
  TURN_BANNER_PARENT_GLOW_RGBA,
  TURN_BANNER_PARENT_GLOW_ZERO_RGBA,
  TURN_BANNER_PARENT_GROOVE_HEIGHT,
  TURN_BANNER_PARENT_HAIRLINE_HEIGHT,
  TURN_BANNER_PARENT_HAIRLINE_INSET,
  TURN_BANNER_PARENT_SPECULAR_COLOR,
  TURN_BANNER_PARENT_SPECULAR_HEIGHT,
  TURN_BANNER_SHIMMER_CYCLE_MS,
  TURN_BANNER_SHIMMER_PAUSE_MS,
  TURN_BANNER_SHIMMER_REDUCED_PROGRESS,
  TURN_BANNER_SHIMMER_SKEW_X,
  TURN_BANNER_SPARKLES,
  type TurnBannerSparkleSpec,
} from "@/features/games/chinchiro/renderers/slot/turnBannerVisuals.data";

interface TurnBannerGemCanvasProps {
  readonly width: number;
  readonly bandHeight: number;
  readonly gem: PlayerGemPalette;
  readonly isParent: boolean;
  readonly reducedMotion: boolean;
}

const DARK_GLOSS_COLORS = [
  "rgba(255, 255, 255, 0.34)",
  "rgba(255, 255, 255, 0.12)",
  "rgba(255, 255, 255, 0)",
];
const LIGHT_GLOSS_COLORS = [
  "rgba(255, 255, 255, 0.26)",
  "rgba(255, 255, 255, 0.08)",
  "rgba(255, 255, 255, 0)",
];
const GLOSS_POSITIONS = [0, 0.55, 1];
const VIGNETTE_COLORS = [
  "rgba(0, 0, 0, 0.16)",
  "rgba(0, 0, 0, 0)",
  "rgba(0, 0, 0, 0)",
  "rgba(0, 0, 0, 0.22)",
];
const VIGNETTE_POSITIONS = [0, 0.28, 0.72, 1];
const SHIMMER_COLORS = [
  "rgba(255, 255, 255, 0)",
  "rgba(255, 255, 255, 0.06)",
  "rgba(255, 255, 255, 0.28)",
  "rgba(255, 255, 255, 0.06)",
  "rgba(255, 255, 255, 0)",
];
const SHIMMER_POSITIONS = [0, 0.28, 0.5, 0.72, 1];
const GEM_RADIAL_POSITIONS = [0, 0.46, 1];
const CHILD_BAR_POSITIONS = [0, 0.5, 1];
const PARENT_BAR_COLORS = [...PARENT_GOLD_DECORATION.barGradientStops];

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "");
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildUpperGlossArcPath(width: number, bandHeight: number): SkPath {
  const topY = TURN_BANNER_GLOW_BLEED;
  const edgeY = topY + bandHeight * 0.34;
  const ctrlY = topY + bandHeight * 0.54;
  const builder = Skia.PathBuilder.Make();
  builder.moveTo(0, topY);
  builder.lineTo(width, topY);
  builder.lineTo(width, edgeY);
  builder.quadTo(width * 0.5, ctrlY, 0, edgeY);
  builder.close();
  return builder.detach();
}

function buildFourPointStarPath(cx: number, cy: number, radius: number): SkPath {
  const inner = radius * 0.22;
  const builder = Skia.PathBuilder.Make();
  builder.moveTo(cx, cy - radius);
  builder.quadTo(cx + inner * 0.6, cy - inner * 0.6, cx + radius, cy);
  builder.quadTo(cx + inner * 0.6, cy + inner * 0.6, cx, cy + radius);
  builder.quadTo(cx - inner * 0.6, cy + inner * 0.6, cx - radius, cy);
  builder.quadTo(cx - inner * 0.6, cy - inner * 0.6, cx, cy - radius);
  builder.close();
  return builder.detach();
}

function TurnBannerSparkleStar({
  spec,
  width,
  bandHeight,
  shimmerProgress,
  reducedMotion,
  color,
}: {
  readonly spec: TurnBannerSparkleSpec;
  readonly width: number;
  readonly bandHeight: number;
  readonly shimmerProgress: SharedValue<number>;
  readonly reducedMotion: boolean;
  readonly color: string;
}) {
  const starPath = useMemo(
    () =>
      buildFourPointStarPath(
        spec.xNorm * width,
        TURN_BANNER_GLOW_BLEED + spec.yNorm * bandHeight,
        spec.radiusPx,
      ),
    [bandHeight, spec.radiusPx, spec.xNorm, spec.yNorm, width],
  );

  const opacity = useDerivedValue(() => {
    if (reducedMotion) return spec.baseOpacity * 0.82;
    const wave = 0.5 + 0.5 * Math.sin(shimmerProgress.value * Math.PI * 2 + spec.phaseRad);
    return spec.baseOpacity * (0.4 + 0.6 * wave);
  }, [reducedMotion, shimmerProgress, spec.baseOpacity, spec.phaseRad]);

  return <Path color={color} opacity={opacity} path={starPath} />;
}

function ParentTrimLayers({
  width,
  bandHeight,
}: {
  readonly width: number;
  readonly bandHeight: number;
}) {
  const topY = TURN_BANNER_GLOW_BLEED;
  const bottomY = TURN_BANNER_GLOW_BLEED + bandHeight;
  const topGrooveY = topY + TURN_BANNER_PARENT_BAR_HEIGHT;
  const topHairlineY =
    topGrooveY + TURN_BANNER_PARENT_GROOVE_HEIGHT + TURN_BANNER_PARENT_HAIRLINE_INSET;
  const bottomBarY = bottomY - TURN_BANNER_PARENT_BAR_HEIGHT;
  const bottomGrooveY = bottomBarY - TURN_BANNER_PARENT_GROOVE_HEIGHT;
  const bottomHairlineY =
    bottomGrooveY - TURN_BANNER_PARENT_HAIRLINE_INSET - TURN_BANNER_PARENT_HAIRLINE_HEIGHT;

  return (
    <Group>
      <Rect height={TURN_BANNER_PARENT_BAR_HEIGHT} width={width} x={0} y={topY}>
        <LinearGradient colors={PARENT_BAR_COLORS} end={vec(width, topY)} start={vec(0, topY)} />
      </Rect>
      <Rect
        color={TURN_BANNER_PARENT_SPECULAR_COLOR}
        height={TURN_BANNER_PARENT_SPECULAR_HEIGHT}
        width={width}
        x={0}
        y={topY}
      />
      <Rect
        color={PARENT_GOLD_DECORATION.grooveBg}
        height={TURN_BANNER_PARENT_GROOVE_HEIGHT}
        width={width}
        x={0}
        y={topGrooveY}
      />
      <Rect
        color={PARENT_GOLD_DECORATION.hairlineColor}
        height={TURN_BANNER_PARENT_HAIRLINE_HEIGHT}
        width={width}
        x={0}
        y={topHairlineY}
      />

      <Rect
        color={PARENT_GOLD_DECORATION.hairlineColor}
        height={TURN_BANNER_PARENT_HAIRLINE_HEIGHT}
        width={width}
        x={0}
        y={bottomHairlineY}
      />
      <Rect
        color={PARENT_GOLD_DECORATION.grooveBg}
        height={TURN_BANNER_PARENT_GROOVE_HEIGHT}
        width={width}
        x={0}
        y={bottomGrooveY}
      />
      <Rect height={TURN_BANNER_PARENT_BAR_HEIGHT} width={width} x={0} y={bottomBarY}>
        <LinearGradient
          colors={PARENT_BAR_COLORS}
          end={vec(width, bottomBarY)}
          start={vec(0, bottomBarY)}
        />
      </Rect>
      <Rect
        color={TURN_BANNER_PARENT_SPECULAR_COLOR}
        height={TURN_BANNER_PARENT_SPECULAR_HEIGHT}
        width={width}
        x={0}
        y={bottomY - TURN_BANNER_PARENT_SPECULAR_HEIGHT}
      />
    </Group>
  );
}

function ChildTrimLayers({
  width,
  bandHeight,
  gem,
}: {
  readonly width: number;
  readonly bandHeight: number;
  readonly gem: PlayerGemPalette;
}) {
  const topY = TURN_BANNER_GLOW_BLEED;
  const bottomY = TURN_BANNER_GLOW_BLEED + bandHeight;
  const edgeColors = useMemo(() => [gem.edge, "#FFFFFF", gem.edge], [gem.edge]);
  const hairlineColor = gem.isLightSurface
    ? "rgba(255, 255, 255, 0.56)"
    : "rgba(255, 255, 255, 0.36)";
  const topHairlineY = topY + TURN_BANNER_CHILD_BAR_HEIGHT + TURN_BANNER_CHILD_HAIRLINE_INSET;
  const bottomBarY = bottomY - TURN_BANNER_CHILD_BAR_HEIGHT;
  const bottomHairlineY =
    bottomBarY - TURN_BANNER_CHILD_HAIRLINE_INSET - TURN_BANNER_CHILD_HAIRLINE_HEIGHT;

  return (
    <Group>
      <Rect height={TURN_BANNER_CHILD_BAR_HEIGHT} width={width} x={0} y={topY}>
        <LinearGradient
          colors={edgeColors}
          end={vec(width, topY)}
          positions={CHILD_BAR_POSITIONS}
          start={vec(0, topY)}
        />
      </Rect>
      <Rect
        color={hairlineColor}
        height={TURN_BANNER_CHILD_HAIRLINE_HEIGHT}
        width={width}
        x={0}
        y={topHairlineY}
      />

      <Rect
        color={hairlineColor}
        height={TURN_BANNER_CHILD_HAIRLINE_HEIGHT}
        width={width}
        x={0}
        y={bottomHairlineY}
      />
      <Rect height={TURN_BANNER_CHILD_BAR_HEIGHT} width={width} x={0} y={bottomBarY}>
        <LinearGradient
          colors={edgeColors}
          end={vec(width, bottomBarY)}
          positions={CHILD_BAR_POSITIONS}
          start={vec(0, bottomBarY)}
        />
      </Rect>
    </Group>
  );
}

export function TurnBannerGemCanvas({
  width,
  bandHeight,
  gem,
  isParent,
  reducedMotion,
}: TurnBannerGemCanvasProps) {
  const shimmerProgress = useSharedValue(reducedMotion ? TURN_BANNER_SHIMMER_REDUCED_PROGRESS : 0);

  useEffect(() => {
    cancelAnimation(shimmerProgress);
    if (reducedMotion) {
      shimmerProgress.value = TURN_BANNER_SHIMMER_REDUCED_PROGRESS;
      return;
    }
    shimmerProgress.value = 0;
    shimmerProgress.value = withRepeat(
      withSequence(
        withTiming(1, {
          duration: TURN_BANNER_SHIMMER_CYCLE_MS,
          easing: Easing.inOut(Easing.quad),
        }),
        withTiming(1, { duration: TURN_BANNER_SHIMMER_PAUSE_MS }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(shimmerProgress);
    };
  }, [reducedMotion, shimmerProgress]);

  const totalHeight = bandHeight + TURN_BANNER_GLOW_BLEED * 2;
  const shimmerWidth = Math.max(88, width * 0.34);

  const bandRect = useMemo(
    () => rect(0, TURN_BANNER_GLOW_BLEED, Math.max(1, width), Math.max(1, bandHeight)),
    [bandHeight, width],
  );
  const glossArcPath = useMemo(
    () => buildUpperGlossArcPath(Math.max(1, width), Math.max(1, bandHeight)),
    [bandHeight, width],
  );
  const gemRadialColors = useMemo(
    () => [gem.highlight, gem.main, gem.deep],
    [gem.deep, gem.highlight, gem.main],
  );
  const topGlowColors = useMemo(
    () =>
      isParent
        ? [TURN_BANNER_PARENT_GLOW_ZERO_RGBA, TURN_BANNER_PARENT_GLOW_RGBA]
        : [hexToRgba(gem.glow, 0), hexToRgba(gem.glow, TURN_BANNER_CHILD_GLOW_ALPHA)],
    [gem.glow, isParent],
  );
  const bottomGlowColors = useMemo(
    () =>
      isParent
        ? [TURN_BANNER_PARENT_GLOW_RGBA, TURN_BANNER_PARENT_GLOW_ZERO_RGBA]
        : [hexToRgba(gem.glow, TURN_BANNER_CHILD_GLOW_ALPHA), hexToRgba(gem.glow, 0)],
    [gem.glow, isParent],
  );

  const shimmerTransform = useDerivedValue(() => {
    const skewPad = bandHeight * 0.45;
    const travel = width + shimmerWidth + skewPad * 2;
    return [
      { translateX: -shimmerWidth - skewPad + shimmerProgress.value * travel },
      { skewX: TURN_BANNER_SHIMMER_SKEW_X },
    ];
  }, [bandHeight, shimmerProgress, shimmerWidth, width]);

  if (width <= 0 || bandHeight <= 0) {
    return null;
  }

  const glossColors = gem.isLightSurface ? LIGHT_GLOSS_COLORS : DARK_GLOSS_COLORS;
  const sparkleColor = gem.isLightSurface ? "#FFFFFF" : "#FFFDF2";
  const dustColor = gem.isLightSurface ? "rgba(255, 255, 255, 0.85)" : "#FFF8E7";
  const bottomEdgeY = TURN_BANNER_GLOW_BLEED + bandHeight;

  return (
    <Canvas pointerEvents="none" style={[styles.canvas, { width, height: totalHeight }]}>
      <Rect height={TURN_BANNER_GLOW_BLEED} width={width} x={0} y={0}>
        <LinearGradient
          colors={topGlowColors}
          end={vec(0, TURN_BANNER_GLOW_BLEED)}
          start={vec(0, 0)}
        />
      </Rect>
      <Rect height={TURN_BANNER_GLOW_BLEED} width={width} x={0} y={bottomEdgeY}>
        <LinearGradient
          colors={bottomGlowColors}
          end={vec(0, totalHeight)}
          start={vec(0, bottomEdgeY)}
        />
      </Rect>

      <Rect height={bandHeight} width={width} x={0} y={TURN_BANNER_GLOW_BLEED}>
        <RadialGradient
          c={vec(width * 0.5, TURN_BANNER_GLOW_BLEED + bandHeight * 0.42)}
          colors={gemRadialColors}
          positions={GEM_RADIAL_POSITIONS}
          r={Math.max(width * 0.68, bandHeight * 1.25)}
        />
      </Rect>
      <Rect height={bandHeight} width={width} x={0} y={TURN_BANNER_GLOW_BLEED}>
        <LinearGradient
          colors={VIGNETTE_COLORS}
          end={vec(0, bottomEdgeY)}
          positions={VIGNETTE_POSITIONS}
          start={vec(0, TURN_BANNER_GLOW_BLEED)}
        />
      </Rect>

      <Group clip={bandRect}>
        <Path path={glossArcPath}>
          <LinearGradient
            colors={glossColors}
            end={vec(0, TURN_BANNER_GLOW_BLEED + bandHeight * 0.54)}
            positions={GLOSS_POSITIONS}
            start={vec(0, TURN_BANNER_GLOW_BLEED)}
          />
        </Path>

        <Group
          opacity={reducedMotion ? 0.55 : 1}
          origin={vec(0, TURN_BANNER_GLOW_BLEED + bandHeight * 0.5)}
          transform={shimmerTransform}
        >
          <Rect height={bandHeight + 8} width={shimmerWidth} x={0} y={TURN_BANNER_GLOW_BLEED - 4}>
            <LinearGradient
              colors={SHIMMER_COLORS}
              end={vec(shimmerWidth, 0)}
              positions={SHIMMER_POSITIONS}
              start={vec(0, 0)}
            />
          </Rect>
        </Group>

        {TURN_BANNER_DUST_DOTS.map((dot) => (
          <Circle
            color={dustColor}
            cx={dot.xNorm * width}
            cy={TURN_BANNER_GLOW_BLEED + dot.yNorm * bandHeight}
            key={dot.id}
            opacity={dot.opacity}
            r={dot.radiusPx}
          />
        ))}

        {TURN_BANNER_SPARKLES.map((star) => (
          <TurnBannerSparkleStar
            bandHeight={bandHeight}
            color={sparkleColor}
            key={star.id}
            reducedMotion={reducedMotion}
            shimmerProgress={shimmerProgress}
            spec={star}
            width={width}
          />
        ))}
      </Group>

      {isParent ? (
        <ParentTrimLayers bandHeight={bandHeight} width={width} />
      ) : (
        <ChildTrimLayers bandHeight={bandHeight} gem={gem} width={width} />
      )}
    </Canvas>
  );
}

const styles = StyleSheet.create({
  canvas: {
    position: "absolute",
    top: -TURN_BANNER_GLOW_BLEED,
    left: 0,
    right: 0,
  },
});
