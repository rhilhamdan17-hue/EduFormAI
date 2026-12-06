import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message:
        error.message ||
        "Terjadi kesalahan tak terduga saat memuat halaman ini.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("ErrorBoundary caught error:", error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      if (this.state.message.startsWith("{")) {
        try {
          const parsed = JSON.parse(this.state.message) as { error?: string };
          if (parsed.error) {
            friendlyMessage = parsed.error;
          }
        } catch {
          // keep raw message
        }
      }

      return (
        <div className="rounded-xl border border-red-200 bg-white p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900">
                {this.props.fallbackTitle || "Terjadi Kendala Tampilan"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{friendlyMessage}</p>
              <button
                type="button"
                onClick={this.handleReset}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Muat Ulang Bagian Ini</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
