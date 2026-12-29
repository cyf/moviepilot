import { ArrowDown, ArrowUp, Pause, Play, RefreshCw, Settings, Trash2, X } from 'lucide-react'
import type { TranslateEpisodes } from '@/features/discovery/EpisodeOrder'
import { errorMessage } from '@/shared/api/client'
import type { Job, Subscription, SubscriptionProgress } from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdIconButton,
  MdProgressBar,
  PosterArtwork,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import './subscription-rows.css'

export type SubscriptionRow = {
  sub: Subscription
  searchJob?: Job
  searchDetail?: string
  currentProgress?: SubscriptionProgress
  canArchive: boolean
}

const episodeNumbers = (values: number[]) => values.map((value) => `E${String(value).padStart(2, '0')}`).join(', ')
const subscriptionDragType = 'application/x-moviepilot-subscription'

function Progress({ progress, locale, t }: { progress: SubscriptionProgress; locale: string; t: TranslateEpisodes }) {
  const available = t('subscriptionAvailable', { count: progress.available })
  return (
    <section className="subscription-progress" aria-label={t('subscriptionProgress')}>
      <div className="subscription-progress-summary">
        <MdBadge tone={progress.state === 'complete' ? 'success' : progress.state === 'review' ? 'warning' : 'primary'}>
          {t(`subscriptionProgress_${progress.state}`)}
        </MdBadge>
        <p>
          {progress.total === null ? t('subscriptionUnknownTotal') : t('subscriptionTotal', { count: progress.total })}
          {' · '}
          {t('subscriptionAcquired', { count: progress.acquired })}
          {' · '}
          {available}
        </p>
      </div>
      {!!progress.total && <MdProgressBar value={progress.available} max={progress.total} aria-label={available} />}
      <details>
        <summary>{t('subscriptionProgress')}</summary>
        <p>{t('subscriptionProgressHint')}</p>
        {progress.missing_episodes.length > 0 && (
          <p>{t('subscriptionMissing', { episodes: episodeNumbers(progress.missing_episodes) })}</p>
        )}
        {progress.upcoming_episodes.length > 0 && (
          <p>{t('subscriptionUpcoming', { episodes: episodeNumbers(progress.upcoming_episodes) })}</p>
        )}
        {progress.upgrade_episodes.length > 0 && (
          <p>{t('subscriptionUpgrades', { episodes: episodeNumbers(progress.upgrade_episodes) })}</p>
        )}
        {progress.metadata?.refreshed_at && (
          <p>
            {t('subscriptionMetadataChecked', {
              date: new Date(progress.metadata.refreshed_at).toLocaleString(locale),
            })}
          </p>
        )}
      </details>
      {progress.error_code && (
        <MdBanner tone="error">{errorMessage({ code: progress.error_code, message: progress.error_code })}</MdBanner>
      )}
    </section>
  )
}

export type SubscriptionAction =
  'files' | 'activity' | 'cancelSearch' | 'search' | 'archive' | 'metadata' | 'toggle' | 'edit' | 'remove'

