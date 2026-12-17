import { Component, type ErrorInfo, type ReactNode } from "react";
import { formatRuntimeErrorSummary } from "@/components/errorBoundaryModel";
import { appLogger } from "@/infrastructure/logger/appLogger";

interface PresentationErrorBoundaryProps {
  readonly presentationType: "cutin" | "freeze";
  readonly presentationKind: string;
  readonly presentationId: number;
  readonly onRecover: () => void;
  readonly children: ReactNode;
}

interface PresentationErrorBoundaryState {
  readonly hasError: boolean;
  readonly trackedPresentationId: number;
}

export class PresentationErrorBoundary extends Component<
  PresentationErrorBoundaryProps,
  PresentationErrorBoundaryState
> {
  override state: PresentationErrorBoundaryState = {
    hasError: false,
    trackedPresentationId: this.props.presentationId,
  };

  private recoveredPresentationId: number | null = null;

  static getDerivedStateFromProps(
    props: PresentationErrorBoundaryProps,
    state: PresentationErrorBoundaryState,
  ): PresentationErrorBoundaryState | null {
    if (props.presentationId !== state.trackedPresentationId) {
      return {
        hasError: false,
        trackedPresentationId: props.presentationId,
      };
    }
    return null;
  }

  static getDerivedStateFromError(): Partial<PresentationErrorBoundaryState> {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    const { presentationType, presentationKind, presentationId, onRecover } = this.props;
    try {
      appLogger.error("スロット演出の描画エラーを検出したため安全にスキップしました", error, {
        presentationType,
        presentationKind,
        presentationId,
        summary: formatRuntimeErrorSummary(error),
        componentStack: info.componentStack ?? undefined,
      });
    } catch {
      void 0;
    }
    if (this.recoveredPresentationId === presentationId) {
      return;
    }
    this.recoveredPresentationId = presentationId;
    try {
      onRecover();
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
