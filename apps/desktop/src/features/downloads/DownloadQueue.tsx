import { ArrowRight, FileText, FolderOpen, Pause, Play, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { Download, DownloadQueueAction } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdIconButton,
  MdProgressBar,
  MdSelect,
} from '@/shared/material'
import './queue.css'

type Control = 'resume' | 'pause' | 'recheck'
type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
export type QueueRow = {
  download: Download
  selected: boolean
  status: string
  size: string
  speed: string
  canOrganize: boolean
  busy: boolean
  queueBusy: boolean
}
export type QueueView = {
  rows: QueueRow[]
  selected: number
  priority: boolean
  batchControlBusy: boolean
  batchRemovalBusy: boolean
  filesBusy: boolean
  settingsBusy: boolean
  removeBusy: boolean
  batchResult: { succeeded: number; failures: { hash: string; name: string; message: string }[] } | null
}
type Actions = {
  search: () => void
  selectAll: (selected: boolean) => void
  select: (download: Download, selected: boolean) => void
  batch: (action: Control) => void
  batchRemove: () => void
  control: (download: Download, action: Control) => void
  priority: (download: Download, action: DownloadQueueAction) => void
  files: (download: Download) => void
  settings: (download: Download) => void
  remove: (download: Download) => void
  organize: (download: Download) => void
}

const order = {
  top: 'downloadQueueTop',
  up: 'downloadQueueUp',
  down: 'downloadQueueDown',
  bottom: 'downloadQueueBottom',
} as const satisfies Record<DownloadQueueAction, TranslationKey>

