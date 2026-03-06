interface FeaturePageProps {
  title: string
  description: string
}

export function FeaturePage({ title, description }: FeaturePageProps) {
  return (
    <div className="mx-auto max-w-7xl p-4 lg:p-8">
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h1 className="text-foreground" style={{ fontSize: '1.25rem', fontWeight: 600 }}>
          {title}
        </h1>
        <p className="mt-2 text-muted-foreground" style={{ fontSize: '0.85rem' }}>
          {description}
        </p>
      </section>
    </div>
  )
}
