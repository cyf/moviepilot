import { ChevronLeft, ChevronRight, RefreshCw, Search, Settings, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TranslateEpisodes } from '@/features/discovery/EpisodeOrder'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type {
  Job,
  Media,
  Subscription,
  SubscriptionCalendarEvent,
  SubscriptionCalendarPage,
  SubscriptionCalendarRequest,
} from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdIconButton,
  MdSelect,
  PosterArtwork,
} from '@/shared/material'
import { SubscriptionLoading } from './SubscriptionDialog'
import './subscription-calendar.css'
import './subscription-rows.css'

const utc = (value: string) => new Date(`${value}T00:00:00Z`)
const iso = (value: Date) => value.toISOString().slice(0, 10)
const today = () => iso(new Date())

function CalendarEvent({
  event,
  dateLabel,
  locale,
  t,
  details,
  search,
  edit,
}: {
  event: SubscriptionCalendarEvent
  dateLabel: (date: string) => string
  locale: string
  t: TranslateEpisodes
  details: (media: Media) => void
  search: (media: Media) => void
  edit: (id: string) => void
}) {
  const { media, availability } = event
  return (
    <MdCard variant="outlined" padding="md" className="calendar-event subscription-record">
      <article>
        <div className="subscription-identity">
          <div style={{ width: 64, flexShrink: 0 }}>
            <PosterArtwork
              src={media.poster ?? media.backdrop}
              title={media.title}
              kind={media.kind === 'tv' ? 'tv' : 'movie'}
            />
          </div>
          <div className="subscription-copy">
            <p>
              {dateLabel(event.date)}
              {event.runtime_minutes ? ` · ${t('calendarRuntime', { count: event.runtime_minutes })}` : ''}
            </p>
            <h3>
              <MdButton className="calendar-title" type="button" variant="text" onClick={() => details(media)}>
                {media.title}
              </MdButton>
            </h3>
            <p>
              {event.season === null
                ? t('movies')
                : t(media.episode_group ? 'episodeOrderSeason' : 'seasonNumber', { season: event.season })}
              {!event.enabled && ` · ${t('disabled')}`}
            </p>
            {media.episode_group && <p>{t('episodeOrderGroup', { group: media.episode_group })}</p>}
            {!!event.episodes.length && (
              <ul className="calendar-episodes">
                {event.episodes.map((episode) => (
                  <li key={`${episode.season}:${episode.episode}`}>
                    E{String(episode.episode).padStart(2, '0')}
                    {episode.title && ` · ${episode.title}`}
                  </li>
                ))}
              </ul>
            )}
            <div className="calendar-availability">
              <MdBadge tone={availability === 'available' ? 'success' : 'primary'}>
                {t(`calendarLibrary_${availability}`)}
              </MdBadge>
              {availability !== 'unknown' && (
                <p>
                  {t('calendarAcquired', { count: event.acquired })} ·{' '}
                  {t('calendarAvailable', { count: event.available })}
                </p>
              )}
              {!!event.upgrades && <p>{t('calendarUpgrades', { count: event.upgrades })}</p>}
              {event.needs_review && <MdBadge tone="warning">{t('calendarReview')}</MdBadge>}
              {event.stale && <MdBadge tone="warning">{t('calendarStale')}</MdBadge>}
            </div>
            {event.snapshot_at && (
              <p>{t('calendarSnapshot', { date: new Date(event.snapshot_at).toLocaleString(locale) })}</p>
            )}
          </div>
        </div>
        <div className="subscription-row-buttons">
          <MdButton type="button" variant="outlined" onClick={() => details(media)}>
            {t('calendarDetails')}
          </MdButton>
          <MdButton type="button" variant="tonal" icon={<Search size={16} />} onClick={() => search(media)}>
            {t('calendarSearch')}
          </MdButton>
          <MdIconButton
            variant="standard"
            icon={<Settings size={16} />}
            aria-label={t('calendarEdit')}
            onClick={() => edit(event.subscription_id)}
          />
        </div>
      </article>
    </MdCard>
  )
}

