import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      message: readable,
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#050A18] p-6 text-[#FFF8E7]">
          <div className="max-w-md w-full rounded-2xl bg-[#0B142C] border border-[#E2B24E]/45 p-7 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-[#132245] border border-[#F5C451]/60 flex items-center justify-center text-[#FFE184] font-bold text-lg">
              !
            </div>
            <h1 className="text-lg font-bold text-[#FFF8E7] mb-2">
              Something went wrong
            </h1>
            <p className="text-xs text-[#C4CEDE] leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#FFE184] via-[#F5C451] to-[#C6811E] text-[#1D1103] text-xs font-bold cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
