import { Search, Star } from 'lucide-react'
import { type ReactNode, useLayoutEffect, useRef } from 'react'
import type {
  BrowseSource,
  EpisodeGroupDetails,
  EpisodeMetadata,
  Media,
  MediaMetadata,
  MediaPage,
  ServerMediaAvailability,
} from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  AvatarArtwork,
  BackdropHero,
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCheckbox,
  MdDialog,
  MdSelect,
  MdSpinner,
  PosterArtwork,
} from '@/shared/material'
import { DetailPages } from './CatalogDetails'
import { EpisodeOrderPicker, type TranslateEpisodes } from './EpisodeOrder'
import { MediaGrid } from './MediaGrid'
import './media-detail.css'

type Season = {
  order: string | null
  options: { id: number | string; season: number; title: string }[]
  selected: number | null
  ready: boolean
  loading: boolean
  error: string
  overview?: string
  next?: MediaMetadata['next_episode']
  loaded: boolean
  episodes: EpisodeMetadata[]
  count: number
  page: number
  pages: number
  limit: boolean
  canLimit: boolean
  choose: (season: number) => void
  changeOrder: (order: string | null) => void
  resolveOrder: (order: EpisodeGroupDetails | null) => void
  setOrderReady: (ready: boolean) => void
  changePage: (page: number) => void
  changeLimit: (limit: boolean) => void
  retry: () => void
  search: (() => void) | null
}

type RelatedSource = Extract<BrowseSource, 'recommendations' | 'similar'>

function DetailError({
  text,
  title,
  retry,
  label,
}: {
  text: string
  title?: string
  retry?: () => void
  label?: string
}) {
  return (
    <MdBanner
      tone="error"
      title={title}
      actions={
        retry ? (
          <MdButton variant="text" onClick={retry}>
            {label}
          </MdButton>
        ) : undefined
      }
    >
      {text}
    </MdBanner>
  )
}

