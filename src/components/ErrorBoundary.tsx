import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, X } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  compact?: boolean;
  onClose?: () => void;
  resetKey?: string | number | boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[RapidAlbum ErrorBoundary]', error?.message || error, info?.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  handleClose = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onClose?.();
  };

  handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, error: null });
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message =
      this.state.error?.message || 'An unexpected runtime error occurred.';
    const title = this.props.title || 'Something went wrong in this panel';
    const isModal = Boolean(this.props.onClose) || Boolean(this.props.compact);

    const card = (
      <div className="w-full max-w-md rounded-xl bg-[#16171d] border border-white/15 shadow-2xl p-5 text-zinc-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4.5 h-4.5 text-[#E5A93C]" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-white leading-snug">{title}</h2>
            <p className="mt-1.5 text-xs text-zinc-400 break-words font-mono bg-[#0e0f13] border border-white/8 rounded-md px-2.5 py-2">
              {message}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {this.props.onClose && (
            <button
              type="button"
              onClick={this.handleClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Close Modal
            </button>
          )}
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Recover / Retry
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 text-xs font-medium text-zinc-300 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload App
          </button>
        </div>
      </div>
    );

    if (isModal) {
      return (
        <div className="fixed inset-0 z-[990] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4">
          {card}
        </div>
      );
    }

    return (
      <div className="fixed inset-0 z-[999] flex items-center justify-center bg-[#0d0d10] p-4">
        {card}
      </div>
    );
  }
}
