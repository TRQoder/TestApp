import { Component } from 'react';

export default class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error) {
    const message = String(error?.message || '');
    const isChunkError =
      /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|Load failed/i.test(
        message
      );
    return { hasError: true, isChunkError };
  }

  componentDidCatch(error, info) {
    console.error(
      '[ui] Route render error:',
      error?.name || 'Error',
      error?.message || 'Unknown error',
      info?.componentStack || ''
    );
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center bg-light-background px-page-margin">
        <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm p-6 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              {this.state.isChunkError ? 'system_update' : 'error_outline'}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-md text-light-on-surface">
              {this.state.isChunkError ? 'App update ready' : 'Something went wrong'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {this.state.isChunkError
                ? 'A newer version of ClassTest was deployed. Reload to load the latest screen.'
                : 'Unable to render this view cleanly. Try again or reload to continue.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5 w-full">
            {!this.state.isChunkError && (
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, isChunkError: false })}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-lg"
              >
                Try again
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg"
            >
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
