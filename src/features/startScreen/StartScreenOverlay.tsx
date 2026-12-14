import {
  Canvas,
  Circle,
  Fill,
  Group,
  ImageShader,
  RadialGradient,
  Shader,
  type SkImage,
  Skia,
  Image as SkiaImage,
  useImage,
  vec,
} from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  type FrameInfo,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import {
  advanceStartScreenState,
  computeHipImageRect,
  computeStartScreenVisualFrame,
  createInitialStartScreenState,
  handleStartScreenTap,
  type StartScreenState,
  triggerHipEntry,
} from "@/domain/startScreen/startScreenMotion";
import {
  START_DUST_PARTICLES,
  START_SCREEN_BG_HEX,
  type StartDustParticleSpec,
} from "@/domain/startScreen/startScreenMotion.data";
import {
  playStartScreenHipJiggleHaptic,
  playStartScreenTeaseHaptic,
} from "@/infrastructure/device/haptics";
import { HIP_INTRO_SKSL } from "./hipShader.data";

const START_SCREEN_HIP_ASSET = require("../../../assets/start-screen-hip.png");
const MAX_FRAME_DELTA_MS = 50;
let cachedHipRuntimeEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;

function getHipRuntimeEffect() {
  if (cachedHipRuntimeEffect === undefined) {
    cachedHipRuntimeEffect = Skia.RuntimeEffect.Make(HIP_INTRO_SKSL);
  }
  return cachedHipRuntimeEffect;
}

interface StartScreenOverlayProps {
  readonly homeRevealShared: SharedValue<number>;
  readonly homeScaleShared: SharedValue<number>;
  readonly onComplete: () => void;
}

interface DustParticleProps {
  readonly spec: StartDustParticleSpec;
  readonly width: number;
  readonly height: number;
  readonly clockMs: SharedValue<number>;
  readonly reducedMotion: boolean;
}

function FloatingDustParticle({ spec, width, height, clockMs, reducedMotion }: DustParticleProps) {
  const cx = useDerivedValue(() => {
    const timeSec = reducedMotion ? 0 : clockMs.value * 0.001;
    return spec.xNorm * width + Math.sin(timeSec * 0.9 + spec.phaseRad) * spec.driftX;
  }, [width, reducedMotion]);

  const cy = useDerivedValue(() => {
    const timeSec = reducedMotion ? 0 : clockMs.value * 0.001;
    const raw = (spec.yOffsetNorm - timeSec * spec.speedPerSec) % 1;
    const wrapped = raw < 0 ? raw + 1 : raw;
    return wrapped * height;
  }, [height, reducedMotion]);

  const opacity = useDerivedValue(() => {
    const timeSec = reducedMotion ? 0 : clockMs.value * 0.001;
    return 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(timeSec * 1.8 + spec.phaseRad));
  }, [reducedMotion]);

  return <Circle cx={cx} cy={cy} r={spec.radiusPx} color="#F6D395" opacity={opacity} />;
}

interface FallbackHipLayerProps {
  readonly hipImage: SkImage | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly clockMsShared: SharedValue<number>;
  readonly stateShared: SharedValue<StartScreenState>;
  readonly reducedMotion: boolean;
}

function FallbackHipLayer({
  hipImage,
  x,
  y,
  width,
  height,
  viewportWidth,
  viewportHeight,
  clockMsShared,
  stateShared,
  reducedMotion,
}: FallbackHipLayerProps) {
  const fallbackOpacity = useDerivedValue(() => {
    const frame = computeStartScreenVisualFrame(
      stateShared.value,
      clockMsShared.value,
      reducedMotion,
    );
    return Math.min(1, 0.25 + frame.ambientLight * 0.9);
  }, [reducedMotion]);

  return (
    <Group>
      <Fill color={START_SCREEN_BG_HEX} />
      {hipImage ? (
        <SkiaImage
          fit="contain"
          height={height}
          image={hipImage}
          opacity={fallbackOpacity}
          width={width}
          x={x}
          y={y}
        />
      ) : null}
      <Fill>
        <RadialGradient
          c={vec(viewportWidth * 0.5, viewportHeight * 0.5)}
          colors={["rgba(7,3,5,0.08)", "rgba(7,3,5,0.88)", "rgba(7,3,5,1)"]}
          r={Math.max(1, Math.min(viewportWidth, viewportHeight) * 0.62)}
        />
      </Fill>
    </Group>
  );
}

