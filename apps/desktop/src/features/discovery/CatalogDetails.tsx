import { ArrowLeft } from 'lucide-react'
import type {
  CollectionDetails,
  DoubanCommentPage,
  Media,
  MediaPage,
  PersonDetails,
  WorkflowSubscriptionResult,
} from '@/shared/api/generated'
import {
  AvatarArtwork,
  EmptyIllustration,
  MdBanner,
  MdButton,
  MdChip,
  MdChipSet,
  MdSelect,
  MdSpinner,
  PosterArtwork,
} from '@/shared/material'
import type { TranslateEpisodes } from './EpisodeOrder'
import { MediaGrid } from './MediaGrid'
import './catalog-details.css'

export function DetailFailure({ error, retry, t }: { error: string; retry: () => void; t: TranslateEpisodes }) {
  return (
    <MdBanner
      tone="error"
      actions={
        <MdButton variant="text" onClick={retry}>
          {t('browseRetry')}
        </MdButton>
      }
    >
      {error}
    </MdBanner>
  )
}

export function DetailPages({
  page,
  pages,
  loading,
  change,
  t,
}: {
  page: number
  pages: number
  loading?: boolean
  change: (page: number) => void
  t: TranslateEpisodes
}) {
  if (pages < 2) return null
  return (
    <div className="catalog-detail-pagination">
      <MdButton variant="outlined" disabled={loading || page <= 1} onClick={() => change(page - 1)}>
        {t('previousPage')}
      </MdButton>
      <span>{t('browsePage', { page, pages })}</span>
      <MdButton variant="outlined" disabled={loading || page >= pages} onClick={() => change(page + 1)}>
        {t('nextPage')}
      </MdButton>
    </div>
  )
}

export function CollectionDetail({
  details,
  movies,
  page,
  pages,
  loading,
  error,
  backLabel,
  back,
  retry,
  select,
  changePage,
  subscribe,
  subscribing,
  subscriptionError,
  subscriptionResult,
  t,
}: {
  details: CollectionDetails | null
  movies: Media[]
  page: number
  pages: number
  loading: boolean
  error: string
  backLabel: string
  back: () => void
  retry: () => void
  select: (media: Media) => void
  changePage: (page: number) => void
  subscribe: () => void
  subscribing: boolean
  subscriptionError: string
  subscriptionResult: WorkflowSubscriptionResult | null
  t: TranslateEpisodes
}) {
  return (
    <section className="catalog-detail" aria-label={t('collectionDetails')}>
      <MdButton variant="text" icon={<ArrowLeft size={16} />} onClick={back}>
        {backLabel}
      </MdButton>
      {loading && <MdSpinner aria-label={t('loading')} />}
      {error && <DetailFailure error={error} retry={retry} t={t} />}
      {details && (
        <>
          <div className="catalog-detail-summary">
            <div style={{ width: 120, flexShrink: 0 }}>
              <PosterArtwork src={details.collection.poster} title={details.collection.name} kind="collection" />
            </div>
            <div>
              <h2>{details.collection.name}</h2>
              <small>{t('collectionMovieCount', { count: details.movies.length })}</small>
              <p>{details.collection.overview || t('noOverview')}</p>
              {details.movies.length > 0 && !subscriptionResult && (
                <MdButton variant="tonal" disabled={subscribing} onClick={subscribe}>
                  {t('collectionSubscribePaused')}
                </MdButton>
              )}
              {subscriptionError && <MdBanner tone="error">{subscriptionError}</MdBanner>}
              {subscriptionResult && (
                <p role="status">
                  {t('collectionSubscriptionResult', {
                    created: subscriptionResult.created,
                    skipped: subscriptionResult.existing + subscriptionResult.completed,
                  })}
                </p>
              )}
            </div>
          </div>
          {movies.length ? (
            <MediaGrid items={movies} movies={t('movies')} television={t('tv')} select={select} />
          ) : (
            <EmptyIllustration kind="media" title={t('collectionEmpty')} />
          )}
          <DetailPages page={page} pages={pages} change={changePage} t={t} />
        </>
      )}
    </section>
  )
}