function Seasons({
  media,
  revision,
  season,
  loading,
  searching,
  t,
}: {
  media: Media
  revision: number
  season: Season
  loading: boolean
  searching: boolean
  t: TranslateEpisodes
}) {
  return (
    <section className="media-detail-group" aria-label={t('seasonsEpisodes')}>
      <h3>{t('seasonsEpisodes')}</h3>
      <div className="media-detail-fields">
        <EpisodeOrderPicker
          media={media}
          revision={revision}
          selected={season.order}
          choose={season.changeOrder}
          resolved={season.resolveOrder}
          ready={season.setOrderReady}
          t={t}
        />
        {season.options.length > 0 && (
          <MdSelect
            label={t('seasonChoice')}
            value={season.selected ?? ''}
            onValueChange={(value) => season.choose(Number(value))}
          >
            {season.options.map((option) => (
              <option key={option.id} value={option.season}>
                {t(season.order ? 'episodeOrderSeason' : 'seasonNumber', { season: option.season })}
                {option.title && ` · ${option.title}`}
              </option>
            ))}
          </MdSelect>
        )}
      </div>
      {season.search && (
        <MdButton variant="tonal" icon={<Search size={16} />} disabled={searching} onClick={season.search}>
          {t('findSeasonReleases')}
        </MdButton>
      )}
      {season.next && (
        <p className="media-detail-secondary">
          {t('nextEpisode', {
            season: season.next.season,
            episode: season.next.episode,
            date: season.next.air_date || t('emptyValue'),
          })}
        </p>
      )}
      {!season.options.length && !loading && season.ready && <p>{t('noSeasons')}</p>}
      {season.loading && <MdSpinner aria-label={t('loading')} />}
      {season.error && <DetailError text={season.error} retry={season.retry} label={t('browseRetry')} />}
      {season.loaded && (
        <div className="media-detail-episode-summary">
          <span className="media-detail-secondary">{t('seasonEpisodeCount', { count: season.count })}</span>
          {season.canLimit && (
            <MdCheckbox
              label={t('episodeLimit')}
              checked={season.limit}
              onChange={(checked) => season.changeLimit(checked)}
            />
          )}
        </div>
      )}
      {season.overview && <p>{season.overview}</p>}
      {!!season.episodes.length && (
        <ol className="media-detail-episodes">
          {season.episodes.map((episode) => (
            <li key={episode.id}>
              {episode.still && <img src={episode.still} alt="" loading="lazy" />}
              <div>
                <h4>
                  {t('episodeNumber', { number: episode.episode })} · {episode.title}
                </h4>
                {episode.air_date && (
                  <time className="media-detail-secondary" dateTime={episode.air_date}>
                    {episode.air_date}
                  </time>
                )}
                <p>{episode.overview || t('noOverview')}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {season.loaded && !season.episodes.length && !season.loading && <p>{t('noEpisodes')}</p>}
      <DetailPages page={season.page} pages={season.pages} change={season.changePage} t={t} />
    </section>
  )
}

export function MediaDetail({
  media,
  revision,
  identity,
  tagline,
  facts,
  cast,
  collection,
  season,
  details,
  related,
  availability,
  match,
  nested,
  contentHost,
  comments,
  appError,
  select,
  showPerson,
  showCollection,
  close,
  search,
  searchImdb,
  searching,
  subscribe,
  t,
}: {
  media: Media
  revision: number
  identity: boolean
  tagline?: string
  facts: { label: TranslationKey; value: string }[]
  cast: MediaMetadata['cast']
  collection?: MediaMetadata['collection']
  season: Season | null
  details: { loading: boolean; error: string; retry: () => void }
  related: {
    source: RelatedSource
    shown: boolean
    loading: boolean
    error: string
    result: MediaPage | null
    changeSource: (source: RelatedSource) => void
    load: (page?: number) => void
  } | null
  availability: {
    loading: boolean
    error: string
    items: ServerMediaAvailability[] | null
    load: () => void
  }
  match: {
    loading: boolean
    error: string
    items: Media[] | null
    find: () => void
    select: (item: Media) => void
  } | null
  nested: boolean
  contentHost: (node: HTMLDivElement | null) => void
  comments?: (node: HTMLDivElement | null) => void
  appError: string
  select: (media: Media) => void
  showPerson: (id: number) => void
  showCollection: (id: number) => void
  close: () => void
  search: () => void
  searchImdb: (() => void) | null
  searching: boolean
  subscribe: (() => void) | null
  t: TranslateEpisodes
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const titleKey = [media.provider, media.kind, media.id].join(':')
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [titleKey, nested])

  const grid = (items: Media[], onSelect = select) => (
    <MediaGrid items={items} select={onSelect} movies={t('movies')} television={t('tv')} />
  )

  return (
    <MdDialog
      open
      onClose={close}
      title={media.title}
      size="lg"
      closeLabel={t('close')}
      className="media-detail-dialog"
      actions={
        !nested ? (
          <>
            {identity && (
              <MdButton variant="tonal" disabled={!subscribe} onClick={subscribe ?? undefined}>
                {t(season?.selected != null ? 'subscribeSeason' : 'subscribe')}
              </MdButton>
            )}
            {searchImdb && (
              <MdButton variant="outlined" disabled={searching} onClick={searchImdb}>
                {t('findReleasesByImdb')}
              </MdButton>
            )}
            <MdButton variant="filled" icon={<Search size={16} />} disabled={searching} onClick={search}>
              {t('findReleases')}
            </MdButton>
          </>
        ) : undefined
      }
    >
      <div ref={scroll} className="media-detail-scroll">
        {nested ? (
          <div ref={contentHost} className="media-detail-nested" />
        ) : (
          <>
            <BackdropHero
              src={media.backdrop}
              title={media.title}
              subtitle={tagline}
              overview={media.overview || t('noOverview')}
              poster={
                <PosterArtwork src={media.poster} title={media.title} kind={media.kind === 'tv' ? 'tv' : 'movie'} />
              }
              badges={
                <>
                  <MdBadge tone="secondary">{t(media.kind === 'tv' ? 'tv' : 'movies')}</MdBadge>
                  {media.year ? <MdBadge tone="neutral">{media.year}</MdBadge> : null}
                  {media.rating > 0 ? (
                    <MdBadge tone="primary" icon={<Star size={12} />}>
                      {media.rating.toFixed(1)}
                    </MdBadge>
                  ) : null}
                </>
              }
              actions={
                identity && collection ? (
                  <MdButton variant="tonal" onClick={() => showCollection(collection.id)}>
                    {t('openCollection', { name: collection.name })}
                  </MdButton>
                ) : undefined
              }
            />
            {facts.length > 0 && (
              <dl className="media-detail-facts">
                {facts.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {details.loading && <MdSpinner aria-label={t('loading')} />}
            {details.error && (
              <DetailError
                text={details.error}
                title={t('detailsUnavailable')}
                retry={details.retry}
                label={t('loadDetails')}
              />
            )}
            {appError && <DetailError text={appError} />}
            {match && (
              <section className="media-detail-group">
                <MdButton variant="tonal" disabled={match.loading} onClick={match.find}>
                  {t('findTmdbMatch')}
                </MdButton>
                {match.loading && <MdSpinner aria-label={t('loading')} />}
                {match.error && <DetailError text={match.error} />}
                {match.items?.length === 0 && <EmptyIllustration kind="media" title={t('noResults')} />}
                {!!match.items?.length && grid(match.items, match.select)}
              </section>
            )}
            {!identity && !match && <p className="media-detail-secondary">{t('metadataIdentityHint')}</p>}
            {season && (
              <Seasons
                media={media}
                revision={revision}
                season={season}
                loading={details.loading}
                searching={searching}
                t={t}
              />
            )}
            {!!cast.length && (
              <section className="media-detail-group">
                <h3>{t('cast')}</h3>
                <ul className="media-detail-cast">
                  {cast.map((actor) => {
                    const body: ReactNode = (
                      <>
                        <AvatarArtwork src={actor.thumbnail} name={actor.name} size="md" />
                        <span>
                          <strong>{actor.name}</strong>
                          {actor.role && <small>{actor.role}</small>}
                        </span>
                      </>
                    )
                    return (
                      <li key={`${actor.id}:${actor.order}`}>
                        {identity && actor.id ? (
                          <button
                            type="button"
                            className="media-detail-cast-btn"
                            onClick={() => showPerson(Number(actor.id))}
                          >
                            {body}
                          </button>
                        ) : (
                          <div className="media-detail-cast-item">{body}</div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
            {identity && (
              <section className="media-detail-group">
                <div className="media-detail-row">
                  <h3>{t('serverAvailability')}</h3>
                  <MdButton variant="tonal" disabled={availability.loading} onClick={availability.load}>
                    {t(availability.loading ? 'serverAvailabilityLoading' : 'checkServerAvailability')}
                  </MdButton>
                </div>
                {availability.error && <DetailError text={availability.error} />}
                {availability.items?.length === 0 && <p role="status">{t('serverAvailabilityUnavailable')}</p>}
                {!!availability.items?.length && (
                  <ul className="media-detail-servers" aria-live="polite">
                    {availability.items.map((item) => (
                      <li key={item.server_id}>
                        <strong>{item.server_name || item.server_kind}</strong>
                        <MdBadge tone={!item.current ? 'neutral' : item.exists ? 'success' : 'warning'}>
                          {t(
                            !item.current
                              ? 'serverAvailabilityUnavailable'
                              : item.exists
                                ? 'serverAvailabilityExists'
                                : 'serverAvailabilityMissing',
                          )}
                        </MdBadge>
                        {!!item.episodes.length && (
                          <small>
                            {t('serverAvailabilityEpisodes', {
                              episodes: item.episodes
                                .map(({ season, episodes }) => `S${season}: ${episodes.join(', ')}`)
                                .join(' · '),
                            })}
                          </small>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {related && (
              <section className="media-detail-group" aria-label={t('showRelated')}>
                <div className="media-detail-row">
                  {identity && (
                    <div style={{ minWidth: 200 }}>
                      <MdSelect
                        aria-label={t('showRelated')}
                        value={related.source}
                        onValueChange={(value) =>
                          related.changeSource(value === 'similar' ? 'similar' : 'recommendations')
                        }
                      >
                        <option value="recommendations">{t('browse_recommendations')}</option>
                        <option value="similar">{t('browse_similar')}</option>
                      </MdSelect>
                    </div>
                  )}
                  {!related.shown && (
                    <MdButton variant="tonal" onClick={() => related.load()}>
                      {t('showRelated')}
                    </MdButton>
                  )}
                </div>
                {related.loading && <MdSpinner aria-label={t('loading')} />}
                {related.error && (
                  <DetailError
                    text={related.error}
                    retry={() => related.load(related.result?.page ?? 1)}
                    label={t('browseRetry')}
                  />
                )}
                {!!related.result?.items.length && grid(related.result.items)}
                {related.result?.items.length === 0 && <EmptyIllustration kind="media" title={t('noRelated')} />}
                {related.result && (
                  <DetailPages
                    page={related.result.page}
                    pages={related.result.total_pages}
                    loading={related.loading}
                    change={related.load}
                    t={t}
                  />
                )}
              </section>
            )}
            {comments && <div className="media-detail-group" ref={comments} />}
          </>
        )}
      </div>
    </MdDialog>
  )
}
