import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** What failed, in the user's words ("This chart", "The sidebar"). */
  name: string;
  children: ReactNode;
}

/** Keeps a crash inside one chart or panel: the rest of the terminal carries on, and this part can be reloaded. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`${this.props.name} stopped working`, error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 bg-surface p-6 text-center" data-testid="error-boundary">
        <div className="font-semibold">{this.props.name} stopped working</div>
        <div className="max-w-sm break-words text-[14px] text-muted">{error.message}</div>
        <button type="button" className="mt-1 h-9 rounded-md border border-line px-3 hover:bg-hover" onClick={() => this.setState({ error: null })}>
          Reload it
        </button>
      </div>
    );
  }
}