export function Calendar({
  subscriptions,
  jobs,
  edit,
  details,
  search,
  refresh,
  locale,
  t,
}: {
  subscriptions: Subscription[]
  jobs: Job[]
  edit: (subscription: Subscription) => void
  details: (media: Media) => void
  search: (media: Media) => void
  refresh: () => void
  locale: string
  t: TranslateEpisodes
}) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const [view, setView] = useState<'month' | 'agenda'>('month')
  const [subscription, setSubscription] = useState('')
  const [kind, setKind] = useState('')
  const [includePaused, setIncludePaused] = useState(true)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(desktop)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [queryIssue, setQueryIssue] = useState<unknown>(null)
  const [actionIssue, setActionIssue] = useState<unknown>(null)
  const [results, setResults] = useState<{
    key: string
    summary: SubscriptionCalendarPage
    range: string
    agenda: SubscriptionCalendarPage
  }>()
  const [pendingJob, setPendingJob] = useState<Job>()
  const mounted = useRef(false)
  const inFlight = useRef(false)
  const first = `${month}-01`
  const last = iso(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)))
  const range = day ?? month
  const summaryKey = JSON.stringify([month, subscription, kind, includePaused])
  const relevantJobs = jobs.filter((job) => job.kind === 'subscription_calendar')
  const activeJob =
    relevantJobs.find((job) => job.state === 'running') ??
    (pendingJob?.state === 'running' && !relevantJobs.some((job) => job.id === pendingJob.id) ? pendingJob : null)
  const dataVersion = JSON.stringify([
    subscriptions,
    jobs.filter((job) => job.kind === 'subscription_calendar' || job.kind === 'subscription_metadata'),
  ])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!desktop) return
    let current = true
    setLoading(true)
    setQueryIssue(null)
    setActionIssue(null)
    const request = (start: string, end: string, index: number): SubscriptionCalendarRequest => ({
      start,
      end,
      page: index,
      subscription_id: subscription || null,
      media_kind: kind || null,
      include_paused: includePaused,
    })
    void Promise.all([
      api({ type: 'subscription_calendar', args: { request: request(first, last, day ? 1 : page) } }),
      day ? api({ type: 'subscription_calendar', args: { request: request(day, day, page) } }) : null,
    ])
      .then(
        ([summary, events]) => {
          if (current) setResults({ key: summaryKey, summary, range, agenda: events ?? summary })
        },
        (reason: unknown) => {
          if (current) setQueryIssue(reason)
        },
      )
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [first, last, day, page, subscription, kind, includePaused, reload, range, summaryKey, dataVersion, locale])

  function selectDay(value: string) {
    setMonth(value.slice(0, 7))
    setDay(value)
    setPage(1)
  }

  function navigate(delta: number) {
    const date = utc(first)
    date.setUTCMonth(date.getUTCMonth() + delta)
    setMonth(iso(date).slice(0, 7))
    setDay(null)
    setPage(1)
  }

  async function changeRefresh(cancel: boolean) {
    if (inFlight.current || (cancel ? !activeJob : !!activeJob)) return
    inFlight.current = true
    setBusy(true)
    setActionIssue(null)
    setQueryIssue(null)
    try {
      if (cancel && activeJob) {
        await api({ type: 'cancel_job', args: { id: activeJob.id } })
      } else {
        const job = await api({ type: 'refresh_subscription_calendar', args: { id: subscription || null } })
        if (mounted.current) setPendingJob(job)
      }
      refresh()
    } catch (reason) {
      if (mounted.current) setActionIssue(reason)
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const monthFormat = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' })
  const dateFormat = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  })
  const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  const monthLabel = (value: string) => monthFormat.format(utc(`${value}-01`))
  const dateLabel = (value: string) => dateFormat.format(utc(value))
  const weekdays = Array.from({ length: 7 }, (_, index) => weekdayFormat.format(new Date(Date.UTC(2024, 0, index + 1))))
  const days = new Map(results?.key === summaryKey ? results.summary.days.map((item) => [item.date, item]) : [])
  const offset = (utc(first).getUTCDay() + 6) % 7
  const cells = Array.from({ length: Math.ceil((offset + utc(last).getUTCDate()) / 7) * 7 }, (_, index) => {
    const date = utc(first)
    date.setUTCDate(index - offset + 1)
    return { date: iso(date), number: date.getUTCDate() }
  })
  const agenda = results?.agenda
  const issue = actionIssue ?? queryIssue
  return (
    <section className="subscription-calendar" aria-label={t('subscriptionCalendar')}>
      {!desktop && <MdBanner tone="info">{t('calendarPreview')}</MdBanner>}
      <div className="calendar-controls">
        <MdSelect
          label={t('calendarTitle')}
          value={subscription}
          onValueChange={(value) => {
            setSubscription(value)
            setPage(1)
          }}
        >
          <option value="">{t('calendarAllTitles')}</option>
          {subscriptions.map((sub) => {
            const group = sub.media.episode_group
            const label = [
              sub.media.title,
              group && t('episodeOrderGroup', { group }),
              sub.season === null ? null : t(group ? 'episodeOrderSeason' : 'seasonNumber', { season: sub.season }),
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <option key={sub.id} value={sub.id}>
                {label}
              </option>
            )
          })}
        </MdSelect>
        <MdSelect
          label={t('calendarKind')}
          value={kind}
          onValueChange={(value) => {
            setKind(value)
            setPage(1)
          }}
        >
          <option value="">{t('calendarAllKinds')}</option>
          <option value="movie">{t('movies')}</option>
          <option value="tv">{t('tv')}</option>
        </MdSelect>
        <MdCheckbox
          label={t('calendarPaused')}
          checked={includePaused}
          onChange={(checked) => {
            setIncludePaused(checked)
            setPage(1)
          }}
        />
        <div className="subscription-dialog-actions">
          <MdButton
            type="button"
            variant="outlined"
            disabled={!desktop || loading}
            onClick={() => setReload((value) => value + 1)}
          >
            {t('calendarReload')}
          </MdButton>
          <MdButton
            type="button"
            variant="filled"
            icon={<RefreshCw size={16} />}
            disabled={!desktop || busy || !!activeJob || !subscriptions.length}
            onClick={() => void changeRefresh(false)}
          >
            {t(activeJob ? 'calendarRefreshing' : 'calendarRefresh')}
          </MdButton>
          {activeJob && (
            <MdButton
              type="button"
              variant="outlined"
              icon={<X size={16} />}
              disabled={busy}
              onClick={() => void changeRefresh(true)}
            >
              {t('calendarCancel')}
            </MdButton>
          )}
        </div>
      </div>
      {desktop && <p className="calendar-summary">{t('calendarHint')}</p>}
      {issue != null && <MdBanner tone="error">{errorMessage(issue)}</MdBanner>}
      <div className="calendar-toolbar">
        <div className="calendar-month-controls">
          <MdIconButton
            icon={<ChevronLeft size={18} />}
            aria-label={t('calendarPrevious')}
            disabled={month === '1870-01'}
            onClick={() => navigate(-1)}
          />
          <h2>{monthLabel(month)}</h2>
          <MdIconButton
            icon={<ChevronRight size={18} />}
            aria-label={t('calendarNext')}
            disabled={month === '2200-12'}
            onClick={() => navigate(1)}
          />
          <MdButton type="button" variant="tonal" onClick={() => selectDay(today())}>
            {t('calendarToday')}
          </MdButton>
        </div>
        <fieldset className="calendar-view" aria-label={t('subscriptionCalendar')}>
          <MdButton
            type="button"
            variant={view === 'month' ? 'filled' : 'outlined'}
            aria-pressed={view === 'month'}
            onClick={() => setView('month')}
          >
            {t('calendarMonth')}
          </MdButton>
          <MdButton
            type="button"
            variant={view === 'agenda' ? 'filled' : 'outlined'}
            aria-pressed={view === 'agenda'}
            onClick={() => setView('agenda')}
          >
            {t('calendarAgenda')}
          </MdButton>
        </fieldset>
      </div>
      {loading && <SubscriptionLoading label={t('calendarLoading')} />}
      {view === 'month' && (
        <fieldset className="calendar-grid" aria-label={monthLabel(month)}>
          {weekdays.map((label, index) => (
            <span key={String(index)} className="calendar-weekday">
              {label}
            </span>
          ))}
          {cells.map((cell) => {
            const summary = days.get(cell.date)
            const selected = day === cell.date
            const currentDate = cell.date === (results?.summary.today ?? today())
            const inMonth = cell.date.startsWith(month)
            return (
              <button
                key={cell.date}
                type="button"
                className="calendar-day"
                data-outside={!inMonth || undefined}
                data-selected={selected || undefined}
                aria-current={currentDate ? 'date' : undefined}
                aria-pressed={selected}
                disabled={cell.date < '1870-01-01' || cell.date > '2200-12-31'}
                aria-label={t('calendarDay', { date: dateLabel(cell.date), count: summary?.releases ?? 0 })}
                onClick={() => selectDay(cell.date)}
              >
                <span className="calendar-day-header">
                  <span className="calendar-day-number">{cell.number}</span>
                  {summary && <strong>{summary.releases}</strong>}
                </span>
                {summary?.titles.map((title) => (
                  <span key={title} className="calendar-preview">
                    {title}
                  </span>
                ))}
              </button>
            )
          })}
        </fieldset>
      )}
      {agenda && (
        <>
          <div className="calendar-toolbar">
            <h2>
              {t('calendarResults', {
                range: results.range.length === 7 ? monthLabel(results.range) : dateLabel(results.range),
              })}
            </h2>
            {day && (
              <MdButton
                type="button"
                variant="text"
                onClick={() => {
                  setDay(null)
                  setPage(1)
                }}
              >
                {t('calendarAllDates')}
              </MdButton>
            )}
          </div>
          {agenda.refresh_needed && <p className="calendar-summary">{t('calendarNeeded')}</p>}
          {!!agenda.undated && <p className="calendar-summary">{t('calendarUndated', { count: agenda.undated })}</p>}
          {!!agenda.issues.length && (
            <details className="calendar-issues">
              <summary>
                {t('calendarIssues')} ({agenda.issues.length})
              </summary>
              {agenda.issues.map((item) => (
                <p key={`${item.subscription_id}:${item.code}`}>
                  <strong>{item.title}</strong>
                  {': '}
                  {errorMessage({ code: item.code, message: item.code })}
                </p>
              ))}
            </details>
          )}
          {!!agenda.items.length && (
            <div className="subscription-list" aria-busy={loading}>
              {agenda.items.map((event) => (
                <CalendarEvent
                  key={event.id}
                  event={event}
                  dateLabel={dateLabel}
                  locale={locale}
                  t={t}
                  details={details}
                  search={search}
                  edit={(id) => {
                    const sub = subscriptions.find((value) => value.id === id)
                    if (sub) edit(sub)
                  }}
                />
              ))}
            </div>
          )}
          {!agenda.items.length && !loading && (
            <div className="subscription-list-empty">
              <EmptyIllustration kind="subscriptions" title={t('calendarNoReleases')} />
            </div>
          )}
          <div className="calendar-toolbar">
            <span className="calendar-summary">{t('calendarCount', { count: agenda.total })}</span>
            {agenda.pages > 1 && (
              <div className="calendar-month-controls">
                <MdIconButton
                  icon={<ChevronLeft size={18} />}
                  disabled={loading || agenda.page <= 1}
                  aria-label={t('calendarPreviousPage')}
                  onClick={() => setPage(agenda.page - 1)}
                />
                <span className="calendar-summary">
                  {t('calendarPage', { page: agenda.page, pages: agenda.pages })}
                </span>
                <MdIconButton
                  icon={<ChevronRight size={18} />}
                  disabled={loading || agenda.page >= agenda.pages}
                  aria-label={t('calendarNextPage')}
                  onClick={() => setPage(agenda.page + 1)}
                />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
