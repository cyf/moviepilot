import { Clapperboard, Film, Music2, RefreshCw, Tv } from 'lucide-react'
import { useState } from 'react'
import { useDesktopSnapshot } from '@/app/use-desktop-snapshot'
import { api, desktop } from '@/shared/api/client'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdCard, MdProgressBar, MdSpinner } from '@/shared/material'
import './media-statistics.css'

const categories = [
  { kind: 'movies', label: 'serverStatisticMovies', icon: Film },
  { kind: 'shows', label: 'serverStatisticShows', icon: Tv },
  { kind: 'episodes', label: 'serverStatisticEpisodes', icon: Clapperboard },
  { kind: 'music', label: 'serverStatisticMusic', icon: Music2 },
] as const

async function readStatistics() {
  const result = await api({ type: 'server_media_counts', args: { server_id: null } }).catch(() => null)
  return result?.totals && result.monthly && Array.isArray(result.week) ? result : null
}

export function MediaStatisticsCard({
  revision,
  locale,
  t,
  history,
}: {
  revision: string
  locale: string
  t: (key: TranslationKey, values?: Record<string, string>) => string
  history: (day: string) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const data = useDesktopSnapshot(readStatistics, { revision: `${revision}:${attempt}` })
  if (!desktop) return null

  const number = new Intl.NumberFormat(locale)
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  const largestDay = Math.max(1, ...(data?.week.map(({ count }) => count) ?? []))

  return (
    <MdCard variant="elevated" padding="lg" className="dashboard-section media-statistics">
      <header className="media-statistics-header">
        <h2>{t('serverMediaStatistics')}</h2>
        {data === null && (
          <MdButton variant="text" icon={<RefreshCw size={15} />} onClick={() => setAttempt((value) => value + 1)}>
            {t('browseRetry')}
          </MdButton>
        )}
      </header>
      {data === undefined && (
        <div role="status" className="media-statistics-loading">
          <MdSpinner aria-label={t('loading')} />
          <span>{t('loading')}</span>
        </div>
      )}
      {data === null && (
        <MdBanner tone="error">
          <span role="status">{t('serverStatisticFailed')}</span>
        </MdBanner>
      )}
      {data && (
        <>
          <dl className="system-counters media-statistics-bento">
            {categories.map(({ kind, label, icon: Icon }) => (
              <div key={kind} className="media-statistics-tile">
                <div className="media-statistics-tile-head">
                  <span className="media-statistics-tile-icon" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <dt>{t(label)}</dt>
                </div>
                <dd className="media-statistics-tile-value">
                  {data.totals[kind] == null ? t('serverStatisticUnavailable') : number.format(data.totals[kind])}
                </dd>
                <dd className="helper media-statistics-tile-sub">
                  {t('serverStatisticMonthly', { count: number.format(data.monthly[kind] ?? 0) })}
                </dd>
              </div>
            ))}
          </dl>
          <section className="organization-week" aria-label={t('serverStatisticWeek')}>
            <h3>{t('serverStatisticWeek')}</h3>
            <ol>
              {data.week.map(({ count, date }) => (
                <li key={date}>
                  {count ? (
                    <MdButton
                      variant="text"
                      aria-label={t('organizationHistoryForDay', { day: date })}
                      onClick={() => history(date)}
                    >
                      {number.format(count)}
                    </MdButton>
                  ) : (
                    <span className="media-statistics-zero">{number.format(count)}</span>
                  )}
                  <MdProgressBar value={count} max={largestDay} />
                  <time dateTime={date}>{weekday.format(new Date(`${date}T12:00:00`))}</time>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </MdCard>
  )
}
