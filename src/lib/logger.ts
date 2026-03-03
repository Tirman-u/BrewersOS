import { BUILD_META } from '@/generated/build-meta'

interface ErrorLogContext {
  feature: string
  details?: Record<string, unknown>
}

export function logError(error: unknown, context: ErrorLogContext): void {
  const normalizedError =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          stack: error.stack,
        }
      : {
          name: 'UnknownError',
          message: String(error),
          stack: undefined,
        }

  console.error('[BrewerOS Error]', {
    ...context,
    error: normalizedError,
    appVersion: BUILD_META.version,
    commitSha: BUILD_META.commitSha,
    deployedAt: BUILD_META.deployedAt,
    channel: BUILD_META.channel,
  })
}
