import React from 'react';
import { AlertTriangle } from 'lucide-react';

// Keeps one broken page from blanking the whole app; resets when the user navigates (via `key`).
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('View crashed:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="max-w-2xl mx-auto mt-10 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-6 text-center">
        <AlertTriangle className="h-10 w-10 mx-auto text-red-500 mb-3" />
        <h2 className="text-lg font-semibold text-red-800 dark:text-red-200 mb-1">This page failed to load</h2>
        <p className="text-sm text-red-700 dark:text-red-300 mb-4">{String(this.state.error?.message || this.state.error)}</p>
        <button
          onClick={() => this.setState({ error: null })}
          className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
        >
          Try again
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
