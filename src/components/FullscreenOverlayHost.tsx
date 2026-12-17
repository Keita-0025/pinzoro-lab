import { usePathname } from "expo-router";
import {
  Component,
  createContext,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { formatRuntimeErrorSummary } from "@/components/errorBoundaryModel";
import {
  type FullscreenOverlayEntry,
  type FullscreenOverlayEntryOptions,
  removeFullscreenOverlayEntry,
  resolveVisibleFullscreenOverlayEntries,
  upsertFullscreenOverlayEntry,
} from "@/components/fullscreenOverlayState";
import { appLogger } from "@/infrastructure/logger/appLogger";

interface FullscreenOverlayPortalContextValue {
  readonly mount: (
    id: string,
    node: ReactNode,
    scope: string | null,
    options?: FullscreenOverlayEntryOptions,
  ) => void;
  readonly unmount: (id: string) => void;
}

const FullscreenOverlayPortalContext = createContext<FullscreenOverlayPortalContextValue | null>(
  null,
);

interface OverlayEntryErrorBoundaryProps {
  readonly entryId: string;
  readonly label?: string;
  readonly onError?: (error: Error) => void;
  readonly onUnmount: (id: string) => void;
  readonly children: ReactNode;
}

interface OverlayEntryErrorBoundaryState {
  readonly hasError: boolean;
}

class OverlayEntryErrorBoundary extends Component<
  OverlayEntryErrorBoundaryProps,
  OverlayEntryErrorBoundaryState
> {
  override state: OverlayEntryErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): OverlayEntryErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      appLogger.error("全画面演出オーバーレイの描画でエラーが発生しました", error, {
        overlayId: this.props.entryId,
        label: this.props.label,
        summary: formatRuntimeErrorSummary(error),
        componentStack: info.componentStack ?? undefined,
      });
    } catch {
      void 0;
    }
    this.props.onUnmount(this.props.entryId);
    try {
      this.props.onError?.(error);
    } catch {
      return;
    }
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

interface FullscreenOverlayHostProps {
  readonly children: ReactNode;
}

export function FullscreenOverlayHost({ children }: FullscreenOverlayHostProps) {
  const activeRoute = usePathname();
  const [entries, setEntries] = useState<readonly FullscreenOverlayEntry<ReactNode>[]>([]);

  const mount = useCallback(
    (
      id: string,
      node: ReactNode,
      scope: string | null,
      options?: FullscreenOverlayEntryOptions,
    ) => {
      setEntries((prev) => upsertFullscreenOverlayEntry(prev, id, node, scope, options));
    },
    [],
  );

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
              <OverlayEntryErrorBoundary
                entryId={entry.id}
                key={entry.id}
                label={entry.label}
                onError={entry.onError}
                onUnmount={unmount}
              >
                {entry.node}
              </OverlayEntryErrorBoundary>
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
