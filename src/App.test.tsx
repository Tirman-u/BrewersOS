import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/firebase', () => ({
  firebaseApp: null,
  auth: null,
  db: null,
  storage: null,
}))

import App from '@/App'

describe('App', () => {
  it('renders login screen when user is not authenticated', async () => {
    render(<App />)

    expect(await screen.findByText(/Sign in to continue/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Create Account/i })).toBeInTheDocument()
    expect(screen.getByText(/Firebase Auth is not configured in this environment/i)).toBeInTheDocument()

    const submitButton = screen
      .getAllByRole('button', { name: /Sign In/i })
      .find((button) => button.getAttribute('type') === 'submit')

    expect(submitButton).toBeDefined()
    expect(submitButton).toBeDisabled()
  })
})
