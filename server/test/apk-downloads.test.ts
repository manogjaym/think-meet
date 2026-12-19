import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough, Readable } from 'node:stream'
import type { Request, Response } from 'express'
import {
  APK_ACCESS_COOKIE,
  APK_CONTENT_TYPE,
  ApkDownloads,
  DEFAULT_APK_PASSWORD,
  resolveUploadApkFilename,
  validateApkFilename,
} from '../src/apk-downloads'
import { ApiError, toErrorBody } from '../src/errors'
import { ApkAccessGuard } from '../src/http/apk-downloads.controller'
import type { Materials } from '../src/materials'

const hasApiError = (code: string, status?: number) => (err: unknown) => {
  if (!(err instanceof ApiError)) return false
  const mapped = toErrorBody(err)
  return mapped.body.code === code && (status === undefined || mapped.status === status)
}

type StoredObject = { body: Buffer; contentType?: string; lastModified: Date }

function fakeS3() {
  const objects = new Map<string, StoredObject>()
  return {
    objects,
    s3: {
      async send(command: any) {
        const name = command.constructor.name
        const input = command.input
        if (name === 'PutObjectCommand') {
          let buf: Buffer
          if (Buffer.isBuffer(input.Body)) buf = input.Body
          else if (typeof input.Body === 'string') buf = Buffer.from(input.Body)
          else {
            const chunks: Buffer[] = []
            for await (const chunk of input.Body as Readable) chunks.push(Buffer.from(chunk))
            buf = Buffer.concat(chunks)
          }
          objects.set(input.Key, { body: buf, contentType: input.ContentType, lastModified: new Date() })
          return {}
        }
        if (name === 'ListObjectsV2Command') {
          const prefix = input.Prefix || ''
          const Contents = [...objects.entries()]
            .filter(([key]) => key.startsWith(prefix))
            .map(([Key, item]) => ({ Key, Size: item.body.length, LastModified: item.lastModified }))
          return { Contents, IsTruncated: false }
        }
        if (name === 'HeadObjectCommand') {
          const item = objects.get(input.Key)
          if (!item) {
            const error: any = new Error('NotFound')
            error.name = 'NotFound'
            error.$metadata = { httpStatusCode: 404 }
            throw error
          }
          return { ContentLength: item.body.length, ContentType: item.contentType, LastModified: item.lastModified }
        }
        if (name === 'GetObjectCommand') {
          const item = objects.get(input.Key)
          if (!item) {
            const error: any = new Error('NoSuchKey')
            error.name = 'NoSuchKey'
            error.$metadata = { httpStatusCode: 404 }
            throw error
          }
          let slice = item.body
          let ContentRange: string | undefined
          if (input.Range) {
            const [, startStr, endStr] = /^bytes=(\d+)-(\d+)$/.exec(input.Range) || []
            const start = Number(startStr), end = Number(endStr)
            slice = item.body.subarray(start, end + 1)
            ContentRange = `bytes ${start}-${end}/${item.body.length}`
          }
          return {
            Body: Readable.from([slice]),
            ContentLength: slice.length,
            ContentRange,
          }
        }
        if (name === 'DeleteObjectCommand') {
          objects.delete(input.Key)
          return {}
        }
        throw new Error(`Unexpected command ${name}`)
      },
    },
  }
}

function makeService() {
  const store = fakeS3()
  const materials = { s3: store.s3, bucket: 'think-meet' } as unknown as Materials
  return { service: new ApkDownloads(materials), store }
}

function mockRes() {
  const headers = new Map<string, string | number>()
  const stream = new PassThrough() as PassThrough & {
    statusCode: number
    headersSent: boolean
    writableEnded: boolean
    setHeader(name: string, value: string | number): void
    status(code: number): any
  }
  stream.statusCode = 200
  stream.headersSent = false
  stream.setHeader = (name: string, value: string | number) => { headers.set(name.toLowerCase(), value) }
  stream.status = (code: number) => { stream.statusCode = code; return stream }
  return { res: stream as unknown as Response, stream, headers }
}

test('apk password unlock uses thinkmeettest by default, issues signed cookie, rate-limits failures and locks cleanly', () => {
  const prev = process.env.APK_DOWNLOAD_PASSWORD
  delete process.env.APK_DOWNLOAD_PASSWORD
  try {
    const { service } = makeService()
    assert.equal(DEFAULT_APK_PASSWORD, 'thinkmeettest')

    const okRes = mockRes()
    assert.deepEqual(service.unlock({ ip: '127.0.0.1' } as Request, okRes.res, { password: 'thinkmeettest' }), { ok: true })
    const setCookie = String(okRes.headers.get('set-cookie') || '')
    assert.match(setCookie, new RegExp(`^${APK_ACCESS_COOKIE}=`))
    assert.match(setCookie, /HttpOnly/)
    const cookiePair = setCookie.split(';')[0]
    assert.equal(service.hasValidAccess(cookiePair), true)
    assert.equal(service.hasValidAccess(`${APK_ACCESS_COOKIE}=tampered.value`), false)
    assert.doesNotThrow(() => service.assertAccess({ headers: { cookie: cookiePair } } as Request))
    assert.throws(() => service.assertAccess({ headers: {} } as Request), hasApiError('UNAUTHENTICATED', 401))

    // ApkAccessGuard enforces cookie verification before upload/list/download/delete handlers run.
    const guard = new ApkAccessGuard(service)
    const ctx = (cookie?: string) => ({ switchToHttp: () => ({ getRequest: () => ({ headers: cookie ? { cookie } : {} }) }) } as any)
    assert.equal(guard.canActivate(ctx(cookiePair)), true)
    assert.throws(() => guard.canActivate(ctx()), hasApiError('UNAUTHENTICATED', 401))

    const lockRes = mockRes()
    assert.deepEqual(service.lock(lockRes.res), { ok: true })
    assert.match(String(lockRes.headers.get('set-cookie') || ''), /Max-Age=0/)

    // Changing the configured password invalidates previously signed cookies.
    process.env.APK_DOWNLOAD_PASSWORD = 'other-password'
    assert.equal(service.hasValidAccess(cookiePair), false)

    // Rate limiting after 10 wrong attempts.
    for (let i = 0; i < 10; i++) {
      assert.throws(() => service.unlock({ ip: '10.0.0.9' } as Request, mockRes().res, { password: 'wrong' }), hasApiError('INVALID_CREDENTIALS', 401))
    }
    assert.throws(() => service.unlock({ ip: '10.0.0.9' } as Request, mockRes().res, { password: 'other-password' }), hasApiError('RATE_LIMIT', 429))
  } finally {
    if (prev === undefined) delete process.env.APK_DOWNLOAD_PASSWORD
    else process.env.APK_DOWNLOAD_PASSWORD = prev
  }
})

