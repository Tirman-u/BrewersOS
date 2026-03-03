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

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen w-full max-w-xl items-center px-6 py-16">
          <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
            <h1 className="text-xl font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-muted-foreground">Reload the app. If the issue persists, share logs with support.</p>
            <p className="mt-4 text-xs text-muted-foreground">Version: {BUILD_META.version}</p>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}
