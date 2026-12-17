import fs from 'node:fs'
import path from 'node:path'
import type { AppReleaseInfo } from './generated/contracts'

function parseBoolean(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') return true
  if (normalized === 'false' || normalized === '0') return false
  return undefined
}

function parseReleaseFile(filePath: string): AppReleaseInfo | undefined {
  if (!fs.existsSync(filePath)) return undefined
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<AppReleaseInfo>
    if (typeof raw.version !== 'string' || !raw.version.trim()) return undefined
    if (typeof raw.build !== 'number' || !Number.isInteger(raw.build) || raw.build < 1) return undefined
    return {
      version: raw.version.trim(),
      build: raw.build,
      forceUpdate: raw.forceUpdate === true,
    }
  } catch {
    return undefined
  }
}

let cachedFileRelease: AppReleaseInfo | null | undefined

function readBundledRelease(): AppReleaseInfo | undefined {
  if (cachedFileRelease !== undefined) return cachedFileRelease ?? undefined
  const candidates = [
    path.resolve(__dirname, '../version.json'),
    path.resolve(process.cwd(), 'version.json'),
    path.resolve(process.cwd(), '../version.json'),
  ]
  for (const candidate of candidates) {
    const parsed = parseReleaseFile(candidate)
    if (parsed) {
      cachedFileRelease = parsed
      return parsed
    }
  }
  cachedFileRelease = null
  return undefined
}

/** Resolves the server's advertised app release info; env vars override the bundled version.json. */
export function resolveAppRelease(
  env: Record<string, string | undefined> = process.env,
  bundled: AppReleaseInfo | null = readBundledRelease() ?? null,
): AppReleaseInfo | undefined {
  const version = env.THINK_MEET_APP_VERSION?.trim() || bundled?.version
  const rawBuild = env.THINK_MEET_APP_BUILD?.trim()
  const parsedBuild = rawBuild !== undefined && rawBuild !== '' ? Number(rawBuild) : bundled?.build
  if (!version || typeof parsedBuild !== 'number' || !Number.isInteger(parsedBuild) || parsedBuild < 1) return undefined
  const forceOverride = parseBoolean(env.THINK_MEET_FORCE_UPDATE)
  return {
    version,
    build: parsedBuild,
    forceUpdate: forceOverride ?? bundled?.forceUpdate ?? false,
  }
}

export function currentAppRelease(): AppReleaseInfo | undefined {
  return resolveAppRelease()
}
