import { RotateCw } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { Download, DownloadRemovalPage, DownloadRemovalPreview } from '@/shared/api/generated'
import { localizedError, type TranslationKey } from '@/shared/i18n'
import { MdBadge, MdBanner, MdButton, MdDialog, MdSpinner } from '@/shared/material'
import { blankConsent, RemovalOptions } from './RemovalOptions'
import './download-removal.css'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
export type RemovalCandidate = { download: Download; downloaderId: string; routed: boolean }
const tones = { removing: 'primary', review: 'warning', removed: 'success', failed: 'error' } as const
const discard = (id: string) => api({ type: 'discard_download_removal', args: { preview_id: id } }).catch(() => {})

export function DownloadRemoval({
  revision,
  candidate,
  dismiss,
  busyChange,
  refresh,
  locale,
  t,
}: {
  revision: number
  candidate: RemovalCandidate | null
  dismiss: () => void
  busyChange: (busy: boolean) => void
  refresh: () => void
  locale: string
  t: Translate
}) {
  const heading = useId()
  const [history, setHistory] = useState<DownloadRemovalPage>({ items: [], page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<unknown>()
  const [checking, setChecking] = useState<string>()
  const historyRequest = useRef(0)
  const historyPage = useRef(1)
  const checkInFlight = useRef(false)
  const mounted = useRef(false)
  const pages = Math.max(1, Math.ceil(history.total / 20))

  const load = useCallback(async (page = historyPage.current) => {
    const request = ++historyRequest.current
    setLoading(true)
    setFailure(undefined)
    try {
      const result = await api({ type: 'download_removals', args: { page } })
      if (request === historyRequest.current) {
        historyPage.current = result.page ?? 1
        setHistory({ items: result.items ?? [], page: historyPage.current, total: result.total ?? 0 })
      }
    } catch (error) {
      if (request === historyRequest.current) setFailure(error)
    } finally {
      if (request === historyRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      historyRequest.current++
    }
  }, [])

  useEffect(() => {
    void load()
  }, [revision, load])

  async function check(id: string) {
    if (checkInFlight.current || candidate) return
    checkInFlight.current = true
    busyChange(true)
    setChecking(id)
    setFailure(undefined)
    try {
      await api({ type: 'check_download_removal', args: { id } })
      if (!mounted.current) return
      await load()
      if (mounted.current) refresh()
    } catch (error) {
      if (mounted.current) setFailure(error)
    } finally {
      checkInFlight.current = false
      if (mounted.current) {
        busyChange(false)
        setChecking(undefined)
      }
    }
  }

  return (
    <section className="removal-history" aria-labelledby={heading}>
      <div className="removal-heading">
        <h2 id={heading}>{t('downloadRemovalHistory')}</h2>
        <MdButton variant="text" icon={<RotateCw size={16} />} disabled={loading} onClick={() => void load()}>
          {t('refresh')}
        </MdButton>
      </div>
      {!!failure && <MdBanner tone="error">{errorMessage(failure)}</MdBanner>}
      {loading && <MdSpinner aria-label={t('loading')} />}
      {history.items.length > 0 ? (
        <ul className="removal-records">
          {history.items.map((item) => (
            <li key={item.id} className="removal-record">
              <div className="removal-record-summary">
                <h3>{item.download.name}</h3>
                <p>
                  {t(item.delete_files ? 'downloadRemovalDeleteRequested' : 'downloadRemovalKeepFiles')} ·{' '}
                  <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(locale)}</time>
                </p>
                <code>{item.download.hash}</code>
                {item.error_code && <p>{localizedError(item.error_code, t('errorServiceResponse'))}</p>}
              </div>
              <div className="removal-record-actions">
                <MdBadge tone={tones[item.state]} variant="tonal">
                  {t(`downloadRemovalState_${item.state}`)}
                </MdBadge>
                {(item.state === 'removing' || item.state === 'review') && (
                  <MdButton
                    variant="outlined"
                    icon={checking === item.id ? <MdSpinner aria-label={t('working')} /> : <RotateCw size={16} />}
                    disabled={!!checking || !!candidate}
                    onClick={() => void check(item.id)}
                  >
                    {t('downloadRemovalCheck')}
                  </MdButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !loading && !failure && <p className="removal-empty">{t('downloadRemovalEmpty')}</p>
      )}
      {pages > 1 && (
        <div className="removal-pages">
          <MdButton
            variant="outlined"
            disabled={loading || history.page <= 1}
            onClick={() => void load(history.page - 1)}
          >
            {t('previousPage')}
          </MdButton>
          <span>{t('browsePage', { page: history.page, pages })}</span>
          <MdButton
            variant="outlined"
            disabled={loading || history.page >= pages}
            onClick={() => void load(history.page + 1)}
          >
            {t('nextPage')}
          </MdButton>
        </div>
      )}
      <RemovalDialog
        candidate={candidate}
        dismiss={dismiss}
        busyChange={busyChange}
        t={t}
        onSubmitted={async (success) => {
          await load(1)
          if (success && mounted.current) refresh()
        }}
      />
    </section>
  )
}

function RemovalDialog({
  candidate,
  dismiss,
  busyChange,
  t,
  onSubmitted,
}: {
  candidate: RemovalCandidate | null
  dismiss: () => void
  busyChange: (busy: boolean) => void
  t: Translate
  onSubmitted: (success: boolean) => Promise<void>
}) {
  const [preview, setPreview] = useState<DownloadRemovalPreview>()
  const [failure, setFailure] = useState<unknown>()
  const [attempt, setAttempt] = useState(0)
  const [reading, setReading] = useState(false)
  const [writing, setWriting] = useState(false)
  const [consent, setConsent] = useState(blankConsent)
  const writeInFlight = useRef(false)
  const consumed = useRef<string | undefined>(undefined)
  const mounted = useRef(false)
  const download = preview?.download ?? candidate?.download
  const busy = reading || writing

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    setPreview(undefined)
    setConsent(blankConsent)
    setFailure(undefined)
    if (!candidate) return
    const {
      download: { hash },
      routed,
      downloaderId,
    } = candidate
    let closed = false
    let received: string | undefined
    setReading(true)
    busyChange(true)
    const request = routed
      ? api({ type: 'preview_download_removal_on', args: { hash, downloader_id: downloaderId } })
      : api({ type: 'preview_download_removal', args: { hash } })
    void request
      .then(
        (result) => {
          received = result.id
          if (closed) void discard(result.id)
          else setPreview(result)
        },
        (error: unknown) => {
          if (!closed) setFailure(error)
        },
      )
      .finally(() => {
        if (!closed) {
          setReading(false)
          busyChange(false)
        }
      })
    return () => {
      closed = true
      if (received && consumed.current !== received) void discard(received)
    }
  }, [candidate, attempt, busyChange])

  async function submit() {
    if (!preview || failure || !consent.torrent || (consent.deleteFiles && !consent.files) || writeInFlight.current)
      return
    writeInFlight.current = true
    setWriting(true)
    busyChange(true)
    try {
      await api({
        type: 'confirm_download_removal',
        args: {
          preview_id: preview.id,
          delete_files: consent.deleteFiles,
          confirmed: consent.torrent,
          confirmed_files: consent.files,
        },
      })
      consumed.current = preview.id
      if (!mounted.current) return
      dismiss()
      await onSubmitted(true)
    } catch (error) {
      if (mounted.current) {
        setFailure(error)
        await onSubmitted(false)
      }
    } finally {
      writeInFlight.current = false
      if (mounted.current) {
        setWriting(false)
        busyChange(false)
      }
    }
  }

  function close() {
    if (!busy && !writeInFlight.current) dismiss()
  }

  return (
    <MdDialog
      open={!!candidate}
      onClose={close}
      title={t('downloadRemovalTitle')}
      closeLabel={t('close')}
      className="removal-dialog"
      actions={
        <>
          <MdButton variant="text" disabled={busy} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton
            variant="filled"
            disabled={busy || !preview || !!failure || !consent.torrent || (consent.deleteFiles && !consent.files)}
            onClick={() => void submit()}
          >
            {t(consent.deleteFiles ? 'downloadRemovalSubmitFiles' : 'downloadRemovalSubmit')}
          </MdButton>
        </>
      }
    >
      <div className="removal-content">
        {download && (
          <div className="removal-subject">
            <h3>{download.name}</h3>
            <code>{download.hash}</code>
          </div>
        )}
        {busy && <MdSpinner aria-label={t('working')} />}
        {!!failure && (
          <>
            <MdBanner tone="error">{errorMessage(failure)}</MdBanner>
            <div>
              <MdButton
                variant="text"
                icon={<RotateCw size={16} />}
                disabled={busy}
                onClick={() => setAttempt((number) => number + 1)}
              >
                {t('downloadRemovalReload')}
              </MdButton>
            </div>
          </>
        )}
        {preview && (
          <RemovalOptions
            consent={consent}
            update={setConsent}
            busy={busy}
            deleteSupported={preview.delete_files_supported}
            local={!!preview.local_source_path}
            confirmation={t('downloadRemovalConfirm', { name: preview.download.name })}
            t={t}
          >
            <dl className="removal-paths">
              <dt>{t('downloadRemovalPath')}</dt>
              <dd>
                <code>{preview.download.content_path || t('downloadRemovalUnknownPath')}</code>
              </dd>
              {consent.deleteFiles && preview.local_source_path && (
                <>
                  <dt>{t('downloadRemovalLocalPath')}</dt>
                  <dd>
                    <code>{preview.local_source_path}</code>
                  </dd>
                </>
              )}
            </dl>
          </RemovalOptions>
        )}
      </div>
    </MdDialog>
  )
}
