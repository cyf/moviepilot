import { RefreshCw } from 'lucide-react'
import type { MusicServerRecordingPresence } from '@/shared/api/generated'
import { MdBadge, MdBanner, MdButton, MdCard } from '@/shared/material'
import { MusicFeedback, type TranslateMusic } from './DetailControls'
import './music-status.css'

type StatusProps = {
  heading: string
  busy: boolean
  error: string
  available: boolean
  refresh: () => void
  t: TranslateMusic
}

export function RecordingServerStatus({
  heading,
  busy,
  error,
  available,
  refresh,
  result,
  state,
  date,
  reason,
  t,
}: StatusProps & {
  result: MusicServerRecordingPresence | null
  state: string
  date: (value: string) => string
  reason: (code: string) => string
}) {
  return (
    <section className="music-status-section music-recording-server" aria-label={heading} aria-busy={busy}>
      <div className="music-status-header">
        <h3>{heading}</h3>
        <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={busy || !available} onClick={refresh}>
          {t('musicServerPresenceRefresh')}
        </MdButton>
      </div>
      <MusicFeedback loading={busy} error={error} retry={refresh} t={t} />
      {result && !busy && (
        <>
          <MdBanner tone={result.current ? 'info' : 'warning'}>{state}</MdBanner>
          {!!result.sources.length && (
            <div style={{ display: 'grid', gap: 10 }}>
              {result.sources.map((source) => (
                <MdCard variant="outlined" padding="sm" key={source.server_id}>
                  <article className="music-status-row" data-server-id={source.server_id}>
                    <header className="music-status-header">
                      <div>
                        <h4>{source.name}</h4>
                        <p className="helper">{source.kind}</p>
                      </div>
                      <MdBadge tone={source.current ? 'neutral' : 'warning'}>
                        {t(
                          source.current
                            ? 'musicServerRecordingPresenceCurrent'
                            : 'musicServerRecordingPresenceNeedsSync',
                        )}
                      </MdBadge>
                    </header>
                    {source.error_code && <p className="music-status-warning">{reason(source.error_code)}</p>}
                    {source.synced_at && (
                      <p className="helper">{t('musicServerPresenceSavedAt', { date: date(source.synced_at) })}</p>
                    )}
                    {!!source.tracks.length && (
                      <ul>
                        {source.tracks.map((track) => (
                          <li key={`${track.library_id}:${track.item_id}`}>
                            <strong>{track.title}</strong>
                            <p className="helper">
                              {[...track.artists, track.recording_id].filter(Boolean).join(' · ')}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    {source.current && !source.tracks.length && (
                      <p className="helper">{t('musicServerRecordingPresenceNoMatch')}</p>
                    )}
                  </article>
                </MdCard>
              ))}
            </div>
          )}
          {!result.sources.length && <p className="helper">{t('musicServerPresenceNone')}</p>}
          <p className="helper">{t('musicServerPresenceChecked', { date: date(result.checked_at) })}</p>
        </>
      )}
    </section>
  )
}

export function BatchServerStatus({
  heading,
  busy,
  error,
  available,
  refresh,
  counts,
  rows,
  checked,
  t,
}: StatusProps & {
  counts: { label: string; value: number }[]
  rows: {
    id: string
    title: string
    subtitle: string
    state: string
    status: string
    exact: boolean
    sources: string
  }[]
  checked: string
}) {
  if (!rows.length) return null
  return (
    <section className="music-status-section" aria-label={heading} aria-busy={busy}>
      <div className="music-status-header">
        <h3>{heading}</h3>
        <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={busy || !available} onClick={refresh}>
          {t('musicServerBatchRefresh')}
        </MdButton>
      </div>
      <MusicFeedback loading={busy} error={error} retry={refresh} t={t} />
      {!!counts.length && (
        <dl className="music-status-counts">
          {counts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div style={{ display: 'grid', gap: 10 }}>
        {rows.map(({ id, title, subtitle, state, status, exact, sources }) => (
          <MdCard variant="outlined" padding="sm" key={id}>
            <article className="music-status-row" data-batch-target-id={id} data-batch-state={state}>
              <div className="music-status-header">
                <div>
                  <h4>{title}</h4>
                  {subtitle && <p className="helper">{subtitle}</p>}
                </div>
                <MdBadge tone={state === 'available' ? 'success' : state === 'stale' ? 'warning' : 'neutral'}>
                  {status}
                </MdBadge>
              </div>
              <p className="helper">
                {sources}
                {exact && ` · ${t('musicServerBatchExact')}`}
              </p>
            </article>
          </MdCard>
        ))}
      </div>
      {checked && <p className="helper">{checked}</p>}
    </section>
  )
}
