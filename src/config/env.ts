import { z } from 'zod'

const environmentSchema = z.object({
  VITE_APP_ENV: z.enum(['dev', 'test', 'live']).default('dev'),
  VITE_FIREBASE_API_KEY: z.string().default(''),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().default(''),
  VITE_FIREBASE_PROJECT_ID: z.string().default(''),
  VITE_FIREBASE_STORAGE_BUCKET: z.string().default(''),
  VITE_FIREBASE_MESSAGING_SENDER_ID: z.string().default(''),
  VITE_FIREBASE_APP_ID: z.string().default(''),
  VITE_USE_FIREBASE_EMULATORS: z.string().optional(),
  VITE_FEATURE_STORAGE_ENABLED: z.string().optional(),
})

const parsed = environmentSchema.parse(import.meta.env)

export const env = {
  ...parsed,
  useFirebaseEmulators: parsed.VITE_USE_FIREBASE_EMULATORS === 'true',
  featureStorageEnabled: parsed.VITE_FEATURE_STORAGE_ENABLED === 'true',
} as const

export function isFirebaseConfigured() {
  return Boolean(
    env.VITE_FIREBASE_API_KEY &&
      env.VITE_FIREBASE_AUTH_DOMAIN &&
      env.VITE_FIREBASE_PROJECT_ID &&
      env.VITE_FIREBASE_MESSAGING_SENDER_ID &&
      env.VITE_FIREBASE_APP_ID,
  )
}
