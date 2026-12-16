import { Canvas, createPicture, Picture, type SkImage } from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo } from "react";
import { StyleSheet } from "react-native";
import {
  type FrameInfo,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import type { FreezePattern } from "@/domain/games/chinchiro/freeze.data";
import {
  drawHipSignatureFrame,
  drawSignatureKissFrame,
} from "@/features/games/chinchiro/renderers/slot/drawFreezePatternsSkia";
import { drawShatterFrame } from "@/features/games/chinchiro/renderers/slot/drawFreezeShatterSkia";
import {
  type FreezeDrawRect,
  getSharedFreezeSkiaResources,
  getSharedHipFreezeRuntimeEffect,
} from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";

interface FreezeSkiaCanvasProps {
  readonly pattern: FreezePattern;
  readonly durationMs: number;
  readonly startedAtMs: number;
  readonly presentationKey: number;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
  readonly snapshotImage: SkImage | null;
  readonly stageBounds: FreezeDrawRect | null;
  readonly hipImage: SkImage | null;
}

export function FreezeSkiaCanvas({
  pattern,
  durationMs,
  startedAtMs,
  presentationKey,
  width,
  height,
  reducedMotion,
  snapshotImage,
  stageBounds,
  hipImage,
}: FreezeSkiaCanvasProps) {
  const resources = useMemo(() => getSharedFreezeSkiaResources(), []);
  const hipRuntimeEffect = useMemo(() => getSharedHipFreezeRuntimeEffect(), []);
  const elapsedMsShared = useSharedValue(0);
  const anchorKeyShared = useSharedValue(-1);
  const anchorStartedAtShared = useSharedValue(-1);
  const anchorTimestampShared = useSharedValue(0);
  const anchorElapsedShared = useSharedValue(0);

  useEffect(() => {
    scheduleOnUI(() => {
      if (
        anchorKeyShared.value !== presentationKey ||
        anchorStartedAtShared.value !== startedAtMs
      ) {
        anchorKeyShared.value = -1;
        anchorStartedAtShared.value = -1;
        elapsedMsShared.value = Math.min(durationMs, Math.max(0, Date.now() - startedAtMs));
      }
    });
  }, [
    anchorKeyShared,
    anchorStartedAtShared,
    durationMs,
    elapsedMsShared,
    presentationKey,
    startedAtMs,
  ]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (!Number.isFinite(frameInfo.timestamp)) {
        return;
      }
      if (
        anchorKeyShared.value !== presentationKey ||
        anchorStartedAtShared.value !== startedAtMs
      ) {
        anchorKeyShared.value = presentationKey;
        anchorStartedAtShared.value = startedAtMs;
        anchorTimestampShared.value = frameInfo.timestamp;
        const initial = Date.now() - startedAtMs;
        anchorElapsedShared.value = Number.isFinite(initial) ? Math.max(0, initial) : 0;
      }
      const elapsed =
        anchorElapsedShared.value + Math.max(0, frameInfo.timestamp - anchorTimestampShared.value);
      const clamped = Math.min(durationMs, Number.isFinite(elapsed) ? elapsed : durationMs);
      if (elapsedMsShared.value !== clamped) {
        elapsedMsShared.value = clamped;
      }
    },
    [
      anchorElapsedShared,
      anchorKeyShared,
      anchorStartedAtShared,
      anchorTimestampShared,
      durationMs,
      elapsedMsShared,
      presentationKey,
      startedAtMs,
    ],
  );

  const frameCallback = useFrameCallback(handleFrame, false);
  useEffect(() => {
    frameCallback.setActive(true);
    return () => {
      frameCallback.setActive(false);
    };
  }, [frameCallback]);

  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);

  const picture = useDerivedValue(() => {
    const elapsedMs = elapsedMsShared.value;
    return createPicture(
      (canvas) => {
        if (pattern === "signature_kiss") {
          drawSignatureKissFrame(
            canvas,
            safeW,
            safeH,
            elapsedMs,
            durationMs,
            reducedMotion,
            resources,
          );
          return;
        }
        if (pattern === "shatter") {
          drawShatterFrame(
            canvas,
            safeW,
            safeH,
            elapsedMs,
            durationMs,
            reducedMotion,
            snapshotImage,
            stageBounds,
          );
          return;
        }
        drawHipSignatureFrame(
          canvas,
          safeW,
          safeH,
          elapsedMs,
          durationMs,
          reducedMotion,
          hipImage,
          hipRuntimeEffect,
          resources,
        );
      },
      { width: safeW, height: safeH },
    );
  }, [
    durationMs,
    hipImage,
    hipRuntimeEffect,
    pattern,
    reducedMotion,
    resources,
    safeH,
    safeW,
    snapshotImage,
    stageBounds,
  ]);

  if (width <= 0 || height <= 0) return null;

  return (
    <Canvas pointerEvents="none" style={styles.canvas}>
      <Picture picture={picture} />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
  },
});
