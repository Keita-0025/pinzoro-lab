import { Component, type ErrorInfo, Fragment, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { formatRuntimeErrorSummary } from "@/components/errorBoundaryModel";
import { appLogger } from "@/infrastructure/logger/appLogger";

interface RootErrorBoundaryProps {
  readonly children: ReactNode;
}

interface RootErrorBoundaryState {
  readonly errorSummary: string | null;
  readonly resetCount: number;
}

export class RootErrorBoundary extends Component<RootErrorBoundaryProps, RootErrorBoundaryState> {
  override state: RootErrorBoundaryState = {
    errorSummary: null,
    resetCount: 0,
  };

  static getDerivedStateFromError(error: unknown): Partial<RootErrorBoundaryState> {
    return {
      errorSummary: formatRuntimeErrorSummary(error),
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      appLogger.error("ルート画面で未捕捉の描画エラーが発生しました", error, {
        componentStack: info.componentStack ?? undefined,
        resetCount: this.state.resetCount,
      });
    } catch {
      return;
    }
  }

  private readonly handleRetry = (): void => {
    this.setState((prev) => ({
      errorSummary: null,
      resetCount: prev.resetCount + 1,
    }));
  };

  override render(): ReactNode {
    const { errorSummary, resetCount } = this.state;
    if (errorSummary === null) {
      return <Fragment key={resetCount}>{this.props.children}</Fragment>;
    }

    return (
      <View style={styles.safeArea}>
        <View style={styles.container}>
          <View accessibilityRole="alert" style={styles.card}>
            <Text style={styles.badge}>RECOVERY</Text>
            <Text style={styles.title}>表示エラーが発生しました</Text>
            <Text style={styles.description}>
              画面の描画中に問題が起きたため安全に中断しました。やり直すと復帰できます。
            </Text>
            <View style={styles.summaryBox}>
              <Text numberOfLines={4} style={styles.summaryText}>
                {errorSummary}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="画面をやり直す"
              accessibilityRole="button"
              onPress={this.handleRetry}
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>画面をやり直す</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: CASINO_THEME.lacquerBg,
  },
  container: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  card: {
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    padding: 20,
    gap: 12,
  },
  badge: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    color: CASINO_THEME.ivoryText,
    fontSize: 20,
    fontWeight: "900",
  },
  description: {
    color: CASINO_THEME.mutedText,
    fontSize: 14,
    lineHeight: 20,
  },
  summaryBox: {
    backgroundColor: CASINO_THEME.cardDeepBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    padding: 12,
  },
  summaryText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    marginTop: 4,
    backgroundColor: CASINO_THEME.goldPrimary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  retryButtonText: {
    color: CASINO_THEME.inkOnGold,
    fontSize: 15,
    fontWeight: "900",
  },
});
