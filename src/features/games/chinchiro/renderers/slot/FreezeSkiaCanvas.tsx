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

const MAX_FRAME_DELTA_MS = 50;

interface FreezeSkiaCanvasProps {
  readonly pattern: FreezePattern;
  readonly durationMs: number;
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

  useEffect(() => {
    void presentationKey;
    scheduleOnUI(() => {
      elapsedMsShared.value = 0;
    });
  }, [elapsedMsShared, presentationKey]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      const rawDelta = frameInfo.timeSincePreviousFrame ?? 16.67;
      const clampedDelta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta));
      elapsedMsShared.value = Math.min(durationMs, elapsedMsShared.value + clampedDelta);
    },
    [durationMs, elapsedMsShared],
  );

  useFrameCallback(handleFrame);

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
