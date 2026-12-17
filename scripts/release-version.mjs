#!/usr/bin/env node
/**
 * Manage Think Meet date-based release version (YYYY.MM.DD.N / YYYYMMDDNN) and forceUpdate flag.
 *
 * Usage:
 *   node scripts/release-version.mjs --print
 *   node scripts/release-version.mjs --sync
 *   node scripts/release-version.mjs --bump [--force-update | --no-force-update] [--sync]
 *   node scripts/release-version.mjs --force-update | --no-force-update [--sync]
 *   node scripts/release-version.mjs --record [--log <path>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rootVersionFile = path.join(root, 'version.json')
const serverVersionFile = path.join(root, 'server/version.json')
const iosPlists = [
  path.join(root, 'mobile/iosApp/ThinkMeet/Info.plist'),
  path.join(root, 'mobile/iosApp/Broadcast/Info.plist'),
]
const defaultReleaseLog = path.join(root, 'infra/local/artifacts/releases.jsonl')

export function seoulDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const pick = type => parts.find(part => part.type === type)?.value
  return { year: pick('year'), month: pick('month'), day: pick('day') }
}

export function validateRelease(data) {
  if (!data || typeof data !== 'object') throw new Error('version.json must be a JSON object')
  if (typeof data.version !== 'string' || !/^\d{4}\.\d{2}\.\d{2}\.\d{1,2}$/.test(data.version)) {
    throw new Error(`Invalid date-based version format (expected YYYY.MM.DD.N): ${data.version}`)
  }
  if (!Number.isInteger(data.build) || data.build < 1 || data.build > 2_147_483_647) {
    throw new Error(`Invalid build integer (must fit Android versionCode): ${data.build}`)
  }
  if (typeof data.forceUpdate !== 'boolean') {
    throw new Error(`Invalid forceUpdate boolean: ${data.forceUpdate}`)
  }
  return { version: data.version, build: data.build, forceUpdate: data.forceUpdate }
}

export function readRelease(file = rootVersionFile) {
  return validateRelease(JSON.parse(fs.readFileSync(file, 'utf8')))
}

export function nextDateRelease(current, { forceUpdate = false, now = new Date() } = {}) {
  const { year, month, day } = seoulDateParts(now)
  const datePrefix = `${year}.${month}.${day}`
  const buildPrefix = Number(`${year}${month}${day}`) * 100
  let seq = 1
  if (current?.version?.startsWith(`${datePrefix}.`)) {
    const prevSeq = Number(current.version.slice(datePrefix.length + 1))
    if (Number.isInteger(prevSeq) && prevSeq >= 1) seq = prevSeq + 1
  }
  if (seq > 99) throw new Error(`Daily release sequence exceeded 99 for ${datePrefix}`)
  const nextBuild = Math.max(buildPrefix + seq, (current?.build ?? 0) + 1)
  return validateRelease({
    version: `${datePrefix}.${seq}`,
    build: nextBuild,
    forceUpdate: Boolean(forceUpdate),
  })
}

export function iosShortVersion(version) {
  // Apple CFBundleShortVersionString accepts at most 3 dot-separated integers (YYYY.MM.DD).
  const match = version.match(/^(\d{4}\.\d{2}\.\d{2})\.\d+$/)
  return match ? match[1] : version
}

function updatePlist(filePath, release) {
  if (!fs.existsSync(filePath)) return
  const shortVersion = iosShortVersion(release.version)
  let xml = fs.readFileSync(filePath, 'utf8')
  xml = xml.replace(
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${shortVersion}$2`,
  )
  xml = xml.replace(
    /(<key>CFBundleVersion<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${release.build}$2`,
  )
  fs.writeFileSync(filePath, xml)
}

export function writeAndSyncRelease(release) {
  const valid = validateRelease(release)
  const formatted = JSON.stringify(valid, null, 2) + '\n'
  fs.writeFileSync(rootVersionFile, formatted)
  fs.writeFileSync(serverVersionFile, formatted)
  for (const plist of iosPlists) updatePlist(plist, valid)
  return valid
}

function currentGitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

export function recordRelease(release, logFile = defaultReleaseLog) {
  const valid = validateRelease(release)
  fs.mkdirSync(path.dirname(logFile), { recursive: true })
  const entry = {
    deployedAt: new Date().toISOString(),
    version: valid.version,
    build: valid.build,
    forceUpdate: valid.forceUpdate,
    commit: currentGitCommit(),
  }
  fs.appendFileSync(logFile, JSON.stringify(entry) + '\n')
  return entry
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  let doBump = false
  let doSync = false
  let doRecord = false
  let doPrint = false
  let forceFlag
  let logPath = defaultReleaseLog

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--bump') doBump = true
    else if (arg === '--sync') doSync = true
    else if (arg === '--record') doRecord = true
    else if (arg === '--print') doPrint = true
    else if (arg === '--force-update' || arg === '--force-update=true') forceFlag = true
    else if (arg === '--no-force-update' || arg === '--force-update=false') forceFlag = false
    else if (arg === '--log' && args[i + 1]) logPath = path.resolve(args[++i])
    else {
      console.error(`Unknown argument: ${arg}`)
      process.exit(2)
    }
  }

  let release = readRelease()
  if (doBump) {
    release = nextDateRelease(release, { forceUpdate: forceFlag ?? false })
    writeAndSyncRelease(release)
  } else if (forceFlag !== undefined) {
    release = writeAndSyncRelease({ ...release, forceUpdate: forceFlag })
  } else if (doSync) {
    release = writeAndSyncRelease(release)
  }

  if (doRecord) recordRelease(release, logPath)
  if (doPrint || (!doBump && !doSync && !doRecord && forceFlag === undefined)) {
    console.log(JSON.stringify(release))
  }
}
