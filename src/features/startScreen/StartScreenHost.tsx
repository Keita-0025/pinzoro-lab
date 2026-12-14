import { type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import {
  HIP_SHADER_TUNING,
  START_SCREEN_BG_HEX,
} from "@/domain/startScreen/startScreenMotion.data";
import { StartScreenOverlay } from "./StartScreenOverlay";

interface StartScreenHostProps {
  readonly children: ReactNode;
}

export function StartScreenHost({ children }: StartScreenHostProps) {
  const [isDismissed, setIsDismissed] = useState(false);
  const homeRevealShared = useSharedValue(0);
  const homeScaleShared = useSharedValue<number>(HIP_SHADER_TUNING.homeInitialScale);

  const handleComplete = useCallback(() => {
    setIsDismissed(true);
  }, []);

  const contentAnimatedStyle = useAnimatedStyle(() => {
    if (isDismissed) {
      return {
        opacity: 1,
        transform: [{ scale: 1 }],
      };
    }
    return {
      opacity: homeRevealShared.value,
      transform: [{ scale: homeScaleShared.value }],
    };
  }, [isDismissed]);

  return (
    <View style={styles.container}>
      <Animated.View
        accessibilityElementsHidden={!isDismissed}
        importantForAccessibility={isDismissed ? "auto" : "no-hide-descendants"}
        pointerEvents={isDismissed ? "auto" : "none"}
        style={[styles.appLayer, contentAnimatedStyle]}
      >
        {children}
      </Animated.View>
      {isDismissed ? null : (
        <StartScreenOverlay
          homeRevealShared={homeRevealShared}
          homeScaleShared={homeScaleShared}
          onComplete={handleComplete}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: START_SCREEN_BG_HEX,
  },
  appLayer: {
    flex: 1,
  },
});
