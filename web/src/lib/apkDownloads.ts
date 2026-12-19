import { API_BASE_PATH, CONTRACT_REVISION, type ApkFile } from "../generated/contracts"
import { FEATURE_IDS } from "../generated/feature-policy"
import { ApiError, call, operationPath } from "./api"
import { capabilityHeaders, requireHttpFeature } from "./features"

export const apkDownloadsFeature = FEATURE_IDS.AppApkDownloads
export const APK_MAX_BYTES = 500 * 1024 * 1024

export const unlockApkDownloads = (password: string) =>
  call("unlockApkDownloads", { body: { password } })

export const lockApkDownloads = () =>
  call("lockApkDownloads")

export const listApkDownloads = (signal?: AbortSignal) =>
  call("listApkDownloads", { signal })

export const deleteApkDownload = (name: string) =>
  call("deleteApkDownload", { params: { name } })

export function apkDownloadUrl(name: string) {
  return `${API_BASE_PATH}${operationPath("downloadApkFile", { name }, { platform: "web", contractRevision: String(CONTRACT_REVISION) })}`
}

export function validateApkUploadFile(file: File): string {
  if (!/\.apk$/i.test(file.name)) return "APK(.apk) 파일만 업로드할 수 있어요."
  if (file.size <= 0) return "빈 파일은 업로드할 수 없어요."
  if (file.size > APK_MAX_BYTES) return "APK는 500MiB까지 업로드할 수 있어요."
  return ""
}

export function formatApkSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function formatApkDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export function apkVariantLabel(name: string): string | null {
  if (/bookpad/i.test(name)) return "북패드용"
  if (/^think-meet\.apk$/i.test(name)) return "일반 Android"
  return null
}

export function uploadApkFile(
  file: File,
  options: { name?: string; onProgress?: (percent: number) => void } = {},
): { promise: Promise<ApkFile>; abort: () => void } {
  const gate = new AbortController()
  let xhr: XMLHttpRequest | null = null
  let cancelled = false

  const abort = () => {
    cancelled = true
    gate.abort()
    xhr?.abort()
  }

  const promise = (async () => {
    await requireHttpFeature("POST", "/apks", gate.signal)
    if (cancelled) throw new ApiError(499, "UPLOAD_CANCELLED", "업로드를 취소했어요.")

    return await new Promise<ApkFile>((resolve, reject) => {
      const request = new XMLHttpRequest()
      xhr = request
      request.open("POST", `${API_BASE_PATH}${operationPath("uploadApkDownload")}`)
      request.withCredentials = true
      for (const [header, value] of Object.entries(capabilityHeaders())) {
        request.setRequestHeader(header, value)
      }
      request.upload.onprogress = event => {
        if (event.lengthComputable && event.total > 0) {
          options.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)))
        }
      }
      request.onload = () => {
        if (request.status >= 200 && request.status < 300) {
          options.onProgress?.(100)
          try {
            resolve(JSON.parse(request.responseText) as ApkFile)
          } catch {
            reject(new ApiError(request.status, "REQUEST_FAILED", "업로드 결과를 확인하지 못했어요."))
          }
          return
        }
        const data = (() => {
          try { return JSON.parse(request.responseText) as { code?: string; message?: string | string[] } }
          catch { return {} }
        })()
        reject(new ApiError(
          request.status,
          data.code || `HTTP_${request.status}`,
          Array.isArray(data.message) ? data.message.join(" ") : data.message || "APK 업로드에 실패했어요.",
        ))
      }
      request.onerror = () => reject(new ApiError(0, "NETWORK_ERROR", "업로드 중 연결이 끊어졌어요."))
      request.onabort = () => reject(new ApiError(499, "UPLOAD_CANCELLED", "업로드를 취소했어요."))

      const form = new FormData()
      form.append("file", file)
      if (options.name?.trim()) form.append("name", options.name.trim())
      request.send(form)
    })
  })()

  return { promise, abort }
}
