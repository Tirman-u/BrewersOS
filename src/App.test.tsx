import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import App from '@/App'
import { BUILD_META } from '@/generated/build-meta'

describe('App', () => {
  it('renders the version metadata in about and footer', () => {
    render(<App />)

    expect(screen.getByText(/Settings \/ About/i)).toBeInTheDocument()
    expect(screen.getAllByText(BUILD_META.version).length).toBeGreaterThan(0)
    expect(screen.getByText(`BrewerOS v${BUILD_META.version}`)).toBeInTheDocument()
  })
})
