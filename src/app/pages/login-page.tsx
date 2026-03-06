import { FirebaseError } from 'firebase/app'
import { LockKeyhole, Moon, Sun, UserPlus, Zap } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/auth-context'
import { useTheme } from '@/contexts/theme-context'
import { logError } from '@/lib/logger'

type AuthMode = 'sign-in' | 'sign-up'

function mapAuthError(error: unknown, mode: AuthMode) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password':
        return 'Invalid email or password.'
      case 'auth/email-already-in-use':
        return 'This email is already in use.'
      case 'auth/weak-password':
        return 'Password must be at least 6 characters.'
      case 'auth/invalid-email':
        return 'Please enter a valid email address.'
      case 'auth/too-many-requests':
        return 'Too many attempts. Try again later.'
      case 'auth/network-request-failed':
        return 'Network error. Check your connection and retry.'
      default:
        return mode === 'sign-up' ? 'Account creation failed. Please try again.' : 'Sign-in failed. Please try again.'
    }
  }

  if (error instanceof Error) {
    return error.message
  }

  return mode === 'sign-up' ? 'Account creation failed. Please try again.' : 'Sign-in failed. Please try again.'
}

export function LoginPage() {
  const { user, signIn, signUp, isFirebaseConfigured } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const isSignUpMode = mode === 'sign-up'
  const redirectPath = (location.state as { from?: string } | null)?.from ?? '/'

  if (user) {
    return <Navigate to={redirectPath} replace />
  }

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode)
    setErrorMessage(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    if (!isFirebaseConfigured) {
      setErrorMessage('Firebase Auth is not configured. Check environment variables.')
      return
    }

    if (isSignUpMode && password !== confirmPassword) {
      const message = 'Passwords do not match.'
      setErrorMessage(message)
      toast.error(message)
      return
    }

    setIsSubmitting(true)

    try {
      if (isSignUpMode) {
        await signUp(email.trim(), password)
        toast.success('Account created successfully.')
      } else {
        await signIn(email.trim(), password)
        toast.success('Signed in successfully.')
      }
      navigate(redirectPath, { replace: true })
    } catch (error) {
      logError(error, {
        feature: isSignUpMode ? 'auth-sign-up' : 'auth-login',
        details: { email },
      })

      const message = mapAuthError(error, mode)
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <button
        onClick={toggleTheme}
        className="absolute right-4 top-4 z-10 rounded-xl border border-border bg-card p-2 text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground"
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,#0ea5e91f,transparent_42%),radial-gradient(circle_at_bottom,#14b8a61a,transparent_40%)]" />

      <Card className="relative z-10 w-full max-w-md border-border/80 bg-card/95 shadow-xl backdrop-blur">
        <CardHeader className="space-y-3 pb-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-sky-600 shadow-sm">
              <Zap size={18} className="text-white" />
            </div>
            <div>
              <CardTitle className="text-xl">BrewerOS</CardTitle>
              <CardDescription style={{ fontSize: '0.75rem' }}>{isSignUpMode ? 'Create your account' : 'Sign in to continue'}</CardDescription>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button
              type="button"
              variant={mode === 'sign-in' ? 'default' : 'secondary'}
              className="h-10 rounded-xl"
              onClick={() => handleModeSwitch('sign-in')}
            >
              Sign In
            </Button>
            <Button
              type="button"
              variant={mode === 'sign-up' ? 'default' : 'secondary'}
              className="h-10 rounded-xl"
              onClick={() => handleModeSwitch('sign-up')}
            >
              Create Account
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium text-foreground">
                Email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@brewery.com"
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium text-foreground">
                Password
              </label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignUpMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
            </div>

            {isSignUpMode ? (
              <div className="space-y-2">
                <label htmlFor="confirmPassword" className="text-sm font-medium text-foreground">
                  Confirm Password
                </label>
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Repeat your password"
                  required
                />
              </div>
            ) : null}

            {errorMessage ? (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{errorMessage}</div>
            ) : null}

            {!isFirebaseConfigured ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                Firebase Auth is not configured in this environment.
              </div>
            ) : null}

            <Button
              type="submit"
              className="h-11 w-full rounded-xl bg-teal-500 text-white hover:bg-teal-600"
              disabled={isSubmitting || !isFirebaseConfigured}
            >
              {isSignUpMode ? <UserPlus size={16} /> : <LockKeyhole size={16} />}
              {isSubmitting ? (isSignUpMode ? 'Creating account...' : 'Signing in...') : isSignUpMode ? 'Create Account' : 'Sign In'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