export function StartScreenOverlay({
  homeRevealShared,
  homeScaleShared,
  onComplete,
}: StartScreenOverlayProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const hipImage = useImage(START_SCREEN_HIP_ASSET);
  const hipRuntimeEffect = useMemo(() => getHipRuntimeEffect(), []);

  const imageRect = useMemo(() => computeHipImageRect(width, height), [width, height]);
  const clockMsShared = useSharedValue(0);
  const imageReadyAtMsShared = useSharedValue(-1);
  const stateShared = useSharedValue<StartScreenState>(createInitialStartScreenState(0));
  const overlayOpacityShared = useSharedValue(1);
  const zoomScaleShared = useSharedValue(1);
  const promptOpacityShared = useSharedValue(0.8);
  const hasCompletedRef = useRef(false);
  const cancelHapticRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!hipImage) return;
    scheduleOnUI(() => {
      if (imageReadyAtMsShared.value < 0) {
        imageReadyAtMsShared.value = clockMsShared.value;
      }
    });
  }, [clockMsShared, hipImage, imageReadyAtMsShared]);

  useEffect(() => {
    return () => {
      cancelHapticRef.current?.();
      cancelHapticRef.current = null;
    };
  }, []);

  const notifyComplete = useCallback(() => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;
    onComplete();
  }, [onComplete]);

  const triggerHaptic = useCallback((kind: "tease" | "trigger_hip") => {
    if (kind === "tease") {
      playStartScreenTeaseHaptic();
      return;
    }
    cancelHapticRef.current?.();
    cancelHapticRef.current = playStartScreenHipJiggleHaptic();
  }, []);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      const rawDelta = frameInfo.timeSincePreviousFrame ?? 16.67;
      const clampedDelta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta));
      const nowMs = clockMsShared.value + clampedDelta;
      clockMsShared.value = nowMs;

      const nextState = advanceStartScreenState(stateShared.value, nowMs, reducedMotion);
      if (nextState.phase !== stateShared.value.phase) {
        stateShared.value = nextState;
        if (nextState.phase === "completed") {
          homeRevealShared.value = 1;
          homeScaleShared.value = 1;
          overlayOpacityShared.value = 0;
          scheduleOnRN(notifyComplete);
          return;
        }
      }

      const frame = computeStartScreenVisualFrame(nextState, nowMs, reducedMotion);
      overlayOpacityShared.value = frame.overlayOpacity;
      zoomScaleShared.value = frame.zoomScale;
      promptOpacityShared.value = frame.promptOpacity;
      homeRevealShared.value = frame.homeRevealProgress;
      homeScaleShared.value = frame.homeScale;
    },
    [
      clockMsShared,
      homeRevealShared,
      homeScaleShared,
      notifyComplete,
      overlayOpacityShared,
      promptOpacityShared,
      reducedMotion,
      stateShared,
      zoomScaleShared,
    ],
  );

  useFrameCallback(handleFrame);

  const shaderUniforms = useDerivedValue(() => {
    const nowMs = clockMsShared.value;
    const state = stateShared.value;
    const frame = computeStartScreenVisualFrame(state, nowMs, reducedMotion);
    const readyAtMs = imageReadyAtMsShared.value;
    let entryFade = 0;
    if (readyAtMs >= 0) {
      if (reducedMotion) {
        entryFade = 1;
      } else {
        const rawEntry = Math.min(1, Math.max(0, (nowMs - readyAtMs) / 380));
        entryFade = 1 - (1 - rawEntry) ** 3;
      }
    }
    return {
      resolution: [width, height],
      imageRect: [imageRect.x, imageRect.y, imageRect.width, imageRect.height],
      tapNorm: [state.tapPoint.x, state.tapPoint.y],
      spotCenterNorm: [frame.spotCenterX, frame.spotCenterY],
      spotRadiusNorm: frame.spotRadiusNorm,
      timeSec: reducedMotion ? 0 : nowMs * 0.001,
      ambientLight: frame.ambientLight,
      crimsonFlash: frame.crimsonFlash,
      teaseBoost: frame.teaseBoost,
      jiggleAmp: frame.jiggleAmp,
      jiggleElapsedSec: frame.jiggleElapsedSec,
      hipScale: frame.hipScale,
      hipTiltRad: frame.hipTiltRad,
      rippleProgress: frame.rippleProgress,
      rippleOpacity: frame.rippleOpacity,
      entryFade,
    };
  }, [width, height, imageRect, reducedMotion]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacityShared.value,
    transform: [{ scale: zoomScaleShared.value }],
  }));

  const promptAnimatedStyle = useAnimatedStyle(() => ({
    opacity: promptOpacityShared.value,
  }));

  const triggerDirectEntry = useCallback(() => {
    scheduleOnUI(() => {
      const result = triggerHipEntry(stateShared.value, clockMsShared.value, reducedMotion);
      if (result.action === "none") return;
      stateShared.value = result.state;
      scheduleOnRN(triggerHaptic, result.action);
    });
  }, [clockMsShared, reducedMotion, stateShared, triggerHaptic]);

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      if (!hipImage) {
        triggerDirectEntry();
        return;
      }
      const { locationX, locationY } = event.nativeEvent;
      scheduleOnUI(() => {
        const nowMs = clockMsShared.value;
        const result = handleStartScreenTap(
          stateShared.value,
          locationX,
          locationY,
          imageRect,
          nowMs,
          reducedMotion,
        );
        if (result.action === "none") return;
        stateShared.value = result.state;
        scheduleOnRN(triggerHaptic, result.action);
      });
    },
    [
      clockMsShared,
      hipImage,
      imageRect,
      reducedMotion,
      stateShared,
      triggerDirectEntry,
      triggerHaptic,
    ],
  );

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName !== "activate") return;
      triggerDirectEntry();
    },
    [triggerDirectEntry],
  );

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, overlayAnimatedStyle]}>
      <Pressable
        accessibilityActions={[{ name: "activate", label: "サロンへ入る" }]}
        accessibilityHint="ヒップをタップしてサロンへ入ります"
        accessibilityLabel="Pinzoro Lab スタート画面"
        accessibilityRole="button"
        onAccessibilityAction={handleAccessibilityAction}
        onPressIn={handlePressIn}
        style={styles.pressable}
      >
        <Canvas style={styles.canvas}>
          {hipImage && hipRuntimeEffect ? (
            <Fill>
              <Shader source={hipRuntimeEffect} uniforms={shaderUniforms}>
                <ImageShader
                  fit="fill"
                  height={imageRect.height}
                  image={hipImage}
                  tx="decal"
                  ty="decal"
                  width={imageRect.width}
                  x={imageRect.x}
                  y={imageRect.y}
                />
              </Shader>
            </Fill>
          ) : (
            <FallbackHipLayer
              clockMsShared={clockMsShared}
              height={imageRect.height}
              hipImage={hipImage}
              reducedMotion={reducedMotion}
              stateShared={stateShared}
              viewportHeight={height}
              viewportWidth={width}
              width={imageRect.width}
              x={imageRect.x}
              y={imageRect.y}
            />
          )}
          <Group>
            {START_DUST_PARTICLES.map((spec) => (
              <FloatingDustParticle
                clockMs={clockMsShared}
                height={height}
                key={`dust-${spec.xNorm}-${spec.yOffsetNorm}`}
                reducedMotion={reducedMotion}
                spec={spec}
                width={width}
              />
            ))}
          </Group>
        </Canvas>
      </Pressable>

      <View pointerEvents="none" style={[styles.topBrand, { top: Math.max(insets.top + 18, 48) }]}>
        <Text style={styles.eyebrow}>PRIVATE SALON</Text>
      </View>

      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.bottomPrompt,
          { bottom: Math.max(insets.bottom + 28, 42) },
          promptAnimatedStyle,
        ]}
      >
        <Pressable
          accessibilityLabel="サロンへ入る"
          accessibilityRole="button"
          hitSlop={12}
          onPress={triggerDirectEntry}
          style={styles.promptPill}
        >
          <View style={styles.promptDot} />
          <Text style={styles.promptText}>ENTER THE SALON</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: START_SCREEN_BG_HEX,
    zIndex: 100,
  },
  pressable: {
    flex: 1,
  },
  canvas: {
    flex: 1,
  },
  topBrand: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  eyebrow: {
    color: "rgba(246, 211, 149, 0.52)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 4,
  },
  bottomPrompt: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  promptPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: "rgba(7, 3, 5, 0.55)",
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.26)",
  },
  promptDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#F6D395",
  },
  promptText: {
    color: "rgba(255, 230, 174, 0.88)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2.2,
  },
});
