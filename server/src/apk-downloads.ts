import { Injectable } from '@nestjs/common'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { parse, serialize } from 'cookie'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { createReadStream, promises as fs } from 'node:fs'
import type { Readable } from 'node:stream'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { ApiError } from './errors'
import type { ApkFile, ApkListResponse } from './generated/contracts'
import { Materials } from './materials'

export const APK_ACCESS_COOKIE = 'think_meet_apk_access'
export const DEFAULT_APK_PASSWORD = 'thinkmeettest'
export const DEFAULT_APK_PREFIX = 'apks/'
export const APK_MAX_SIZE = 500 * 1024 * 1024
export const APK_CONTENT_TYPE = 'application/vnd.android.package-archive'
const APK_SESSION_TTL_MS = 12 * 3600 * 1000
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000
const RATE_LIMIT_MAX_ATTEMPTS = 10
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04])

const unlockInput = z.object({ password: z.string().min(1, '비밀번호를 입력해 주세요.').max(200) })

export function normalizeApkPrefix(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/^\/+|\/+$/g, '')
  return trimmed ? `${trimmed}/` : DEFAULT_APK_PREFIX
}

function decodeMultipartName(raw: string): string {
  if (!/[\u0080-\u00ff]/.test(raw)) return raw
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8')
  return utf8.includes('\ufffd') ? raw : utf8
}

export function validateApkFilename(raw: string): string {
  const name = raw.trim()
  if (
    !name ||
    name.length > 180 ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('..') ||
    /[\x00-\x1f\x7f]/.test(name) ||
    !/\.apk$/i.test(name) ||
    name.length <= 4
  ) {
    throw new ApiError('VALIDATION', '유효한 APK 파일 이름이 아닙니다.')
  }
  return name
}

export function resolveUploadApkFilename(originalName: string, requestedName?: string): string {
  const raw = requestedName?.trim() ? requestedName.trim() : decodeMultipartName(originalName).trim()
  let cleaned = raw.replace(/[\x00-\x1f\x7f/\\]+/g, '_').replace(/\.{2,}/g, '.')
  if (requestedName?.trim() && cleaned && !/\.apk$/i.test(cleaned)) cleaned = `${cleaned}.apk`
  if (!/\.apk$/i.test(cleaned)) throw new ApiError('UNSUPPORTED_FILE', 'APK(.apk) 파일만 업로드할 수 있습니다.')
  return validateApkFilename(cleaned.slice(0, 180))
}

function isS3NotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } }
  return candidate.name === 'NotFound' || candidate.name === 'NoSuchKey' || candidate.Code === 'NotFound' || candidate.Code === 'NoSuchKey' || candidate.$metadata?.httpStatusCode === 404
}

async function hasZipMagic(filePath: string): Promise<boolean> {
  const handle = await fs.open(filePath, 'r')
  try {
    const header = Buffer.alloc(4)
    const { bytesRead } = await handle.read(header, 0, 4, 0)
    return bytesRead === 4 && header.equals(ZIP_MAGIC)
  } finally {
    await handle.close()
  }
}

@Injectable()
export class ApkDownloads {
  private readonly attempts = new Map<string, { count: number; until: number }>()
  private folderEnsured = false

  constructor(private readonly materials: Materials) {}

  private get s3() { return this.materials.s3 }
  private get bucket() { return this.materials.bucket }
  get prefix() { return normalizeApkPrefix(process.env.APK_S3_PREFIX) }
  private get password() { return process.env.APK_DOWNLOAD_PASSWORD || DEFAULT_APK_PASSWORD }

  private signingKey(): Buffer {
    return createHash('sha256')
      .update(`${process.env.PROXY_AUTH_SECRET || 'think-meet-apk-signing'}:${this.password}`)
      .digest()
  }

  private verifyPassword(input: string): boolean {
    const expected = createHash('sha256').update(this.password).digest()
    const received = createHash('sha256').update(input).digest()
    return timingSafeEqual(expected, received)
  }

  signAccessToken(now = Date.now()): string {
    const expiresAt = now + APK_SESSION_TTL_MS
    const signature = createHmac('sha256', this.signingKey()).update(String(expiresAt)).digest('hex')
    return `${expiresAt}.${signature}`
  }