export function PersonDetail({
  person,
  credits,
  kind,
  loading,
  loadingCredits,
  error,
  creditsError,
  backLabel,
  back,
  retry,
  retryCredits,
  changeKind,
  changePage,
  select,
  t,
}: {
  person: PersonDetails | null
  credits: MediaPage | null
  kind: string
  loading: boolean
  loadingCredits: boolean
  error: string
  creditsError: string
  backLabel: string
  back: () => void
  retry: () => void
  retryCredits: () => void
  changeKind: (kind: string) => void
  changePage: (page: number) => void
  select: (media: Media) => void
  t: TranslateEpisodes
}) {
  return (
    <div className="catalog-detail">
      <MdButton variant="text" icon={<ArrowLeft size={16} />} onClick={back}>
        {backLabel}
      </MdButton>
      {loading && <MdSpinner aria-label={t('loading')} />}
      {error && <DetailFailure error={error} retry={retry} t={t} />}
      {person && (
        <div className="catalog-detail-summary">
          <AvatarArtwork src={person.profile} name={person.name} size="xl" />
          <div>
            <h2>{person.name}</h2>
            <dl>
              {(['birthday', 'deathday', 'birthplace', 'department'] as const).map((key) =>
                person[key] ? (
                  <div key={key}>
                    <dt>{t(key)}</dt>
                    <dd>{person[key]}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <h3>{t('biography')}</h3>
            <p>{person.biography || t('noBiography')}</p>
          </div>
        </div>
      )}
      <div className="catalog-detail-heading">
        <h3>{t('filmography')}</h3>
        <div style={{ minWidth: 160 }}>
          <MdSelect value={kind} aria-label={t('filmography')} onValueChange={changeKind}>
            <option value="movie">{t('movies')}</option>
            <option value="tv">{t('tv')}</option>
          </MdSelect>
        </div>
      </div>
      {loadingCredits && <MdSpinner aria-label={t('loading')} />}
      {creditsError && <DetailFailure error={creditsError} retry={retryCredits} t={t} />}
      {!!credits?.items.length && (
        <MediaGrid items={credits.items} movies={t('movies')} television={t('tv')} select={select} />
      )}
      {!loadingCredits && !creditsError && !credits?.items.length && (
        <EmptyIllustration kind="media" title={t('noResults')} />
      )}
      {credits && (
        <DetailPages
          page={credits.page}
          pages={credits.total_pages}
          loading={loadingCredits}
          change={changePage}
          t={t}
        />
      )}
    </div>
  )
}

export function Discussion({
  open,
  reviews,
  page,
  results,
  loading,
  error,
  toggle,
  changeReviews,
  load,
  t,
}: {
  open: boolean
  reviews: boolean
  page: number
  results: DoubanCommentPage | null
  loading: boolean
  error: string
  toggle: (open: boolean) => void
  changeReviews: (reviews: boolean) => void
  load: (page: number) => void
  t: TranslateEpisodes
}) {
  return (
    <details
      className="catalog-discussion-details"
      aria-label={t('doubanComments')}
      open={open}
      onToggle={(event) => {
        if (event.currentTarget === event.target) toggle(event.currentTarget.open)
      }}
    >
      <summary>{t('doubanComments')}</summary>
      <div className="catalog-discussion">
        <MdChipSet className="catalog-discussion-actions" aria-label={t('doubanComments')}>
          <MdChip
            variant="filter"
            label={t('doubanShortComments')}
            selected={!reviews}
            onClick={() => changeReviews(false)}
          />
          <MdChip variant="filter" label={t('doubanReviews')} selected={reviews} onClick={() => changeReviews(true)} />
        </MdChipSet>
        {loading && <MdSpinner aria-label={t('loading')} />}
        {error && <DetailFailure error={error} retry={() => load(page)} t={t} />}
        {!!results?.items.length && (
          <ul className="catalog-discussion-list">
            {results.items.map((item, index) => (
              <li key={index}>
                {item.title && <strong>{item.title}</strong>}
                {item.author && <small>{item.author}</small>}
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
        )}
        {results?.items.length === 0 && <p role="status">{t('noResults')}</p>}
        {!loading && (page > 1 || results?.has_more) && (
          <div className="catalog-discussion-actions">
            <MdButton variant="outlined" disabled={page === 1} onClick={() => load(page - 1)}>
              {t('previousPage')}
            </MdButton>
            <MdButton variant="outlined" disabled={!results?.has_more} onClick={() => load(page + 1)}>
              {t('nextPage')}
            </MdButton>
          </div>
        )}
      </div>
    </details>
  )
}
