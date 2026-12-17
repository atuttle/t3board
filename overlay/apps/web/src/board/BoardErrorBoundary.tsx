import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Keeps a crash in a board piece from taking T3 down with it. The fallback is whatever stock T3
 * would show there, or a small "broken" note for a single column or panel.
 */
export class BoardErrorBoundary extends Component<
  {
    readonly name: string;
    readonly fallback: ReactNode;
    readonly children: ReactNode;
    /** A change retries the children, e.g. after navigating to another thread. */
    readonly resetKey?: string | undefined;
  },
  { readonly failed: boolean; readonly resetKey: string | undefined }
> {
  override state = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromProps(
    props: { readonly resetKey?: string | undefined },
    state: { readonly failed: boolean; readonly resetKey: string | undefined },
  ) {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(
      `[t3board] ${this.props.name} crashed; falling back.`,
      error,
      info.componentStack,
    );
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function BrokenPiece({ name }: { readonly name: string }) {
  return (
    <div className="m-2 rounded-md border border-dashed border-destructive/50 p-3 text-xs text-destructive">
      {name} is broken, see console.
    </div>
  );
}
