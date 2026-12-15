import type { ReactNode } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { CUTIN_INPUT_GUARD_MS } from "@/domain/games/chinchiro/cutin.data";

type FullscreenPresentationMode = "cutin" | "freeze";

interface FullscreenPresentationOverlayProps {
  readonly visible: boolean;
  readonly mode: FullscreenPresentationMode;
  readonly durationMs: number | null;
  readonly onAdvance?: () => void;
  readonly presentationKey: number;
  readonly inputGuardMs?: number;
  readonly allowSkip?: boolean;
  readonly fadeInMs?: number;
  readonly onDismiss: () => void;
  readonly accessibilityLabel: string;
  readonly children: ReactNode;
}

export function FullscreenPresentationOverlay({
  visible,
  mode,
  durationMs,
  onAdvance,
  presentationKey,
  inputGuardMs = CUTIN_INPUT_GUARD_MS,
  allowSkip,
  fadeInMs = 110,
  onDismiss,
  accessibilityLabel,
  children,
}: FullscreenPresentationOverlayProps) {
  const reducedMotion = useReducedMotion();
  const effectiveAllowSkip = allowSkip ?? mode === "cutin";
  const guardElapsedRef = useRef(false);
  const dismissedRef = useRef(false);
  const onDismissRef = useRef(onDismiss);
  const opacityShared = useSharedValue(0);

  useLayoutEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const finishOnce = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    onDismissRef.current();
  }, []);

  useEffect(() => {
    void presentationKey;
    if (!visible) {
      guardElapsedRef.current = false;
      dismissedRef.current = false;
      opacityShared.value = 0;
      return;
    }

    guardElapsedRef.current = inputGuardMs <= 0;
    dismissedRef.current = false;
    const skipFadeIn = reducedMotion || fadeInMs <= 0;
    opacityShared.value = skipFadeIn ? 1 : 0;
    if (!skipFadeIn) {
      opacityShared.value = withTiming(1, { duration: fadeInMs });
    }

    const guardTimer =
      inputGuardMs > 0
        ? setTimeout(() => {
            guardElapsedRef.current = true;
          }, inputGuardMs)
        : null;

    const autoDismissTimer =
      durationMs === null
        ? null
        : setTimeout(
            () => {
              finishOnce();
            },
            Math.max(100, durationMs),
          );

    return () => {
      if (guardTimer !== null) {
        clearTimeout(guardTimer);
      }
      if (autoDismissTimer !== null) clearTimeout(autoDismissTimer);
    };
  }, [
    durationMs,
    fadeInMs,
    finishOnce,
    inputGuardMs,
    opacityShared,
    presentationKey,
    reducedMotion,
    visible,
  ]);

  const handleSkipRequest = useCallback(() => {
    if (!effectiveAllowSkip || !guardElapsedRef.current) return;
    if (onAdvance) onAdvance();
    else finishOnce();
  }, [effectiveAllowSkip, finishOnce, onAdvance]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacityShared.value,
  }));

  if (!visible) return null;

  return (
    <Modal
      animationType="none"
      onRequestClose={handleSkipRequest}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <Animated.View style={[styles.root, containerStyle]}>
        {effectiveAllowSkip ? (
          <Pressable
            accessibilityHint={onAdvance ? undefined : "タップすると演出をスキップします"}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="button"
            onPress={handleSkipRequest}
            style={styles.content}
          >
            {children}
          </Pressable>
        ) : (
          <View
            accessibilityLabel={accessibilityLabel}
            accessibilityLiveRegion="polite"
            accessible
            style={styles.content}
          >
            {children}
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
