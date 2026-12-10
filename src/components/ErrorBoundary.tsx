import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      friendlyMessage: 'An unexpected issue interrupted the Evidence Board.',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'An unexpected issue interrupted the Evidence Board.';
    if (error?.message) {
      try {
        const parsed = JSON.parse(error.message) as { operationType?: string; error?: string };
        if (parsed.operationType) {
          message =
            'Cloud storage access was declined or interrupted. Please sign in again or reload the board.';
        } else if (parsed.error) {
          message = parsed.error.slice(0, 180);
        }
      } catch {
        message = error.message.slice(0, 180);
      }
    }
    return { hasError: true, friendlyMessage: message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Sherlock ErrorBoundary caught:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--ink)] text-[var(--paper)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg bg-[var(--ink-surface)] border border-[var(--red)]/45 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[var(--red)]">
              <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-xl font-semibold text-[var(--paper)]">
                Evidence Board Paused
              </h1>
            </div>
            <p className="text-sm text-[var(--paper-muted)] leading-relaxed">
              {this.state.friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold rounded-md bg-[var(--amber)] text-[var(--ink)] hover:bg-[var(--amber-hover)] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload Detective Board
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
