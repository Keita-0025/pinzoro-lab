import { Canvas, Group, Picture } from "@shopify/react-native-skia";
import { useCallback, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { STAGE_LOGICAL_WIDTH } from "@/domain/chips/betMotion.data";
import { createHeroBackdropPicture, createSignatureCrestPicture } from "./drawBackdropSkia";
import { CASINO_THEME } from "./theme.data";

const HERO_LOGICAL_HEIGHT = 410;
const CREST_LOGICAL_WIDTH = 360;
const CREST_LOGICAL_HEIGHT = 96;

export function CasinoHeroBanner() {
  const [width, setWidth] = useState(340);
  const picture = useMemo(() => createHeroBackdropPicture(HERO_LOGICAL_HEIGHT), []);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0) {
      setWidth(measured);
    }
  }, []);

  const height = Math.max(1, Math.round((width * HERO_LOGICAL_HEIGHT) / STAGE_LOGICAL_WIDTH));
  const scale = width / STAGE_LOGICAL_WIDTH;

  return (
    <View style={styles.heroFrame}>
      <View style={styles.innerCanvas} onLayout={handleLayout}>
        <Canvas style={{ width, height }}>
          <Group transform={[{ scale }]}>
            <Picture picture={picture} />
          </Group>
        </Canvas>
      </View>
    </View>
  );
}

export function PinzoroSignatureCrest() {
  const [width, setWidth] = useState(300);
  const picture = useMemo(
    () => createSignatureCrestPicture(CREST_LOGICAL_WIDTH, CREST_LOGICAL_HEIGHT),
    [],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0) {
      setWidth(measured);
    }
  }, []);

  const height = Math.max(1, Math.round((width * CREST_LOGICAL_HEIGHT) / CREST_LOGICAL_WIDTH));
  const scale = width / CREST_LOGICAL_WIDTH;

  return (
    <View style={styles.crestFrame}>
      <View style={styles.innerCanvas} onLayout={handleLayout}>
        <Canvas style={{ width, height }}>
          <Group transform={[{ scale }]}>
            <Picture picture={picture} />
          </Group>
        </Canvas>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroFrame: {
    width: "100%",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: CASINO_THEME.goldBorderStrong,
    backgroundColor: "#14090e",
  },
  crestFrame: {
    width: "100%",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    backgroundColor: "#2a0814",
  },
  innerCanvas: {
    width: "100%",
  },
});
