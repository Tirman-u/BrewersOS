import { BUILD_META } from '@/generated/build-meta'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { env } from '@/config/env'
import { logError } from '@/lib/logger'

function App() {
  const simulateErrorLog = () => {
    logError(new Error('Simulated error for Epic 0 verification'), {
      feature: 'settings-about',
      details: { invokedFrom: 'simulate-button' },
    })
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-slate-50">
      <main className="mx-auto w-full max-w-4xl px-6 py-12">
        <Card>
          <CardHeader>
            <CardTitle>BrewerOS Foundation</CardTitle>
            <CardDescription>Epic 0 baseline with environment isolation, release metadata, and Firebase-ready infrastructure.</CardDescription>
          </CardHeader>
          <CardContent>
            <section aria-label="Settings About" className="space-y-3">
              <h2 className="text-base font-semibold">Settings / About</h2>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded border p-3">
                  <dt className="text-muted-foreground">Version</dt>
                  <dd className="font-medium">{BUILD_META.version}</dd>
                </div>
                <div className="rounded border p-3">
                  <dt className="text-muted-foreground">Commit SHA</dt>
                  <dd className="font-medium">{BUILD_META.commitSha}</dd>
                </div>
                <div className="rounded border p-3">
                  <dt className="text-muted-foreground">Deployed At</dt>
                  <dd className="font-medium">{BUILD_META.deployedAt}</dd>
                </div>
                <div className="rounded border p-3">
                  <dt className="text-muted-foreground">Environment</dt>
                  <dd className="font-medium">{env.VITE_APP_ENV}</dd>
                </div>
              </dl>
              <Button variant="secondary" size="sm" onClick={simulateErrorLog}>
                Simulate Error Log
              </Button>
            </section>
          </CardContent>
        </Card>
      </main>
      <footer className="border-t bg-white/80 px-6 py-3 text-center text-xs text-muted-foreground backdrop-blur">
        BrewerOS v{BUILD_META.version}
      </footer>
    </div>
  )
}

export default App
