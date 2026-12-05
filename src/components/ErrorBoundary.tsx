import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedMessage = error.message || 'An unexpected error occurred.';
    let isQuotaError = false;
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        parsedMessage = `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'unknown path'})`;
      }
    } catch {
      // Plain error message
    }

    const lower = parsedMessage.toLowerCase();
    if (lower.includes('quota exceeded')) {
      isQuotaError = true;
    }
    if (lower.includes('permission') || lower.includes('insufficient')) {
      isPermissionError = true;
    }

    return {
      hasError: true,
      message: parsedMessage,
      isQuotaError,
      isPermissionError,
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <div className="flex items-center gap-3 text-red-700 mb-4">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-xl font-semibold text-slate-900">
                {this.state.isQuotaError
                  ? 'Daily Database Quota Reached'
                  : this.state.isPermissionError
                    ? 'Access Restricted'
                    : 'Something went wrong'}
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              {this.state.isQuotaError
                ? 'The free-tier Firestore daily quota has been exceeded. Quotas reset daily at midnight Pacific Time.'
                : this.state.isPermissionError
                  ? 'Your current account permissions do not allow this action. Contact a Pharmacy Administrator if you believe this is an error.'
                  : 'An unexpected application error occurred while syncing pharmacy records.'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 mb-6 text-xs font-mono text-slate-700 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