export function SubscriptionRows({
  rows,
  filtered,
  systemInterval,
  locale,
  busy,
  running,
  mutating,
  t,
  stateLabel,
  perform,
  selection,
  move,
}: {
  rows: SubscriptionRow[]
  filtered: boolean
  systemInterval: number
  locale: string
  busy: boolean
  running: boolean
  mutating: boolean
  t: TranslateEpisodes
  stateLabel: (state: string) => string
  perform: (action: SubscriptionAction, subscription: Subscription) => void
  selection?: { ids: ReadonlySet<string>; full: boolean; change: (id: string, checked: boolean) => void }
  move?: (from: number, to: number) => void
}) {
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  if (!rows.length) {
    return (
      <div className="subscription-list-empty">
        <EmptyIllustration kind="subscriptions" title={t(filtered ? 'noResults' : 'noSubscriptions')} />
      </div>
    )
  }
  return (
    <div className="subscription-list">
      {rows.map(({ sub, searchJob, searchDetail, currentProgress, canArchive }, index) => {
        const activeSearch = searchJob?.state === 'queued' || searchJob?.state === 'running'
        const group = sub.media.episode_group
        const identity = [
          sub.media.year,
          t(sub.media.kind === 'tv' ? 'tv' : 'movies'),
          sub.season === null ? null : t(group ? 'episodeOrderSeason' : 'seasonNumber', { season: sub.season }),
        ]
          .filter(Boolean)
          .join(' · ')
        const interval =
          sub.interval_minutes == null
            ? t('subscriptionScheduleInherited', { hours: systemInterval })
            : `${sub.interval_minutes} ${t('minutesShort')}`
        const qualityRules = [
          sub.quality.allow_upgrades
            ? t(sub.quality.full_season_upgrades ? 'fullSeasonUpgrades' : 'qualityUpgrades')
            : null,
          sub.completion_policy && sub.completion_policy !== 'keep_watching'
            ? t(`subscriptionCompletion_${sub.completion_policy}`)
            : null,
        ].filter(Boolean)
        const draggable = !!move && !busy && !mutating
        return (
          <MdCard variant="outlined" padding="md" className="subscription-card" key={sub.id}>
            <article
              draggable={draggable}
              onDragStart={(event) => {
                if (!draggable) return
                event.dataTransfer.setData(subscriptionDragType, sub.id)
                event.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(event) => {
                if (!draggable || !event.dataTransfer.types.includes(subscriptionDragType)) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                if (!draggable || !event.dataTransfer.types.includes(subscriptionDragType)) return
                event.preventDefault()
                const id = event.dataTransfer.getData(subscriptionDragType)
                const from = rows.findIndex(({ sub }) => sub.id === id)
                if (from !== index) move?.(from, index)
              }}
            >
              <div className="subscription-identity">
                {selection && (
                  <MdCheckbox
                    aria-label={t('subscriptionSelectTitle', { title: sub.media.title })}
                    checked={selection.ids.has(sub.id)}
                    disabled={busy || mutating || (selection.full && !selection.ids.has(sub.id))}
                    onChange={(checked) => selection.change(sub.id, checked)}
                  />
                )}
                <div style={{ width: 68, flexShrink: 0 }}>
                  <PosterArtwork
                    src={sub.media.poster ?? sub.media.backdrop}
                    title={sub.media.title}
                    kind={sub.media.kind === 'tv' ? 'tv' : 'movie'}
                  />
                </div>
                <div className="subscription-copy">
                  <div className="subscription-heading">
                    <h2>{sub.media.title}</h2>
                    <MdBadge tone={sub.enabled ? 'primary' : 'neutral'}>
                      {t(sub.enabled ? 'watching' : 'disabled')}
                    </MdBadge>
                    {sub.season !== null && (
                      <MdBadge tone="secondary">
                        {t(group ? 'episodeOrderSeason' : 'seasonNumber', { season: sub.season })}
                      </MdBadge>
                    )}
                  </div>
                  <p>{identity}</p>
                  {sub.media.kind === 'tv' && (
                    <p>{group ? t('episodeOrderGroup', { group }) : t('episodeOrderAired')}</p>
                  )}
                  <p>
                    {interval} · {t(`source_${sub.source}`)}
                  </p>
                  {(!!sub.quality.min_resolution || !!sub.quality.max_resolution) && (
                    <p>
                      {t('resolution')}
                      {': '}
                      {sub.quality.min_resolution || t('any')}–{sub.quality.max_resolution || t('any')}
                    </p>
                  )}
                  {qualityRules.length > 0 && <p>{qualityRules.join(' · ')}</p>}
                  {sub.download_directory && (
                    <p>
                      {t('downloadRequestedDirectory')}
                      {': '}
                      {displayPath(sub.download_directory)}
                    </p>
                  )}
                  <p>
                    {t('subscriptionSearchLastStart')}
                    {': '}
                    {sub.last_run ? date(sub.last_run) : t('never')}
                  </p>
                  {searchJob?.subscription_search && (
                    <div className="subscription-search-status" role="status">
                      <p>
                        {stateLabel(searchJob.state)} ·{' '}
                        {t(`subscriptionSearch_${searchJob.subscription_search.trigger}`)}
                      </p>
                      {searchDetail && <p>{searchDetail}</p>}
                    </div>
                  )}
                  {currentProgress && <Progress progress={currentProgress} locale={locale} t={t} />}
                </div>
              </div>
              <div className="subscription-row-buttons">
                {move && (
                  <>
                    <MdIconButton
                      icon={<ArrowUp size={16} />}
                      aria-label={t('subscriptionMoveUp', { title: sub.media.title })}
                      disabled={!index || busy || mutating}
                      onClick={() => move(index, index - 1)}
                    />
                    <MdIconButton
                      icon={<ArrowDown size={16} />}
                      aria-label={t('subscriptionMoveDown', { title: sub.media.title })}
                      disabled={index === rows.length - 1 || busy || mutating}
                      onClick={() => move(index, index + 1)}
                    />
                  </>
                )}
                {activeSearch ? (
                  <MdButton
                    type="button"
                    variant="outlined"
                    icon={<X size={16} />}
                    disabled={busy}
                    onClick={() => perform('cancelSearch', sub)}
                  >
                    {t('cancelJob')}
                  </MdButton>
                ) : (
                  <MdButton
                    type="button"
                    variant="tonal"
                    icon={<Play size={16} />}
                    disabled={busy || mutating || !sub.enabled || sub.source === 'rss'}
                    onClick={() => perform('search', sub)}
                  >
                    {t('subscriptionSearchNow')}
                  </MdButton>
                )}
                <MdButton type="button" variant="text" onClick={() => perform('files', sub)}>
                  {t('subscriptionFiles')}
                </MdButton>
                <MdButton type="button" variant="text" onClick={() => perform('activity', sub)}>
                  {t('subscriptionActivity')}
                </MdButton>
                <MdButton
                  type="button"
                  variant="text"
                  disabled={busy || running || mutating || !canArchive}
                  onClick={() => perform('archive', sub)}
                >
                  {t('subscriptionArchive')}
                </MdButton>
                {sub.episode_policy === 'metadata' && (
                  <MdButton
                    type="button"
                    variant="text"
                    icon={<RefreshCw size={16} />}
                    disabled={busy || running || mutating}
                    onClick={() => perform('metadata', sub)}
                  >
                    {t('subscriptionRefreshMetadata')}
                  </MdButton>
                )}
                <MdIconButton
                  variant="tonal"
                  icon={sub.enabled ? <Pause size={16} /> : <Play size={16} />}
                  aria-label={t(sub.enabled ? 'pause' : 'resume')}
                  disabled={busy || mutating}
                  onClick={() => perform('toggle', sub)}
                />
                <MdIconButton
                  variant="tonal"
                  icon={<Settings size={16} />}
                  aria-label={t('settings')}
                  disabled={busy || mutating}
                  onClick={() => perform('edit', sub)}
                />
                <MdIconButton
                  variant="standard"
                  icon={<Trash2 size={16} />}
                  aria-label={t('remove')}
                  disabled={busy || mutating}
                  onClick={() => perform('remove', sub)}
                />
              </div>
            </article>
          </MdCard>
        )
      })}
    </div>
  )
}