test('apk filename validation rejects path traversal and non-apk names', () => {
  assert.equal(validateApkFilename('think-meet.apk'), 'think-meet.apk')
  assert.equal(resolveUploadApkFilename('composeApp-release.apk', 'think-meet-bookpad'), 'think-meet-bookpad.apk')
  assert.throws(() => validateApkFilename('../evil.apk'), ApiError)
  assert.throws(() => validateApkFilename('dir/app.apk'), ApiError)
  assert.throws(() => validateApkFilename('readme.txt'), ApiError)
  assert.throws(() => resolveUploadApkFilename('readme.txt'), hasApiError('UNSUPPORTED_FILE', 400))
})

test('apk S3 folder creation, upload validation, listing, streaming download and removal work end-to-end', async () => {
  const { service, store } = makeService()

  // Listing an empty S3 prefix creates the apks/ folder marker.
  const initial = await service.list()
  assert.equal(initial.folder, 'apks/')
  assert.deepEqual(initial.files, [])
  assert.equal(store.objects.has('apks/'), true)

  // Non-ZIP file renamed to .apk is rejected and temp file is cleaned up.
  const badPath = path.join(tmpdir(), `bad-apk-${Date.now()}.tmp`)
  await fs.writeFile(badPath, Buffer.from('not-a-zip-archive'))
  const req = { aborted: false, res: new EventEmitter() } as unknown as Request
  await assert.rejects(
    () => service.upload({ originalname: 'fake.apk', path: badPath, size: 17 } as Express.Multer.File, undefined, req),
    hasApiError('INVALID_FILE', 400),
  )
  await assert.rejects(() => fs.stat(badPath))

  // Valid APK (ZIP header PK\x03\x04) uploads to S3 apks/ folder.
  const apkBytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('think-meet-apk-payload')])
  const goodPath = path.join(tmpdir(), `good-apk-${Date.now()}.tmp`)
  await fs.writeFile(goodPath, apkBytes)
  const uploaded = await service.upload({ originalname: 'composeApp.apk', path: goodPath, size: apkBytes.length } as Express.Multer.File, 'think-meet.apk', req)
  assert.equal(uploaded.name, 'think-meet.apk')
  assert.equal(uploaded.key, 'apks/think-meet.apk')
  assert.equal(uploaded.size, apkBytes.length)
  assert.equal(store.objects.get('apks/think-meet.apk')?.contentType, APK_CONTENT_TYPE)
  await assert.rejects(() => fs.stat(goodPath))

  // Add unrelated/nested objects in S3 to verify list filters them out.
  store.objects.set('apks/notes.txt', { body: Buffer.from('ignore'), lastModified: new Date() })
  store.objects.set('apks/nested/old.apk', { body: apkBytes, lastModified: new Date() })
  const listed = await service.list()
  assert.equal(listed.files.length, 1)
  assert.equal(listed.files[0].name, 'think-meet.apk')

  // Full download streams the exact APK bytes with attachment header.
  const dlRes = mockRes()
  const dlChunks: Buffer[] = []
  dlRes.stream.on('data', chunk => dlChunks.push(Buffer.from(chunk)))
  const dlDone = new Promise<void>(resolve => dlRes.stream.on('end', resolve))
  await service.download('think-meet.apk', { headers: {} } as Request, dlRes.res)
  await dlDone
  assert.equal(dlRes.stream.statusCode, 200)
  assert.equal(dlRes.headers.get('content-type'), APK_CONTENT_TYPE)
  assert.match(String(dlRes.headers.get('content-disposition')), /^attachment;/)
  assert.deepEqual(Buffer.concat(dlChunks), apkBytes)

  // Partial range download returns 206.
  const rangeRes = mockRes()
  const rangeChunks: Buffer[] = []
  rangeRes.stream.on('data', chunk => rangeChunks.push(Buffer.from(chunk)))
  const rangeDone = new Promise<void>(resolve => rangeRes.stream.on('end', resolve))
  await service.download('think-meet.apk', { headers: { range: 'bytes=0-3' } } as Request, rangeRes.res)
  await rangeDone
  assert.equal(rangeRes.stream.statusCode, 206)
  assert.deepEqual(Buffer.concat(rangeChunks), Buffer.from([0x50, 0x4b, 0x03, 0x04]))

  // Remove deletes the APK from S3 and subsequent download returns 404.
  assert.deepEqual(await service.remove('think-meet.apk'), { ok: true })
  assert.equal(store.objects.has('apks/think-meet.apk'), false)
  await assert.rejects(() => service.download('think-meet.apk', { headers: {} } as Request, mockRes().res), hasApiError('NOT_FOUND', 404))
})
