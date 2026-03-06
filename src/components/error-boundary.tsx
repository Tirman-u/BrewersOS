import { Component, type ErrorInfo, type ReactNode } from 'react'

import { BUILD_META } from '@/generated/build-meta'
import { logError } from '@/lib/logger'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logError(error, {
      feature: 'global-error-boundary',
      details: { componentStack: errorInfo.componentStack },
    })
  }

  private handleReload = () => {
    window.location.reload()
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-xl items-center px-6 py-16">
          <section className="w-full rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h1 className="text-xl font-semibold text-foreground">Something went wrong</h1>
            <p className="mt-2 text-sm text-muted-foreground">Reload the app. If the issue persists, share logs with support.</p>
            <button
              onClick={this.handleReload}
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-teal-500 px-4 text-sm font-medium text-white transition-colors hover:bg-teal-600"
            >
              Reload app
            </button>
            <p className="mt-5 text-xs text-muted-foreground">Version: {BUILD_META.version}</p>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}
