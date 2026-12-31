/**
 * VERYA — Root ErrorBoundary
 *
 * Catches unexpected render errors anywhere in the component tree so a single
 * component failure does not blank the entire page.
 *
 * Hard guard: this class component is 100% self-contained — it uses ZERO React
 * hooks (render() previously called usePlatform(), which violates the Rules of
 * Hooks and ran outside <PlatformProvider>, crashing on mount). All recovery
 * actions are DOM/localStorage based; nothing from context is read or rendered,
 * so it is safe to nest inside or outside PlatformProvider.
 *
 * Logs details safely to console.error (no secrets/stack in production UI) and
 * offers safe recovery actions: "Reload page" and "Reset theme & preferences"
 * (clears only `veyra-*` localStorage keys — never wipes unexpected app data).
 */
import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  readonly state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: _error.message };
  }

  componentDidCatch(_error: Error, errorInfo: ErrorInfo): void {
    // Log details safely for debugging; never render secrets/stack in UI.
    console.error('[VERYA ErrorBoundary] Uncaught render error:', _error, errorInfo.componentStack);
  }

  clearVeyraPrefs = (): void => {
    if (typeof window === 'undefined') return;
    try {
      const keys = Object.keys(window.localStorage).filter((k) => k.startsWith('veyra-'));
      keys.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Storage unavailable — nothing to clear.
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <section
          className="min-h-screen flex items-center justify-center bg-[#09070D] text-[#F8FAFC] p-6"
          role="alert"
          aria-live="polite"
        >
          <div className="rounded-[28px] verya-glass p-6 sm:p-8 max-w-md w-full border border-[#FF7EB6]/30 shadow-2xl">
            <h2 className="text-lg font-extrabold text-[#FFB3D1] mb-2">
              Something went wrong
            </h2>
            <p className="text-xs text-[#B8AEBF] mb-4 break-words">
              {this.state.errorMessage}
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  window.location.reload();
                }}
                className="w-full h-10 rounded-full bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] text-xs font-bold"
              >
                Reload page
              </button>
              <button
                type="button"
                onClick={() => {
                  this.clearVeyraPrefs();
                  window.location.reload();
                }}
                className="w-full h-10 rounded-full border border-white/10 text-xs font-bold text-[#F8FAFC] hover:bg-white/10"
              >
                Reset theme & preferences
              </button>
            </div>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
