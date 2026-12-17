import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FeaturePolicy } from '../src/features'
import { currentAppRelease, resolveAppRelease } from '../src/release'

test('resolveAppRelease uses bundled version.json defaults and respects env overrides', () => {
  const bundled = { version: '2026.12.16.1', build: 2026121601, forceUpdate: false }
  assert.deepEqual(resolveAppRelease({}, bundled), bundled)
  assert.deepEqual(
    resolveAppRelease({ THINK_MEET_FORCE_UPDATE: 'true' }, bundled),
    { version: '2026.12.16.1', build: 2026121601, forceUpdate: true },
  )
  assert.deepEqual(
    resolveAppRelease({ THINK_MEET_APP_VERSION: '2026.12.17.2', THINK_MEET_APP_BUILD: '2026121702', THINK_MEET_FORCE_UPDATE: 'false' }, bundled),
    { version: '2026.12.17.2', build: 2026121702, forceUpdate: false },
  )
  assert.equal(resolveAppRelease({}, null), undefined)
})

test('capabilities exposes current date-based release info from version.json', () => {
  const release = currentAppRelease()
  assert.ok(release, 'expected server/version.json to provide release metadata')
  assert.match(release.version, /^\d{4}\.\d{2}\.\d{2}\.\d{1,2}$/)
  assert.equal(typeof release.forceUpdate, 'boolean')
  const policy = new FeaturePolicy()
  const response = policy.capabilities({ 'x-thinkmeet-platform': 'android', 'x-thinkmeet-contract-revision': String(24) })
  assert.deepEqual(response.release, release)
})
