import { type SkImage, useImage } from "@shopify/react-native-skia";
import { useCallback, useEffect, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import type { FreezePattern } from "@/domain/games/chinchiro/freeze.data";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import type { FreezeDrawRect } from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";
import { FreezeSkiaCanvas } from "@/features/games/chinchiro/renderers/slot/FreezeSkiaCanvas";
import { FullscreenPresentationOverlay } from "@/features/games/chinchiro/renderers/slot/FullscreenPresentationOverlay";
import { PresentationErrorBoundary } from "@/features/games/chinchiro/renderers/slot/PresentationErrorBoundary";
import { playFreezeHaptic } from "@/infrastructure/device/haptics";

const FREEZE_HIP_ASSET = require("../../../../../../assets/start-screen-hip.png");

export interface ActiveFreezePresentation {
  readonly id: number;
  readonly pattern: FreezePattern;
  readonly durationMs: number;
  readonly startedAtMs: number;
  readonly targetDice: DiceRoll;
}

interface FreezePresentationLayerProps {
  readonly freeze: ActiveFreezePresentation | null;
  readonly snapshotImage: SkImage | null;
  readonly stageBounds: FreezeDrawRect | null;
  readonly onDismiss: (freezeId: number) => void;
}

function handleFreezeImageError(_error: Error): void {
  return;
}

export function FreezePresentationLayer({
  freeze,
  snapshotImage,
  stageBounds,
  onDismiss,
}: FreezePresentationLayerProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const hipImage = useImage(FREEZE_HIP_ASSET, handleFreezeImageError);
  const [stageSize, setStageSize] = useState<{ readonly w: number; readonly h: number } | null>(
    null,
  );

  useEffect(() => {
    if (!freeze) return;
    return playFreezeHaptic(freeze.pattern, reducedMotion);
  }, [freeze, reducedMotion]);

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: measuredW, height: measuredH } = event.nativeEvent.layout;
    if (measuredW <= 0 || measuredH <= 0) return;
    setStageSize((prev) =>
      prev && prev.w === measuredW && prev.h === measuredH ? prev : { w: measuredW, h: measuredH },
    );
  }, []);

  const handleDismiss = useCallback(() => {
    if (!freeze) return;
    onDismiss(freeze.id);
  }, [freeze, onDismiss]);

  if (!freeze) return null;

  const width = stageSize?.w ?? windowWidth;
  const height = stageSize?.h ?? windowHeight;

  return (
    <PresentationErrorBoundary
      onRecover={handleDismiss}
      presentationId={freeze.id}
      presentationKind={freeze.pattern}
      presentationType="freeze"
    >
      <FullscreenPresentationOverlay
        accessibilityLabel="プレミアムフリーズ演出"
        allowSkip={false}
        durationMs={freeze.durationMs}
        fadeInMs={0}
        inputGuardMs={0}
        mode="freeze"
        onDismiss={handleDismiss}
        presentationKey={freeze.id}
        visible
      >
        <View onLayout={handleStageLayout} style={styles.stage}>
          <FreezeSkiaCanvas
            durationMs={freeze.durationMs}
            height={height}
            hipImage={hipImage}
            pattern={freeze.pattern}
            presentationKey={freeze.id}
            reducedMotion={reducedMotion}
            snapshotImage={snapshotImage}
            stageBounds={stageBounds}
            startedAtMs={freeze.startedAtMs}
            width={width}
          />
        </View>
      </FullscreenPresentationOverlay>
    </PresentationErrorBoundary>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
  },
});
