import type { ElementType } from 'react'
import { CheckCircle2, Clock, TrendingDown, Zap } from 'lucide-react'

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: ElementType
  label: string
  value: string | number
  sub: string
  color: string
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className={`rounded-xl p-2 ${color}`}>
        <Icon size={18} />
      </div>
      <div>
        <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>
          {label}
        </div>
        <div className="text-foreground" style={{ fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.2 }}>
          {value}
        </div>
        <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
          {sub}
        </div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-foreground" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Dashboard
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: '0.85rem' }}>
            Authentication and navigation baseline is live.
          </p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={CheckCircle2} label="Auth Status" value="Ready" sub="email/password enabled" color="bg-emerald-500/10 text-emerald-500" />
        <StatCard icon={Zap} label="Protected Routes" value="7" sub="app sections gated" color="bg-amber-500/10 text-amber-500" />
        <StatCard icon={TrendingDown} label="Errors" value="0" sub="boundary fallback active" color="bg-red-500/10 text-red-500" />
        <StatCard icon={Clock} label="Session" value="Persistent" sub="local auth state" color="bg-violet-500/10 text-violet-500" />
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600 }}>
          Epic 1 Infrastructure
        </h2>
        <p className="mt-2 text-muted-foreground" style={{ fontSize: '0.85rem' }}>
          Firebase authentication, protected navigation shell, theme switching, toasts, and global crash handling are now integrated.
        </p>
      </section>
    </div>
  )
}
