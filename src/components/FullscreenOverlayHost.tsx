import { usePathname } from "expo-router";
import {
  createContext,
  Fragment,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  type FullscreenOverlayEntry,
  removeFullscreenOverlayEntry,
  resolveVisibleFullscreenOverlayEntries,
  upsertFullscreenOverlayEntry,
} from "@/components/fullscreenOverlayState";

interface FullscreenOverlayPortalContextValue {
  readonly mount: (id: string, node: ReactNode, scope: string | null) => void;
  readonly unmount: (id: string) => void;
}

const FullscreenOverlayPortalContext = createContext<FullscreenOverlayPortalContextValue | null>(
  null,
);

interface FullscreenOverlayHostProps {
  readonly children: ReactNode;
}

export function FullscreenOverlayHost({ children }: FullscreenOverlayHostProps) {
  const activeRoute = usePathname();
  const [entries, setEntries] = useState<readonly FullscreenOverlayEntry<ReactNode>[]>([]);

  const mount = useCallback((id: string, node: ReactNode, scope: string | null) => {
    setEntries((prev) => upsertFullscreenOverlayEntry(prev, id, node, scope));
  }, []);

  const unmount = useCallback((id: string) => {
    setEntries((prev) => removeFullscreenOverlayEntry(prev, id));
  }, []);

  const contextValue = useMemo<FullscreenOverlayPortalContextValue>(
    () => ({ mount, unmount }),
    [mount, unmount],
  );

  const visibleEntries = useMemo(
    () => resolveVisibleFullscreenOverlayEntries(entries, activeRoute),
    [activeRoute, entries],
  );
  const hasOverlay = visibleEntries.length > 0;

  return (
    <FullscreenOverlayPortalContext.Provider value={contextValue}>
      <View collapsable={false} style={styles.container}>
        <View
          accessibilityElementsHidden={hasOverlay}
          collapsable={false}
          importantForAccessibility={hasOverlay ? "no-hide-descendants" : "auto"}
          pointerEvents={hasOverlay ? "none" : "auto"}
          style={styles.appLayer}
        >
          {children}
        </View>
        {hasOverlay ? (
          <View
            accessibilityViewIsModal
            collapsable={false}
            pointerEvents="box-none"
            style={[StyleSheet.absoluteFill, styles.overlayLayer]}
          >
            {visibleEntries.map((entry) => (
              <Fragment key={entry.id}>{entry.node}</Fragment>
            ))}
          </View>
        ) : null}
      </View>
    </FullscreenOverlayPortalContext.Provider>
  );
}

export function useFullscreenOverlayPortal(): FullscreenOverlayPortalContextValue | null {
  return useContext(FullscreenOverlayPortalContext);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  appLayer: {
    flex: 1,
  },
  overlayLayer: {
    zIndex: 9999,
    elevation: 9999,
  },
});
