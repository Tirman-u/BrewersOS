import {
  createUserWithEmailAndPassword,
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

import { auth } from '@/lib/firebase'
import { logError } from '@/lib/logger'

interface AuthContextValue {
  user: User | null
  isInitializing: boolean
  isFirebaseConfigured: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null)
  const [isInitializing, setIsInitializing] = useState(Boolean(auth))

  useEffect(() => {
    if (!auth) {
      return
    }

    setPersistence(auth, browserLocalPersistence).catch((error) => {
      logError(error, {
        feature: 'auth-session-persistence',
        details: { action: 'setPersistence' },
      })
    })

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser)
        setIsInitializing(false)
      },
      (error) => {
        logError(error, {
          feature: 'auth-session-observer',
          details: { action: 'onAuthStateChanged' },
        })
        setIsInitializing(false)
      },
    )

    return () => unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    if (!auth) {
      throw new Error('Firebase Auth is not configured. Check environment variables.')
    }

    await setPersistence(auth, browserLocalPersistence)
    await signInWithEmailAndPassword(auth, email, password)
  }

  const signUp = async (email: string, password: string) => {
    if (!auth) {
      throw new Error('Firebase Auth is not configured. Check environment variables.')
    }

    await setPersistence(auth, browserLocalPersistence)
    await createUserWithEmailAndPassword(auth, email, password)
  }

  const signOut = async () => {
    if (!auth) {
      return
    }

    await firebaseSignOut(auth)
  }

  const value = {
    user,
    isInitializing,
    isFirebaseConfigured: Boolean(auth),
    signIn,
    signUp,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return context
}
