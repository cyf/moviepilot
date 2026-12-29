import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type {
  Media,
  SubscriptionHistory,
  SubscriptionHistoryPage,
  SubscriptionHistoryRequest,
} from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdIconButton,
  MdSelect,
  MdTextField,
  PosterArtwork,
} from '@/shared/material'
import { Activity, type TranslateActivity } from './Activity'
import { SubscriptionLoading } from './SubscriptionDialog'
import './subscription-rows.css'

const firstPage: SubscriptionHistoryRequest = { page: 1, query: '', media_kind: null }

export function CompletionHistory({
  details,
  refresh,
  locale,
  t,
}: {
  details: (media: Media) => void
  refresh: () => void
  locale: string
  t: TranslateActivity
}) {
  const [activityFor, setActivityFor] = useState<SubscriptionHistory | null>(null)
  const [result, setResult] = useState<SubscriptionHistoryPage>()
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const applied = useRef(firstPage)
  const generation = useRef(0)
  const mounted = useRef(false)
  const mutating = useRef(false)
  const date = (value: string) => new Date(value).toLocaleString(locale)

  const load = useCallback(async (request: SubscriptionHistoryRequest) => {
    const token = ++generation.current
    setLoading(true)
    setError(null)
    try {
      let value = await api({ type: 'subscription_history', args: { request } })
      if (token !== generation.current) return
      if (value.page > value.pages && request.page !== value.pages) {
        request = { ...request, page: value.pages }
        value = await api({ type: 'subscription_history', args: { request } })
        if (token !== generation.current) return
      }
      applied.current = request
      setResult(value)
    } catch (reason) {
      if (token === generation.current) setError(reason)
    } finally {
      if (token === generation.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void load(firstPage)
    return () => {
      mounted.current = false
      generation.current++
    }
  }, [load])

  async function mutate(record: SubscriptionHistory, restore: boolean) {
    if (
      mutating.current ||
      loading ||
      !window.confirm(
        t(restore ? 'subscriptionHistoryRestoreConfirm' : 'subscriptionHistoryDeleteConfirm', {
          title: record.subscription.media.title,
        }),
      )
    )
      return
    mutating.current = true
    setBusy(true)
    setError(null)
    try {
      await api({
        type: restore ? 'restore_subscription_history' : 'delete_subscription_history',
        args: { id: record.id },
      })
      refresh()
      if (mounted.current) await load(applied.current)
    } catch (reason) {
      if (mounted.current) setError(reason)
    } finally {
      mutating.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <section className="completion-history" aria-label={t('subscriptionCompletionHistory')} aria-busy={loading || busy}>
      <form
        className="completion-filters"
        onSubmit={(event) => {
          event.preventDefault()
          if (!mutating.current) void load({ page: 1, query: query.trim(), media_kind: kind || null })
        }}
      >
        <MdTextField label={t('subscriptionHistorySearch')} value={query} maxLength={160} onValueChange={setQuery} />
        <MdSelect label={t('calendarKind')} value={kind} onValueChange={setKind}>
          <option value="">{t('calendarAllKinds')}</option>
          <option value="movie">{t('movies')}</option>
          <option value="tv">{t('tv')}</option>
        </MdSelect>
        <MdButton type="submit" variant="tonal" icon={<RefreshCw size={16} />} disabled={busy}>
          {t('subscriptionHistoryReload')}
        </MdButton>
      </form>
      {error != null && <MdBanner tone="error">{errorMessage(error)}</MdBanner>}
      {loading && <SubscriptionLoading label={t('loading')} />}
      {result && (
        <>
          <div className="completion-pagination">
            <span>{t('subscriptionHistoryCount', { count: result.total })}</span>
            <div className="subscription-dialog-actions">
              <MdButton
                type="button"
                variant="outlined"
                disabled={loading || busy || result.page <= 1}
                onClick={() => void load({ ...applied.current, page: result.page - 1 })}
              >
                {t('subscriptionHistoryPrevious')}
              </MdButton>
              <span>{t('subscriptionHistoryPage', { page: result.page, pages: result.pages })}</span>
              <MdButton
                type="button"
                variant="outlined"
                disabled={loading || busy || result.page >= result.pages}
                onClick={() => void load({ ...applied.current, page: result.page + 1 })}
              >
                {t('subscriptionHistoryNext')}
              </MdButton>
            </div>
          </div>
          {result.items.length ? (
            <div className="subscription-list">
              {result.items.map((record) => {
                const { media, season, completion_policy } = record.subscription
                const group = media.episode_group
                const identity = [
                  media.year,
                  t(media.kind === 'tv' ? 'tv' : 'movies'),
                  season === null ? null : t(group ? 'episodeOrderSeason' : 'seasonNumber', { season }),
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <MdCard variant="outlined" padding="md" className="subscription-record" key={record.id}>
                    <article className="subscription-identity">
                      <div style={{ width: 64, flexShrink: 0 }}>
                        <PosterArtwork
                          src={media.poster ?? media.backdrop}
                          title={media.title}
                          kind={media.kind === 'tv' ? 'tv' : 'movie'}
                        />
                      </div>
                      <div className="subscription-copy">
                        <div className="subscription-heading">
                          <h2>
                            <MdButton type="button" variant="text" onClick={() => details(media)}>
                              {media.title}
                            </MdButton>
                          </h2>
                          <MdBadge tone="success">{t(`subscriptionBasis_${record.basis}`)}</MdBadge>
                        </div>
                        <p>{identity}</p>
                        {media.kind === 'tv' && (
                          <p>{group ? t('episodeOrderGroup', { group }) : t('episodeOrderAired')}</p>
                        )}
                        <p>
                          {t('subscriptionTotal', { count: record.progress.total ?? 0 })}
                          {' · '}
                          {t('subscriptionAcquired', { count: record.progress.acquired })}
                          {' · '}
                          {t('subscriptionAvailable', { count: record.progress.available })}
                        </p>
                        <time dateTime={record.completed_at}>{date(record.completed_at)}</time>
                        <p>{t(`subscriptionCompletion_${completion_policy}`)}</p>
                        {record.restored_at && (
                          <p>
                            {t('subscriptionHistoryRestored')} · {date(record.restored_at)}
                          </p>
                        )}
                      </div>
                      <div className="subscription-row-buttons">
                        <MdButton type="button" variant="text" onClick={() => setActivityFor(record)}>
                          {t('subscriptionActivity')}
                        </MdButton>
                        <MdButton
                          type="button"
                          variant="tonal"
                          icon={<RotateCcw size={16} />}
                          disabled={busy || loading || !!record.restored_at}
                          onClick={() => void mutate(record, true)}
                        >
                          {t('subscriptionHistoryRestore')}
                        </MdButton>
                        <MdIconButton
                          variant="standard"
                          icon={<Trash2 size={16} />}
                          aria-label={t('subscriptionHistoryDelete')}
                          disabled={busy || loading}
                          onClick={() => void mutate(record, false)}
                        />
                      </div>
                    </article>
                  </MdCard>
                )
              })}
            </div>
          ) : (
            <div className="subscription-list-empty">
              <EmptyIllustration kind="subscriptions" title={t('subscriptionHistoryEmpty')} />
            </div>
          )}
        </>
      )}
      {activityFor && (
        <Activity
          id={activityFor.id}
          title={activityFor.subscription.media.title}
          history
          locale={locale}
          t={t}
          close={() => setActivityFor(null)}
        />
      )}
    </section>
  )
}