  hasValidAccess(cookieHeader = '', now = Date.now()): boolean {
    let token: string | undefined
    try { token = parse(cookieHeader)[APK_ACCESS_COOKIE] } catch { return false }
    if (!token) return false
    const parts = token.split('.')
    if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^[0-9a-f]{64}$/i.test(parts[1])) return false
    const expiresAt = Number(parts[0])
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return false
    const expected = createHmac('sha256', this.signingKey()).update(parts[0]).digest()
    const received = Buffer.from(parts[1], 'hex')
    return received.length === expected.length && timingSafeEqual(expected, received)
  }

  assertAccess(req: Request) {
    if (!this.hasValidAccess(req.headers.cookie)) {
      throw new ApiError('UNAUTHENTICATED', '다운로드 페이지 비밀번호를 입력해 주세요.', 401)
    }
  }

  unlock(req: Request, res: Response, data: unknown) {
    const body = unlockInput.parse(data)
    const key = req.ip || 'unknown'
    const now = Date.now()
    const hit = this.attempts.get(key)
    if (hit && hit.until > now && hit.count >= RATE_LIMIT_MAX_ATTEMPTS) {
      throw new ApiError('RATE_LIMIT', '비밀번호 시도가 많습니다. 5분 후 다시 시도해 주세요.', 429)
    }
    if (!this.verifyPassword(body.password)) {
      this.attempts.set(key, { count: hit && hit.until > now ? hit.count + 1 : 1, until: now + RATE_LIMIT_WINDOW_MS })
      throw new ApiError('INVALID_CREDENTIALS', '비밀번호가 올바르지 않습니다.', 401)
    }
    this.attempts.delete(key)
    const token = this.signAccessToken(now)
    res.setHeader('Set-Cookie', serialize(APK_ACCESS_COOKIE, token, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== 'false',
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(APK_SESSION_TTL_MS / 1000),
    }))
    return { ok: true }
  }

  lock(res: Response) {
    res.setHeader('Set-Cookie', serialize(APK_ACCESS_COOKIE, '', {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== 'false',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    }))
    return { ok: true }
  }

  async ensureFolder() {
    if (this.folderEnsured) return
    await this.s3.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: this.prefix,
      Body: '',
      ContentLength: 0,
      ContentType: 'application/x-directory',
    }))
    this.folderEnsured = true
  }

  async list(): Promise<ApkListResponse> {
    const prefix = this.prefix
    const files: ApkFile[] = []
    let continuationToken: string | undefined
    let totalObjects = 0
    do {
      const response = await this.s3.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }))
      const contents = response.Contents ?? []
      totalObjects += contents.length
      for (const item of contents) {
        const key = item.Key
        if (!key || !key.startsWith(prefix)) continue
        const name = key.slice(prefix.length)
        if (!name || name.includes('/') || !/\.apk$/i.test(name)) continue
        files.push({
          name,
          key,
          size: Number(item.Size ?? 0),
          updatedAt: (item.LastModified ?? new Date(0)).toISOString(),
        })
      }
      continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined
    } while (continuationToken)

    if (totalObjects === 0) await this.ensureFolder()
    else this.folderEnsured = true

    files.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.name.localeCompare(b.name))
    return { folder: prefix, files }
  }

  async upload(file: Express.Multer.File | undefined, requestedName: string | undefined, req: Request): Promise<ApkFile> {
    try {
      if (!file) throw new ApiError('VALIDATION', '업로드할 APK 파일을 선택해 주세요.')
      if (file.size <= 0) throw new ApiError('INVALID_FILE', '빈 파일은 업로드할 수 없습니다.')
      if (file.size > APK_MAX_SIZE) throw new ApiError('FILE_TOO_LARGE', 'APK는 500MiB까지 업로드할 수 있습니다.', 413)
      const name = resolveUploadApkFilename(file.originalname, requestedName)
      if (!(await hasZipMagic(file.path))) {
        throw new ApiError('INVALID_FILE', '유효한 APK 파일이 아닙니다.')
      }
      if (req.aborted || req.res?.destroyed) throw new ApiError('UPLOAD_CANCELLED', '업로드가 취소되었습니다.', 499)

      await this.ensureFolder()
      const key = `${this.prefix}${name}`
      const controller = new AbortController()
      const abort = () => { if (!req.res?.writableEnded) controller.abort() }
      req.res?.once('close', abort)
      try {
        await this.s3.send(new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: createReadStream(file.path),
          ContentLength: file.size,
          ContentType: APK_CONTENT_TYPE,
        }), { abortSignal: controller.signal })
      } finally {
        req.res?.removeListener('close', abort)
      }
      if (req.aborted || req.res?.destroyed) throw new ApiError('UPLOAD_CANCELLED', '업로드가 취소되었습니다.', 499)
      return { name, key, size: file.size, updatedAt: new Date().toISOString() }
    } finally {
      if (file?.path) await fs.unlink(file.path).catch(() => {})
    }
  }

  async download(rawName: string, req: Request, res: Response) {
    const name = validateApkFilename(rawName)
    const key = `${this.prefix}${name}`
    let size = 0
    try {
      const head = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))
      size = Number(head.ContentLength ?? 0)
    } catch (error) {
      if (isS3NotFound(error)) throw new ApiError('NOT_FOUND', 'APK 파일을 찾을 수 없습니다.', 404)
      throw error
    }

    let range: string | undefined
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      if (!match || (!match[1] && !match[2]) || size <= 0) {
        res.setHeader('Content-Range', `bytes */${size}`)
        res.status(416).end()
        return
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
      let end = match[1] && match[2] ? Number(match[2]) : size - 1
      end = Math.min(end, size - 1)
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
        res.setHeader('Content-Range', `bytes */${size}`)
        res.status(416).end()
        return
      }
      range = `bytes=${start}-${end}`
    }

    const stored = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: range }))
    const asciiFallback = name.replace(/[^A-Za-z0-9._-]/g, '_') || 'app.apk'
    res.status(range ? 206 : 200)
    res.setHeader('Content-Type', APK_CONTENT_TYPE)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Disposition', `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(name)}`)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (stored.ContentLength !== undefined) res.setHeader('Content-Length', stored.ContentLength)
    if (stored.ContentRange) res.setHeader('Content-Range', stored.ContentRange)
    const stream = stored.Body as Readable
    res.once('close', () => stream.destroy())
    stream.once('error', () => { if (!res.headersSent) res.status(502); res.end() })
    stream.pipe(res)
  }

  async remove(rawName: string) {
    const name = validateApkFilename(rawName)
    const key = `${this.prefix}${name}`
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))
    } catch (error) {
      if (isS3NotFound(error)) throw new ApiError('NOT_FOUND', 'APK 파일을 찾을 수 없습니다.', 404)
      throw error
    }
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
    return { ok: true }
  }
}