export function DownloadQueue({ view, actions, t }: { view: QueueView; actions: Actions; t: Translate }) {
  return (
    <div className="download-queue">
      {view.batchResult && (
        <div className="download-batch-feedback">
          <MdBanner tone={view.batchResult.failures.length ? 'info' : 'success'}>
            {t('downloadBatchResult', {
              succeeded: view.batchResult.succeeded,
              failed: view.batchResult.failures.length,
            })}
          </MdBanner>
          {view.batchResult.failures.length > 0 && (
            <MdBanner tone="error" title={t('downloadBatchFailures')}>
              <ul className="download-batch-failures">
                {view.batchResult.failures.map(({ hash, name, message }) => (
                  <li key={hash}>
                    <strong>{name}</strong>
                    <div>{message}</div>
                  </li>
                ))}
              </ul>
            </MdBanner>
          )}
        </div>
      )}
      {!view.rows.length ? (
        <MdCard variant="outlined" className="download-empty">
          <EmptyIllustration
            kind="downloads"
            title={t('noDownloads')}
            action={
              <MdButton variant="filled" trailingIcon icon={<ArrowRight size={16} />} onClick={actions.search}>
                {t('searchAction')}
              </MdButton>
            }
          />
        </MdCard>
      ) : (
        <>
          <div className="download-batch-bar">
            <MdCheckbox
              aria-label={t('downloadSelectAll')}
              label={t('downloadSelectionCount', { count: view.selected })}
              checked={view.selected === view.rows.length}
              indeterminate={view.selected > 0 && view.selected < view.rows.length}
              onChange={(checked) => actions.selectAll(checked)}
            />
            <div className="download-batch-actions">
              <MdButton
                variant="tonal"
                icon={<Play size={16} />}
                disabled={!view.selected || view.batchControlBusy}
                onClick={() => actions.batch('resume')}
              >
                {t('downloadBatchResume')}
              </MdButton>
              <MdButton
                variant="tonal"
                icon={<Pause size={16} />}
                disabled={!view.selected || view.batchControlBusy}
                onClick={() => actions.batch('pause')}
              >
                {t('downloadBatchPause')}
              </MdButton>
              <MdButton
                variant="tonal"
                icon={<ShieldCheck size={16} />}
                disabled={!view.selected || view.selected > 100 || view.batchControlBusy}
                onClick={() => actions.batch('recheck')}
              >
                {t('downloadBatchRecheck')}
              </MdButton>
              <MdButton
                variant="outlined"
                icon={<Trash2 size={16} />}
                disabled={!view.selected || view.batchRemovalBusy}
                aria-haspopup="dialog"
                onClick={actions.batchRemove}
              >
                {t('downloadBatchRemove')}
              </MdButton>
            </div>
          </div>
          <MdCard variant="outlined" padding="none" className="download-list">
            <table aria-label={t('downloads')}>
              <thead>
                <tr>
                  <th className="queue-check" />
                  <th>{t('name')}</th>
                  <th className="queue-state">{t('state')}</th>
                  <th className="queue-progress-header">{t('progress')}</th>
                  <th className="queue-speed">{t('speed')}</th>
                  <th className="queue-action-header" />
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => {
                  const item = row.download
                  const { name } = item
                  const state = item.state.toLowerCase()
                  const paused = state.includes('stop') || state.includes('pause')
                  const progress = Math.min(1, Math.max(0, item.progress))
                  const action = paused ? 'resume' : 'pause'
                  return (
                    <tr key={item.hash} className="download-card">
                      <td className="queue-check">
                        <MdCheckbox
                          checked={row.selected}
                          aria-label={t('downloadSelectItem', { name })}
                          onChange={(checked) => actions.select(item, checked)}
                        />
                      </td>
                      <td>
                        <div className="queue-name">
                          <strong>{name}</strong>
                          <span>{row.size}</span>
                        </div>
                      </td>
                      <td>
                        <MdBadge variant="tonal" tone={paused ? 'warning' : row.canOrganize ? 'success' : 'primary'}>
                          {row.status}
                        </MdBadge>
                      </td>
                      <td>
                        <div className="queue-progress">
                          <MdProgressBar value={Math.round(progress * 100)} max={100} />
                          <span>{(progress * 100).toFixed(1)}%</span>
                        </div>
                      </td>
                      <td className="queue-speed">{row.speed}/s</td>
                      <td>
                        <div className="queue-actions">
                          {view.priority && (
                            <MdSelect
                              containerClassName="queue-order-select"
                              aria-label={t('downloadQueueOrder', { name })}
                              value=""
                              disabled={row.queueBusy}
                              onValueChange={(value) => {
                                if (Object.hasOwn(order, value)) actions.priority(item, value as DownloadQueueAction)
                              }}
                            >
                              <option value="">{t('downloadQueueAction')}</option>
                              {Object.entries(order).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {t(label)}
                                </option>
                              ))}
                            </MdSelect>
                          )}
                          <MdIconButton
                            variant="standard"
                            icon={paused ? <Play size={16} /> : <Pause size={16} />}
                            disabled={row.busy}
                            aria-label={t(action)}
                            title={t(action)}
                            onClick={() => actions.control(item, action)}
                          />
                          <MdIconButton
                            variant="standard"
                            icon={<ShieldCheck size={16} />}
                            disabled={row.busy || state.startsWith('checking')}
                            aria-label={t('downloadRecheck', { name })}
                            title={t('downloadRecheck', { name })}
                            onClick={() => actions.control(item, 'recheck')}
                          />
                          <MdIconButton
                            variant="standard"
                            icon={<FileText size={16} />}
                            aria-haspopup="dialog"
                            disabled={view.filesBusy}
                            aria-label={t('torrentFilesButton', { name })}
                            title={t('torrentFilesButton', { name })}
                            onClick={() => actions.files(item)}
                          />
                          <MdIconButton
                            variant="standard"
                            icon={<SlidersHorizontal size={16} />}
                            aria-haspopup="dialog"
                            disabled={view.settingsBusy}
                            aria-label={t('torrentSettingsButton', { name })}
                            title={t('torrentSettingsButton', { name })}
                            onClick={() => actions.settings(item)}
                          />
                          <MdIconButton
                            variant="standard"
                            icon={<Trash2 size={16} />}
                            aria-haspopup="dialog"
                            disabled={view.removeBusy}
                            aria-label={t('removeDownload', { name })}
                            title={t('removeDownload', { name })}
                            onClick={() => actions.remove(item)}
                          />
                          {row.canOrganize && (
                            <MdButton
                              variant="tonal"
                              aria-haspopup="dialog"
                              icon={<FolderOpen size={16} />}
                              onClick={() => actions.organize(item)}
                            >
                              {t('organize')}
                            </MdButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </MdCard>
        </>
      )}
    </div>
  )
}
