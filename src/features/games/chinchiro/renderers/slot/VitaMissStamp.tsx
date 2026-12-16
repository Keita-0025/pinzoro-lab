import {
  BlurMask,
  Canvas,
  Group,
  LinearGradient,
  Path,
  Skia,
  type SkPath,
  vec,
} from "@shopify/react-native-skia";
import { useEffect, useMemo } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  MISS_CRIMSON_GOLD_STOPS,
  MISS_SIGNATURE_COMMANDS,
  MISS_SIGNATURE_VIEWBOX,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";

interface CompiledSignaturePath {
  readonly id: string;
  readonly kind: "stroke" | "fill";
  readonly path: SkPath;
  readonly width: number;
}

const STAMP_WIDTH = 172;
const STAMP_HEIGHT = 68;
const TILT_RAD = (-5 * Math.PI) / 180;

let cachedMissPaths: readonly CompiledSignaturePath[] | null = null;

function getMissSignaturePaths(): readonly CompiledSignaturePath[] {
  if (cachedMissPaths !== null) return cachedMissPaths;
  const compiled: CompiledSignaturePath[] = [];
  for (let idx = 0; idx < MISS_SIGNATURE_COMMANDS.length; idx += 1) {
    const command = MISS_SIGNATURE_COMMANDS[idx];
    if (!command) continue;
    const parsed = Skia.Path.MakeFromSVGString(command.svg);
    if (!parsed) continue;
    compiled.push({
      id: `miss-${idx}`,
      kind: command.kind,
      path: parsed,
      width: command.kind === "stroke" ? command.width : 0,
    });
  }
  cachedMissPaths = compiled;
  return compiled;
}

interface VitaMissStampProps {
  readonly visible: boolean;
}

export function VitaMissStamp({ visible }: VitaMissStampProps) {
  const reducedMotion = useReducedMotion();
  const opacityShared = useSharedValue(0);
  const scaleShared = useSharedValue(1);
  const paths = useMemo(() => getMissSignaturePaths(), []);

  useEffect(() => {
    cancelAnimation(opacityShared);
    cancelAnimation(scaleShared);
    if (!visible) {
      opacityShared.value = 0;
      scaleShared.value = 1;
      return;
    }

    if (reducedMotion) {
      opacityShared.value = 1;
      scaleShared.value = 1;
      return;
    }

    opacityShared.value = 0;
    scaleShared.value = 1.24;
    opacityShared.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) });
    scaleShared.value = withSequence(
      withTiming(0.96, { duration: 150, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 140, easing: Easing.out(Easing.quad) }),
    );

    return () => {
      cancelAnimation(opacityShared);
      cancelAnimation(scaleShared);
    };
  }, [opacityShared, reducedMotion, scaleShared, visible]);

  const animatedContainerStyle = useAnimatedStyle(() => ({
    opacity: opacityShared.value,
    transform: [{ scale: scaleShared.value }],
  }));

  if (!visible) return null;

  const scaleX = (STAMP_WIDTH * 0.92) / MISS_SIGNATURE_VIEWBOX.width;
  const scaleY = (STAMP_HEIGHT * 0.92) / MISS_SIGNATURE_VIEWBOX.height;
  const uniformScale = Math.min(scaleX, scaleY);
  const originX = STAMP_WIDTH * 0.5;
  const originY = STAMP_HEIGHT * 0.5;
  const offsetX = (STAMP_WIDTH - MISS_SIGNATURE_VIEWBOX.width * uniformScale) * 0.5;
  const offsetY = (STAMP_HEIGHT - MISS_SIGNATURE_VIEWBOX.height * uniformScale) * 0.5;

  return (
    <Animated.View
      accessibilityLabel="Miss"
      pointerEvents="none"
      style={[styles.container, animatedContainerStyle]}
    >
      <Canvas style={styles.canvas}>
        <Group origin={vec(originX, originY)} transform={[{ rotate: TILT_RAD }]}>
          <Group
            transform={[{ translateX: offsetX }, { translateY: offsetY }, { scale: uniformScale }]}
          >
            <Group opacity={0.48}>
              <BlurMask blur={7} style="normal" />
              {paths.map((item) =>
                item.kind === "stroke" ? (
                  <Path
                    color="#D63B59"
                    key={`glow-${item.id}`}
                    path={item.path}
                    strokeCap="round"
                    strokeJoin="round"
                    strokeWidth={item.width + 2.4}
                    style="stroke"
                  />
                ) : (
                  <Path color="#D63B59" key={`glow-${item.id}`} path={item.path} style="fill" />
                ),
              )}
            </Group>

            <Group>
              {paths.map((item) =>
                item.kind === "stroke" ? (
                  <Path
                    key={item.id}
                    path={item.path}
                    strokeCap="round"
                    strokeJoin="round"
                    strokeWidth={item.width}
                    style="stroke"
                  >
                    <LinearGradient
                      colors={[...MISS_CRIMSON_GOLD_STOPS]}
                      end={vec(MISS_SIGNATURE_VIEWBOX.width, MISS_SIGNATURE_VIEWBOX.height * 0.72)}
                      start={vec(12, 10)}
                    />
                  </Path>
                ) : (
                  <Path key={item.id} path={item.path} style="fill">
                    <LinearGradient
                      colors={[...MISS_CRIMSON_GOLD_STOPS]}
                      end={vec(MISS_SIGNATURE_VIEWBOX.width, MISS_SIGNATURE_VIEWBOX.height * 0.72)}
                      start={vec(12, 10)}
                    />
                  </Path>
                ),
              )}
            </Group>

            <Group opacity={0.45}>
              {paths
                .filter((item) => item.kind === "stroke")
                .map((item) => (
                  <Path
                    color="#FFF7DC"
                    key={`sheen-${item.id}`}
                    path={item.path}
                    strokeCap="round"
                    strokeJoin="round"
                    strokeWidth={Math.max(0.65, item.width * 0.42)}
                    style="stroke"
                  />
                ))}
            </Group>
          </Group>
        </Group>
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: STAMP_WIDTH,
    height: STAMP_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  canvas: {
    width: STAMP_WIDTH,
    height: STAMP_HEIGHT,
  },
});
