import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react"
import { BrandMark } from "../components/BrandSymbol"
import { Chip, Confirm, Icon } from "../components/ui"
import type { ApkFile } from "../generated/contracts"
import { designContent } from "../generated/design-content"
import { ApiError } from "../lib/api"
import { FeatureUnavailableError } from "../lib/features"
import { useFeature } from "../lib/useFeature"
import {
  apkDownloadsFeature,
  apkDownloadUrl,
  apkVariantLabel,
  deleteApkDownload,
  formatApkDate,
  formatApkSize,
  listApkDownloads,
  lockApkDownloads,
  unlockApkDownloads,
  uploadApkFile,
  validateApkUploadFile,
} from "../lib/apkDownloads"
import { APP_VERSION_LABEL } from "../lib/appVersion"
import "../downloads.css"

type AccessState = "checking" | "locked" | "unlocked" | "unavailable"

const PRESET_NAMES = ["think-meet.apk", "think-meet-bookpad.apk"] as const

export function ApkDownloads() {
  const featureEnabled = useFeature(apkDownloadsFeature)
  const [access, setAccess] = useState<AccessState>("checking")
  const [password, setPassword] = useState("")
  const [unlocking, setUnlocking] = useState(false)
  const [authError, setAuthError] = useState("")

  const [folder, setFolder] = useState("apks/")
  const [files, setFiles] = useState<ApkFile[]>([])
  const [loadingList, setLoadingList] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [targetName, setTargetName] = useState("")
  const [dragging, setDragging] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ApkFile | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const abortUploadRef = useRef<(() => void) | null>(null)

  const fetchList = useCallback(async (signal?: AbortSignal) => {
    setLoadingList(true)
    setError("")
    try {
      const result = await listApkDownloads(signal)
      if (signal?.aborted) return
      setFolder(result.folder)
      setFiles(result.files)
      setAccess("unlocked")
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) return
      if (err instanceof ApiError && err.status === 401) {
        setAccess("locked")
        return
      }
      if (err instanceof FeatureUnavailableError) {
        setError(err.message)
        setAccess("unavailable")
        return
      }
      setError(err instanceof Error ? err.message : "APK 목록을 불러오지 못했어요.")
      setAccess(current => (current === "checking" ? "locked" : current))
    } finally {
      if (!signal?.aborted) setLoadingList(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void fetchList(controller.signal)
    return () => {
      controller.abort()
      abortUploadRef.current?.()
    }
  }, [fetchList])

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault()
    if (unlocking || !password) return
    setUnlocking(true)
    setAuthError("")
    setError("")
    try {
      await unlockApkDownloads(password)
      setPassword("")
      await fetchList()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "비밀번호를 확인하지 못했어요.")
    } finally {
      setUnlocking(false)
    }
  }

  const handleLock = async () => {
    abortUploadRef.current?.()
    setError("")
    setNotice("")
    setSelectedFile(null)
    setTargetName("")
    try {
      await lockApkDownloads()
    } catch {
      // Lock UI even if server cookie already expired.
    }
    setFiles([])
    setAccess("locked")
  }

  const pickFile = (file: File | undefined) => {
    if (!file) return
    const validation = validateApkUploadFile(file)
    if (validation) {
      setError(validation)
      setNotice("")
      return
    }
    setError("")
    setNotice("")
    setSelectedFile(file)
    setTargetName(file.name)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (uploadProgress !== null) return
    pickFile(event.dataTransfer.files?.[0])
  }

  const handleUpload = async () => {
    if (!selectedFile || uploadProgress !== null) return
    const validation = validateApkUploadFile(selectedFile)
    if (validation) {
      setError(validation)
      return
    }
    setError("")
    setNotice("")
    setUploadProgress(0)
    const { promise, abort } = uploadApkFile(selectedFile, {
      name: targetName.trim() || selectedFile.name,
      onProgress: setUploadProgress,
    })
    abortUploadRef.current = abort
    try {
      const uploaded = await promise
      setSelectedFile(null)
      setTargetName("")
      if (fileInputRef.current) fileInputRef.current.value = ""
      setNotice(`"${uploaded.name}" 파일이 S3(${folder})에 업로드되었어요.`)
      await fetchList()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAccess("locked")
        setAuthError("접근 인증이 만료되었어요. 비밀번호를 다시 입력해 주세요.")
        return
      }
      if (err instanceof ApiError && err.code === "UPLOAD_CANCELLED") {
        setNotice("업로드를 취소했어요.")
      } else {
        setError(err instanceof Error ? err.message : "APK를 업로드하지 못했어요.")
      }
    } finally {
      abortUploadRef.current = null
      setUploadProgress(null)
    }
  }

  const handleDelete = async () => {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    setError("")
    setNotice("")
    try {
      await deleteApkDownload(pendingDelete.name)
      const deletedName = pendingDelete.name
      setPendingDelete(null)
      setFiles(current => current.filter(item => item.name !== deletedName))
      setNotice(`"${deletedName}" 파일을 삭제했어요.`)
    } catch (err) {
      setPendingDelete(null)
      if (err instanceof ApiError && err.status === 401) {
        setAccess("locked")
        setAuthError("접근 인증이 만료되었어요. 비밀번호를 다시 입력해 주세요.")
      } else {
        setError(err instanceof Error ? err.message : "APK 파일을 삭제하지 못했어요.")
      }
    } finally {
      setDeleting(false)
    }
  }

  if (access === "checking") {
    return (
      <main className="apk-page apk-gate-page">
        <section className="apk-gate-card">
          <div className="apk-brand-row">
            <BrandMark size={38} />
            <strong>{designContent.brandName}</strong>
            <Chip tone="accent">APK</Chip>
          </div>
          <p className="apk-muted">접근 상태를 확인하고 있어요…</p>
        </section>
      </main>
    )
  }

  if (access === "unavailable" || (access === "unlocked" && !featureEnabled)) {
    return (
      <main className="apk-page apk-gate-page">
        <section className="apk-gate-card">
          <div className="apk-brand-row">
            <BrandMark size={38} />
            <strong>{designContent.brandName}</strong>
            <Chip tone="accent">APK</Chip>
          </div>
          <h1>APK 다운로드 페이지</h1>
          <p className="service-error" role="alert">
            <Icon name="alert" size={17} />
            {error || "현재 서버에서 APK 다운로드 페이지를 사용할 수 없어요."}
          </p>
        </section>
      </main>
    )
  }

  if (access === "locked") {
    return (
      <main className="apk-page apk-gate-page">
        <section className="apk-gate-card" aria-label="APK 다운로드 비밀번호 입력">
          <div className="apk-brand-row">
            <BrandMark size={40} />
            <strong>{designContent.brandName}</strong>
            <Chip tone="accent">APK 다운로드</Chip>
          </div>
          <h1>APK 다운로드 페이지</h1>
          <p className="apk-muted">
            비밀번호를 입력하면 S3에 저장된 Android APK를 내려받거나 직접 업로드할 수 있어요.
          </p>
          <form className="apk-gate-form" onSubmit={event => void handleUnlock(event)}>
            <label className="field">
              <span>비밀번호</span>
              <input
                name="apk-password"
                type="password"
                autoComplete="current-password"
                placeholder="비밀번호를 입력해 주세요"
                value={password}
                onChange={event => { setPassword(event.target.value); setAuthError("") }}
                disabled={unlocking}
                required
                autoFocus
              />
            </label>
            {(authError || error) && (
              <p className="service-error" role="alert">
                <Icon name="alert" size={17} />
                {authError || error}
              </p>
            )}
            <button className="primary full" type="submit" disabled={unlocking || !password}>
              <Icon name="lock" size={18} />
              {unlocking ? "확인 중…" : "입장하기"}
            </button>
          </form>
          <p className="app-version">{APP_VERSION_LABEL}</p>
        </section>
      </main>
    )
  }

  return (
    <main className="apk-page">
      <div className="apk-shell">
        <header className="apk-header">
          <div className="apk-header-title">
            <BrandMark size={38} />
            <div>
              <div className="apk-title-line">
                <h1>APK 다운로드</h1>
                <Chip tone="accent">S3 · {folder}</Chip>
              </div>
              <p className="apk-muted">S3 저장소에서 Android APK를 내려받거나 새 APK 파일을 직접 업로드하세요.</p>
            </div>
          </div>
          <div className="apk-header-actions">
            <button
              type="button"
              className="apk-secondary-btn"
              disabled={loadingList || uploadProgress !== null}
              onClick={() => void fetchList()}
            >
              {loadingList ? "불러오는 중…" : "새로고침"}
            </button>
            <button
              type="button"
              className="apk-secondary-btn"
              onClick={() => void handleLock()}
            >
              <Icon name="lock" size={16} />
              잠금
            </button>
          </div>
        </header>

        {notice && <p className="apk-notice" role="status"><Icon name="check" size={17} />{notice}</p>}
        {error && <p className="service-error" role="alert"><Icon name="alert" size={17} />{error}</p>}

        <section className="apk-card" aria-label="APK 직접 업로드">
          <div className="apk-card-head">
            <div>
              <h2>APK 업로드</h2>
              <p className="apk-muted">같은 이름의 파일이 있으면 최신 파일로 교체됩니다. (최대 500MiB)</p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".apk,application/vnd.android.package-archive"
            className="apk-hidden-input"
            aria-label="APK 파일 선택"
            onChange={event => pickFile(event.target.files?.[0])}
          />

          <div
            className={`apk-dropzone${dragging ? " is-dragging" : ""}${selectedFile ? " has-file" : ""}`}
            onDragOver={event => { event.preventDefault(); if (uploadProgress === null) setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <div className="apk-dropzone-icon">
              <Icon name="folder" size={26} />
            </div>
            {selectedFile ? (
              <div className="apk-selected-summary">
                <strong>{selectedFile.name}</strong>
                <span>{formatApkSize(selectedFile.size)}</span>
              </div>
            ) : (
              <div className="apk-selected-summary">
                <strong>APK 파일을 여기에 끌어다 놓거나 선택해 주세요</strong>
                <span>.apk 파일만 업로드할 수 있어요</span>
              </div>
            )}
            <button
              type="button"
              className="apk-secondary-btn"
              disabled={uploadProgress !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="plus" size={17} />
              {selectedFile ? "다른 파일 선택" : "APK 파일 선택"}
            </button>
          </div>

          {selectedFile && (
            <div className="apk-upload-controls">
              <label className="apk-name-field">
                <span>S3 저장 파일명</span>
                <input
                  type="text"
                  value={targetName}
                  maxLength={180}
                  disabled={uploadProgress !== null}
                  onChange={event => setTargetName(event.target.value)}
                  placeholder="think-meet.apk"
                />
              </label>
              <div className="apk-preset-row">
                <span className="apk-preset-label">자주 쓰는 이름:</span>
                {PRESET_NAMES.map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className={`apk-preset-btn${targetName === preset ? " is-active" : ""}`}
                    disabled={uploadProgress !== null}
                    onClick={() => setTargetName(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {uploadProgress !== null && (
                <div className="apk-progress" role="progressbar" aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="apk-progress-bar">
                    <span style={{ width: `${uploadProgress}%` }} />
                  </div>
                  <small>업로드 중… {uploadProgress}%</small>
                </div>
              )}
              <div className="apk-upload-actions">
                {uploadProgress !== null ? (
                  <button type="button" className="apk-danger-btn" onClick={() => abortUploadRef.current?.()}>
                    업로드 취소
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="apk-secondary-btn"
                      onClick={() => {
                        setSelectedFile(null)
                        setTargetName("")
                        if (fileInputRef.current) fileInputRef.current.value = ""
                      }}
                    >
                      선택 해제
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={!targetName.trim()}
                      onClick={() => void handleUpload()}
                    >
                      S3에 업로드
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="apk-card" aria-label="저장된 APK 목록">
          <div className="apk-card-head">
            <div>
              <h2>저장된 APK 목록</h2>
              <p className="apk-muted">
                {loadingList ? "목록을 불러오는 중이에요…" : `총 ${files.length}개의 APK가 S3 ${folder} 폴더에 있어요.`}
              </p>
            </div>
          </div>

          {!loadingList && files.length === 0 ? (
            <div className="apk-empty">
              <Icon name="phone" size={28} />
              <strong>저장된 APK 파일이 아직 없어요</strong>
              <p>위 업로드 영역에서 Android APK 파일을 올려 주세요.</p>
            </div>
          ) : (
            <ul className="apk-list">
              {files.map(item => {
                const variant = apkVariantLabel(item.name)
                return (
                  <li className="apk-item" key={item.key}>
                    <div className="apk-item-info">
                      <span className="apk-item-icon" aria-hidden="true">
                        <Icon name="file" size={22} />
                      </span>
                      <div className="apk-item-meta">
                        <div className="apk-item-name-row">
                          <strong>{item.name}</strong>
                          {variant && <Chip>{variant}</Chip>}
                        </div>
                        <small>{formatApkSize(item.size)} · {formatApkDate(item.updatedAt)}</small>
                      </div>
                    </div>
                    <div className="apk-item-actions">
                      <a
                        className="apk-download-btn"
                        href={apkDownloadUrl(item.name)}
                        download={item.name}
                      >
                        다운로드
                      </a>
                      <button
                        type="button"
                        className="apk-icon-delete"
                        aria-label={`${item.name} 삭제`}
                        onClick={() => setPendingDelete(item)}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <footer className="apk-footer">
          <p>Android 기기에서는 다운로드 후 '출처를 알 수 없는 앱 설치'를 허용해 설치해 주세요.</p>
          <p className="app-version">{APP_VERSION_LABEL}</p>
        </footer>
      </div>

      {pendingDelete && (
        <Confirm
          icon="trash"
          title="APK 파일을 삭제할까요?"
          copy={`"${pendingDelete.name}" 파일을 S3(${folder})에서 삭제합니다.`}
          cancelText="취소"
          confirmText={deleting ? "삭제 중…" : "삭제"}
          cancel={() => { if (!deleting) setPendingDelete(null) }}
          confirm={() => void handleDelete()}
        />
      )}
    </main>
  )
}
