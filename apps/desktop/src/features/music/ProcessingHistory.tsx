import { Play, RefreshCw } from 'lucide-react'
import type { MusicProcessingPage, MusicProcessingSettings, MusicProcessingTask } from '@/shared/api/generated'
import { EmptyIllustration, MdBadge, MdBanner, MdButton, MdCard } from '@/shared/material'
import { MusicPagination, type TranslateMusic } from './DetailControls'
import './processing-settings.css'

export function ProcessingHistory({
  history,
  settings,
  errors,
  accepted,
  loading,
  busy,
  enabled,
  refresh,
  run,
  openSettings,
  inspect,
  loadPage,
  taskError,
  date,
  t,
}: {
  history: MusicProcessingPage | null
  settings: MusicProcessingSettings | null
  errors: string[]
  accepted: boolean
  loading: boolean
  busy: boolean
  enabled: boolean
  refresh: () => void
  run: () => void
  openSettings: () => void
  inspect: (task: MusicProcessingTask) => void
  loadPage: (page: number) => void
  taskError: (code: string) => string
  date: (value: string) => string
  t: TranslateMusic
}) {
  if (!history && !settings && !errors.length) return null
  const title = t('musicProcessingHistory')
  return (
    <section className="processing-history music-processing-panel" aria-label={title}>
      <div className="recognition-heading">
        <h2>{title}</h2>
        <div className="recognition-actions">
          <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={busy || loading} onClick={refresh}>
            {t('musicProcessingReload')}
          </MdButton>
          <MdButton variant="filled" icon={<Play size={16} />} disabled={busy || !enabled || !history} onClick={run}>
            {t('musicProcessingRun')}
          </MdButton>
        </div>
      </div>
      {settings && !settings.policy.enabled && (
        <MdBanner
          tone="info"
          actions={
            <MdButton variant="text" onClick={openSettings}>
              {t('musicProcessingSettings')}
            </MdButton>
          }
        >
          {t('musicProcessingDisabled')}
        </MdBanner>
      )}
      {errors.map((error) => (
        <MdBanner key={error} tone="error">
          {error}
        </MdBanner>
      ))}
      {accepted && <MdBanner tone="success">{t('musicProcessingRunAccepted')}</MdBanner>}
      {!!history?.items.length && (
        <div style={{ display: 'grid', gap: 10 }}>
          {history.items.map((task) => (
            <MdCard variant="outlined" padding="sm" key={task.task_id}>
              <article className="recognition-row music-processing-row">
                <div>
                  <h3>{task.title}</h3>
                  <p className="helper">
                    {t(`musicProcessingPhase_${task.phase}`)} · {date(task.updated_at)}
                  </p>
                  {task.error_code && <p className="helper">{taskError(task.error_code)}</p>}
                </div>
                <div className="recognition-actions">
                  <MdBadge tone={task.state === 'review' ? 'warning' : 'neutral'}>
                    {t(`musicProcessingState_${task.state}`)}
                  </MdBadge>
                  <MdButton variant="tonal" disabled={busy} onClick={() => inspect(task)}>
                    {t('musicProcessingInspect')}
                  </MdButton>
                </div>
              </article>
            </MdCard>
          ))}
        </div>
      )}
      {history && !history.items.length && <EmptyIllustration kind="music" title={t('musicProcessingEmpty')} />}
      {history && (
        <MusicPagination
          page={history.page}
          pages={history.pages}
          label={title}
          disabled={busy || loading}
          change={loadPage}
          t={t}
        />
      )}
    </section>
  )
}
