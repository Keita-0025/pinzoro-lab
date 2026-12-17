import { useIsFocused, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useFullscreenOverlayPortal } from "@/components/FullscreenOverlayHost";
import { resolveSafeOverlayAutoDismissMs } from "@/components/fullscreenOverlayState";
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

interface OverlayAnimatedSurfaceProps {
  readonly presentationKey: number;
  readonly fadeInMs: number;
  readonly skipFadeIn: boolean;
  readonly effectiveAllowSkip: boolean;
  readonly accessibilityLabel: string;
  readonly hasOnAdvance: boolean;
  readonly onSkipRequest: () => void;
  readonly children: ReactNode;
}

function OverlayAnimatedSurface({
  presentationKey,
  fadeInMs,
  skipFadeIn,
  effectiveAllowSkip,
  accessibilityLabel,
  hasOnAdvance,
  onSkipRequest,
  children,
}: OverlayAnimatedSurfaceProps) {
  const opacityShared = useSharedValue(skipFadeIn ? 1 : 0);

  useLayoutEffect(() => {
    void presentationKey;
    cancelAnimation(opacityShared);
    opacityShared.value = skipFadeIn ? 1 : 0;
    if (!skipFadeIn) {
      opacityShared.value = withTiming(1, { duration: fadeInMs });
    }

    return () => {
      cancelAnimation(opacityShared);
    };
  }, [fadeInMs, opacityShared, presentationKey, skipFadeIn]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacityShared.value,
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, containerStyle]}>
      {effectiveAllowSkip ? (
        <Pressable
          accessibilityHint={hasOnAdvance ? undefined : "タップすると演出をスキップします"}
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          onPress={onSkipRequest}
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
  );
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
  const isScreenFocused = useIsFocused();
  const pathname = usePathname();
  const portal = useFullscreenOverlayPortal();
  const portalId = useId();
  const reducedMotion = useReducedMotion();
  const isActive = visible && isScreenFocused;
  const effectiveAllowSkip = allowSkip ?? mode === "cutin";
  const skipFadeIn = reducedMotion || fadeInMs <= 0;
  const guardElapsedRef = useRef(visible && inputGuardMs <= 0);
  const dismissedRef = useRef(false);
  const ownerScopeRef = useRef<string | null>(null);
  const onDismissRef = useRef(onDismiss);
  const onAdvanceRef = useRef(onAdvance);

  useLayoutEffect(() => {
    onDismissRef.current = onDismiss;
    onAdvanceRef.current = onAdvance;
  }, [onAdvance, onDismiss]);

  const finishOnce = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    onDismissRef.current();
  }, []);

  useLayoutEffect(() => {
    void presentationKey;
    dismissedRef.current = false;
    guardElapsedRef.current = visible && inputGuardMs <= 0;
  }, [inputGuardMs, presentationKey, visible]);

  useEffect(() => {
    void presentationKey;
    if (!visible) return;

    const guardTimer =
      inputGuardMs > 0
        ? setTimeout(() => {
            guardElapsedRef.current = true;
          }, inputGuardMs)
        : null;

    const safeAutoDismissMs = resolveSafeOverlayAutoDismissMs(durationMs);
    const effectiveAutoDismissMs =
      safeAutoDismissMs === null && !effectiveAllowSkip && durationMs !== null
        ? 3000
        : safeAutoDismissMs;
    const autoDismissTimer =
      effectiveAutoDismissMs === null
        ? null
        : setTimeout(() => {
            finishOnce();
          }, effectiveAutoDismissMs);

    return () => {
      if (guardTimer !== null) {
        clearTimeout(guardTimer);
      }
      if (autoDismissTimer !== null) {
        clearTimeout(autoDismissTimer);
      }
    };
  }, [durationMs, effectiveAllowSkip, finishOnce, inputGuardMs, presentationKey, visible]);

  const handleSkipRequest = useCallback(() => {
    if (!effectiveAllowSkip || !guardElapsedRef.current) return;
    if (onAdvanceRef.current) onAdvanceRef.current();
    else finishOnce();
  }, [effectiveAllowSkip, finishOnce]);

  useEffect(() => {
    if (!isActive) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (effectiveAllowSkip) {
        handleSkipRequest();
      }
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [effectiveAllowSkip, handleSkipRequest, isActive]);

  const handlePortalError = useCallback(
    (_error: Error) => {
      finishOnce();
    },
    [finishOnce],
  );

  // iOS Fabric でネイティブ Modal を連続開閉すると UIViewController 競合で画面が黒く固着するためルートポータルで描画する
  const overlayNode = useMemo(() => {
    if (!isActive) return null;
    return (
      <OverlayAnimatedSurface
        accessibilityLabel={accessibilityLabel}
        effectiveAllowSkip={effectiveAllowSkip}
        fadeInMs={fadeInMs}
        hasOnAdvance={onAdvance !== undefined}
        onSkipRequest={handleSkipRequest}
        presentationKey={presentationKey}
        skipFadeIn={skipFadeIn}
      >
        {children}
      </OverlayAnimatedSurface>
    );
  }, [
    accessibilityLabel,
    children,
    effectiveAllowSkip,
    fadeInMs,
    handleSkipRequest,
    isActive,
    onAdvance,
    presentationKey,
    skipFadeIn,
  ]);

  useLayoutEffect(() => {
    if (!visible) {
      ownerScopeRef.current = null;
    } else if (isScreenFocused && ownerScopeRef.current === null) {
      ownerScopeRef.current = pathname;
    }
    if (!portal) return;
    if (!isActive || overlayNode === null || dismissedRef.current) {
      portal.unmount(portalId);
      return;
    }
    portal.mount(portalId, overlayNode, ownerScopeRef.current ?? pathname, {
      label: accessibilityLabel,
      onError: handlePortalError,
    });
  }, [
    accessibilityLabel,
    handlePortalError,
    isActive,
    isScreenFocused,
    overlayNode,
    pathname,
    portal,
    portalId,
    visible,
  ]);

  useLayoutEffect(() => {
    if (!portal) return;
    return () => {
      portal.unmount(portalId);
    };
  }, [portal, portalId]);

  if (!isActive || overlayNode === null) return null;
  if (portal) return null;

  return <View style={[StyleSheet.absoluteFill, styles.fallbackLayer]}>{overlayNode}</View>;
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
  fallbackLayer: {
    zIndex: 9999,
    elevation: 9999,
  },
});
