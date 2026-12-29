import { useEffect, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { BrowseRequest, Media } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdBanner, MdButton, MdCard, MdSelect, MdSpinner } from '@/shared/material'
import { emptyCatalogFilters } from './catalog-filters'
import { MediaGrid } from './MediaGrid'

const sources = {
  all: 'browse_trending',
  movie: 'dashboardPopularMovies',
  tv: 'dashboardPopularTv',
} as const satisfies Record<'all' | 'movie' | 'tv', TranslationKey>
type Source = keyof typeof sources
type Result = { items: Media[] } | { error: unknown }

export function Recommendations({
  revision,
  select,
  t,
}: {
  revision: number
  select: (media: Media) => void
  t: (key: TranslationKey) => string
}) {
  const [source, setSource] = useState<Source>('all')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; result: Result }>()
  const requestKey = `${revision}:${source}:${attempt}`

  useEffect(() => {
    if (!desktop) return
    let active = true
    const request: BrowseRequest = {
      kind: source,
      source: source === 'all' ? 'trending' : 'filtered',
      query: '',
      page: 1,
      genre_ids: [],
      year: null,
      sort: 'popularity',
      reference_id: null,
      provider: 'tmdb',
      filters: source === 'tv' ? { ...emptyCatalogFilters(), original_language: 'zh|en|ja|ko' } : null,
    }
    void api({ type: 'browse', args: { request } })
      .then(({ items }) => {
        if (active)
          setResult({
            key: requestKey,
            result: { items: items.filter((item) => item.poster || item.backdrop).slice(0, 5) },
          })
      })
      .catch((error: unknown) => {
        if (active) setResult({ key: requestKey, result: { error } })
      })
    return () => {
      active = false
    }
  }, [requestKey, source])

  if (!desktop) return null
  const current = result?.key === requestKey ? result.result : undefined
  const heading = t('browse_recommendations')
  return (
    <MdCard variant="outlined" padding="md" className="recommendations fluent-recommendations" aria-label={heading}>
      <div className="section-heading">
        <h2>{heading}</h2>
        <div style={{ minWidth: 180 }}>
          <MdSelect
            value={source}
            aria-label={heading}
            onValueChange={(value) => {
              if (Object.hasOwn(sources, value)) {
                setSource(value as Source)
                setAttempt((prev) => prev + 1)
              }
            }}
          >
            {Object.entries(sources).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </MdSelect>
        </div>
      </div>
      <div className="recommendation-status">
        {!current ? (
          <div className="recommendation-loading" role="status">
            <MdSpinner aria-label={t('loading')} />
            <span>{t('loading')}</span>
          </div>
        ) : 'error' in current ? (
          <MdBanner
            tone="error"
            actions={
              <MdButton variant="text" onClick={() => setAttempt((value) => value + 1)}>
                {t('browseRetry')}
              </MdButton>
            }
          >
            {errorMessage(current.error)}
          </MdBanner>
        ) : current.items.length ? (
          <MediaGrid items={current.items} movies={t('movies')} television={t('tv')} select={select} />
        ) : (
          <EmptyIllustration kind="media" title={t('noResults')} />
        )}
      </div>
    </MdCard>
  )
}
