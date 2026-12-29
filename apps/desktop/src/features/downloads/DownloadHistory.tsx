import { FolderOpen, Link2, RefreshCw, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { ClassificationDetails } from '@/features/classification/ClassificationDetails'
import { api, errorMessage } from '@/shared/api/client'
import type {
  Download,
  DownloaderConnections,
  DownloadTask,
  DownloadHistory as History,
  Media,
} from '@/shared/api/generated'
import { localizedError, type TranslationKey } from '@/shared/i18n'
import { MdBadge, MdBanner, MdButton, MdCard, MdDialog, MdSelect, MdSpinner } from '@/shared/material'
import { displayPath } from '@/shared/path'
import './download-history.css'

type Props = {
  history: History
  downloads: Download[]
  connections: DownloaderConnections['instances']
  locale: string
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
  refresh: () => void
  library: () => void
  organize: (selection: { download: Download; media: Media | null; downloaderId: string }) => void
}
type Binding = { task: DownloadTask; downloads?: Download[]; failure?: unknown }

const reviewStates = ['error', 'missing', 'unmatched', 'uncertain', 'outside_category', 'connection_changed']
const review = (task: DownloadTask) => reviewStates.includes(task.state)
const active = (task: DownloadTask) => !['failed', 'retired'].includes(task.state)
const pageSize = 50

export function DownloadHistory({ history, downloads, connections, locale, t, refresh, library, organize }: Props) {
  const heading = useId()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const [failure, setFailure] = useState<unknown>(null)
  const [notice, setNotice] = useState<'downloadChecked' | 'downloadRetryAllowed'>()
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [binding, setBinding] = useState<Binding | null>(null)
  const [hash, setHash] = useState('')
  const rows = history.tasks.filter((task) => filter === 'all' || (filter === 'review' ? review(task) : active(task)))
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(pages, page)
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const date = (value: string) => new Date(value).toLocaleString(locale)
  const error = failure ? errorMessage(failure) : ''
  const bindingError = binding?.failure ? errorMessage(binding.failure) : error
  const bindingOpen = !!binding

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFailure(null)
    setNotice(undefined)
    try {
      await action()
    } catch (error) {
      setFailure(error)
    } finally {
      inFlight.current = false
      setBusy(false)
      refresh()
    }
  }

  function listDownloads(task: DownloadTask) {
    return connections.length || task.downloader_id
      ? api({ type: 'downloads_on', args: { downloader_id: task.downloader_id ?? 'legacy' } })
      : Promise.resolve(downloads)
  }

  function closeBinding() {
    setFailure(null)
    setBinding(null)
  }

  async function openBinding(task: DownloadTask) {
    const opened = { task }
    setFailure(null)
    setNotice(undefined)
    setHash('')
    setBinding(opened)
    try {
      const downloads = await listDownloads(task)
      setBinding((current) => (current === opened ? { task, downloads } : current))
    } catch (failure) {
      setBinding((current) => (current === opened ? { task, failure } : current))
    }
  }

  return (
    <section className="download-history" aria-labelledby={heading}>
      <div className="section-heading">
        <h2 id={heading}>{t('downloadHistory')}</h2>
        <MdButton
          variant="outlined"
          type="button"
          disabled={busy}
          icon={busy ? <MdSpinner aria-label={t('working')} /> : <RefreshCw size={16} />}
          onClick={() =>
            void run(async () => {
              if ((await api({ type: 'reconcile_downloads' })).checked) setNotice('downloadChecked')
            })
          }
        >
          {t('reconcileDownloads')}
        </MdButton>
      </div>
      {history.monitor?.successful_at && (
        <p className="download-observation">{t('downloadLastCheck', { date: date(history.monitor.successful_at) })}</p>
      )}
      {history.monitor?.error_code && (
        <MdBanner tone="warning" title={t('downloadMonitorFailed')}>
          <p>{localizedError(history.monitor.error_code, t('actionFailed'))}</p>
        </MdBanner>
      )}
      {error && !binding && <MdBanner tone="error">{error}</MdBanner>}
      {notice && <MdBanner tone="success">{t(notice)}</MdBanner>}
      <MdSelect
        containerClassName="download-history-filter"
        label={t('downloadFilter')}
        value={filter}
        onValueChange={(value) => {
          setFilter(value)
          setPage(1)
        }}
      >
        <option value="all">{t('downloadAll')}</option>
        <option value="review">{t('downloadReview')}</option>
        <option value="active">{t('downloadActive')}</option>
      </MdSelect>
      {visible.length ? (
        <MdCard variant="outlined" padding="none" className="download-history-list">
          {visible.map((item) => (
            <article key={item.id} className="download-history-row">
              <div className="download-history-info">
                <strong>{item.release_title}</strong>
                <span>
                  {item.downloader_id
                    ? (connections.find(({ config }) => config.id === item.downloader_id)?.config.name ??
                      t('downloaderUnavailable'))
                    : t('downloaderLegacy')}
                </span>
                {item.media && (
                  <span>
                    {item.media.title} · {item.media.year}
                  </span>
                )}
                <span>
                  {date(item.created_at)} · {Math.round(item.progress * 100)}%
                </span>
                <span>
                  {item.last_seen_at
                    ? t('downloadObserved', { date: date(item.last_seen_at) })
                    : t('downloadNeverObserved')}
                </span>
                {item.error_code && (
                  <span className="download-history-error">
                    {localizedError(item.error_code, t('downloadReviewHint'))}
                  </span>
                )}
                <ClassificationDetails snapshot={item.classification} t={t} />
                {item.requested_directory && (
                  <span>
                    {t('downloadRequestedDirectory')} · <code>{displayPath(item.requested_directory)}</code>
                  </span>
                )}
                {item.torrent_hash && <code className="download-history-hash">{item.torrent_hash}</code>}
                {item.library_item_ids.length > 0 && (
                  <span>{t('downloadOrganized', { count: item.library_item_ids.length })}</span>
                )}
              </div>
              <MdBadge
                variant="tonal"
                tone={review(item) ? 'warning' : item.state === 'completed' ? 'success' : 'primary'}
              >
                {t(`downloadTask_${item.state}`)}
              </MdBadge>
              <div className="download-history-actions">
                {item.state === 'completed' && (
                  <MdButton
                    variant="tonal"
                    icon={<FolderOpen size={16} />}
                    aria-haspopup="dialog"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const download = (await listDownloads(item)).find(
                          (download) => download.hash === item.torrent_hash,
                        )
                        if (download)
                          organize({ download, media: item.media, downloaderId: item.downloader_id ?? 'legacy' })
                      })
                    }
                  >
                    {t('organize')}
                  </MdButton>
                )}
                {active(item) &&
                  !item.error_code?.startsWith('download_remov') &&
                  (review(item) || ['awaiting', 'untracked'].includes(item.state)) && (
                    <MdButton
                      variant="outlined"
                      icon={<Link2 size={16} />}
                      disabled={busy}
                      onClick={() => void openBinding(item)}
                    >
                      {t('bindDownload')}
                    </MdButton>
                  )}
                {active(item) && (review(item) || item.state === 'untracked') && (
                  <MdButton
                    variant="text"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(t('downloadRetryPrompt'))) return
                      void run(async () => {
                        await api({ type: 'allow_download_retry', args: { task_id: item.id, confirmed_absent: true } })
                        setNotice('downloadRetryAllowed')
                      })
                    }}
                  >
                    {t('allowRetry')}
                  </MdButton>
                )}
                {item.library_item_ids.length > 0 && (
                  <MdButton variant="text" onClick={library}>
                    {t('downloadOpenLibrary')}
                  </MdButton>
                )}
                <MdButton
                  variant="text"
                  icon={<Trash2 size={16} />}
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(t('downloadHistoryRemoveConfirm', { title: item.release_title }))) return
                    void run(async () => {
                      await api({ type: 'remove_download_history', args: { task_id: item.id, confirmed: true } })
                    })
                  }}
                >
                  {t('downloadHistoryRemove')}
                </MdButton>
              </div>
            </article>
          ))}
        </MdCard>
      ) : (
        <p className="download-observation">{t('noDownloadHistory')}</p>
      )}
      {pages > 1 && (
        <div className="download-history-actions">
          <MdButton variant="outlined" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
            {t('previousPage')}
          </MdButton>
          <span>{t('libraryPage', { page: currentPage, pages })}</span>
          <MdButton variant="outlined" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>
            {t('nextPage')}
          </MdButton>
        </div>
      )}
      <MdDialog
        open={bindingOpen}
        onClose={() => {
          if (!inFlight.current) closeBinding()
        }}
        title={t('bindDownloadTitle')}
        closeLabel={t('close')}
        size="sm"
        actions={
          <>
            <MdButton variant="text" disabled={busy} onClick={closeBinding}>
              {t('cancel')}
            </MdButton>
            <MdButton
              variant="filled"
              disabled={busy || !hash}
              onClick={() => {
                if (!binding) return
                void run(async () => {
                  await api({ type: 'bind_download', args: { task_id: binding.task.id, hash } })
                  closeBinding()
                })
              }}
            >
              {t('confirmTorrent')}
            </MdButton>
          </>
        }
      >
        {binding && (
          <div className="download-binding">
            <strong>{binding.task.release_title}</strong>
            <MdSelect
              label={t('bindTorrent')}
              hint={t('bindDownloadHint')}
              disabled={!binding.downloads?.length || busy}
              value={hash}
              onValueChange={setHash}
            >
              <option disabled value="">
                {t('bindTorrent')}
              </option>
              {binding.downloads?.map(({ name, hash }) => (
                <option key={hash} value={hash}>
                  {name} · {hash}
                </option>
              ))}
            </MdSelect>
            {binding.downloads?.length === 0 && <span>{t('noBindingTorrents')}</span>}
            {!binding.downloads && !binding.failure && <MdSpinner aria-label={t('loading')} />}
            {bindingError && <MdBanner tone="error">{bindingError}</MdBanner>}
          </div>
        )}
      </MdDialog>
    </section>
  )
}
