export const BUILD_META = {
  version: '0.1.0',
  commitSha: 'daceb8c2ff13',
  deployedAt: 'local',
  channel: 'local',
} as const

export type BuildMeta = typeof BUILD_META
