import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = process.cwd()
const packageJsonPath = resolve(rootDir, 'package.json')
const publicMetaPath = resolve(rootDir, 'public/build-meta.json')
const sourceMetaPath = resolve(rootDir, 'src/generated/build-meta.ts')

const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))

function getCommitSha() {
  if (process.env.GITHUB_SHA) {
    return process.env.GITHUB_SHA.slice(0, 12)
  }

  try {
    return execSync('git rev-parse --short=12 HEAD', {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'local'
  }
}

const channel = process.env.DEPLOY_CHANNEL ?? 'local'

const buildMeta = {
  version: packageJson.version,
  commitSha: getCommitSha(),
  deployedAt: process.env.DEPLOYED_AT ?? (channel === 'local' ? 'local' : new Date().toISOString()),
  channel,
}

mkdirSync(resolve(rootDir, 'public'), { recursive: true })
mkdirSync(resolve(rootDir, 'src/generated'), { recursive: true })

writeFileSync(publicMetaPath, `${JSON.stringify(buildMeta, null, 2)}\n`)

const sourceFile = [
  'export const BUILD_META = {',
  `  version: '${buildMeta.version}',`,
  `  commitSha: '${buildMeta.commitSha}',`,
  `  deployedAt: '${buildMeta.deployedAt}',`,
  `  channel: '${buildMeta.channel}',`,
  '} as const',
  '',
  'export type BuildMeta = typeof BUILD_META',
  '',
].join('\n')

writeFileSync(sourceMetaPath, sourceFile)

process.stdout.write(`Generated build metadata for version ${buildMeta.version}\n`)
