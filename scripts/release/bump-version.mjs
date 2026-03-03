import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = process.cwd()
const packageJsonPath = resolve(rootDir, 'package.json')
const packageLockPath = resolve(rootDir, 'package-lock.json')

const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
const versionMatch = String(packageJson.version).match(/^(\d+)\.(\d+)\.(\d+)$/)

if (!versionMatch) {
  throw new Error(`Version ${packageJson.version} is not valid SemVer (major.minor.patch)`)
}

const major = Number(versionMatch[1])
const minor = Number(versionMatch[2])
const patch = Number(versionMatch[3]) + 1
const nextVersion = `${major}.${minor}.${patch}`

packageJson.version = nextVersion
writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`)

try {
  const packageLock = JSON.parse(readFileSync(packageLockPath, 'utf8'))
  packageLock.version = nextVersion

  if (packageLock.packages && packageLock.packages['']) {
    packageLock.packages[''].version = nextVersion
  }

  writeFileSync(packageLockPath, `${JSON.stringify(packageLock, null, 2)}\n`)
} catch {
  // package-lock is optional; skip if unavailable.
}

process.stdout.write(`${nextVersion}\n`)
