import { Clapperboard, Search } from 'lucide-react'
import type { Media } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdCard, MdCheckbox, MdSelect, MdSpinner, MdTextField, PosterArtwork } from '@/shared/material'
import './resource-results.css'

const modes = {
  text: 'resourceQueryText',
  'movie-keywords': 'resourceQueryMovieKeywords',
  'tv-keywords': 'resourceQueryTvKeywords',
  movie: 'resourceQueryMovie',
  tv: 'resourceQueryTv',
} as const satisfies Record<string, TranslationKey>

export type QueryMode = keyof typeof modes
export type SearchQueryView = {
  media: Media | null
  season: number | null
  mode: QueryMode
  query: string
  busy: boolean
  hasSource: boolean
  allSources: boolean
  sites: { id: string; name: string }[]
  selectedSites: string[]
  prowlarr: boolean
  includeProwlarr: boolean
  onePage: boolean
  more: boolean
}

export type ResourceQueryActions = {
  clearMedia: () => void
  mode: (mode: QueryMode) => void
  query: (query: string) => void
  search: () => void
  allSources: (enabled: boolean) => void
  selectedSites: (ids: string[]) => void
  prowlarr: (enabled: boolean) => void
  onePage: (enabled: boolean) => void
  more: () => void
}

export function ResourceQuery({
  view,
  actions,
  t,
}: {
  view: SearchQueryView
  actions: ResourceQueryActions
  t: (key: TranslationKey) => string
}) {
  const imdb = view.mode === 'movie' || view.mode === 'tv'
  const queryLabel = t(imdb ? 'resourceImdbPlaceholder' : 'searchResources')
  return (
    <MdCard variant="outlined" padding="md" className="fluent-resource-query" aria-label={t('search')}>
      {view.media && (
        <div className="resource-selected">
          <div className="resource-selected-poster">
            <PosterArtwork src={view.media.poster} title={view.media.title} />
          </div>
          <Clapperboard size={18} aria-hidden="true" />
          <span>
            {t('selectedMedia')}{' '}
            <strong>
              {view.media.title}
              {view.media.year ? ` (${view.media.year})` : ''}
              {view.season !== null ? ` · S${String(view.season).padStart(2, '0')}` : ''}
            </strong>
          </span>
          <MdButton variant="text" onClick={actions.clearMedia}>
            {t('clear')}
          </MdButton>
        </div>
      )}
      <div className="resource-query-row">
        <div className="resource-query-mode">
          <MdSelect
            label={t('resourceQueryType')}
            value={view.mode}
            disabled={view.busy}
            onValueChange={(value) => {
              if (Object.hasOwn(modes, value)) actions.mode(value as QueryMode)
            }}
          >
            {Object.entries(modes).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </MdSelect>
        </div>
        <form
          className="resource-search"
          onSubmit={(event) => {
            event.preventDefault()
            if (!view.busy && view.hasSource) actions.search()
          }}
        >
          <MdTextField
            containerClassName="resource-query-input"
            value={view.query}
            onValueChange={(value) => actions.query(value)}
            aria-label={t('searchResources')}
            placeholder={queryLabel}
            maxLength={imdb ? 14 : 500}
            pattern={imdb ? 'tt[0-9]{7,12}' : undefined}
            required
            leadingIcon={<Search size={18} />}
          />
          <MdButton
            type="submit"
            variant="filled"
            disabled={view.busy || !view.hasSource}
            icon={view.busy ? <MdSpinner /> : <Search size={18} />}
          >
            {t('searchAction')}
          </MdButton>
        </form>
      </div>
      {imdb && <p className="mp-field-hint resource-imdb-hint">{t('resourceImdbHint')}</p>}
      {(view.sites.length > 0 || view.prowlarr || !view.allSources) && (
        <details className="resource-search-report">
          <summary>{t('resourceSources')}</summary>
          <div className="resource-source-options">
            <MdCheckbox
              checked={view.allSources}
              disabled={view.busy}
              label={t('resourceAllSources')}
              onChange={(checked) => actions.allSources(checked)}
            />
            {!view.allSources &&
              view.sites.map(({ id, name }) => (
                <MdCheckbox
                  key={id}
                  checked={view.selectedSites.includes(id)}
                  disabled={view.busy}
                  label={name}
                  onChange={(checked) =>
                    actions.selectedSites(
                      checked ? [...view.selectedSites, id] : view.selectedSites.filter((selected) => selected !== id),
                    )
                  }
                />
              ))}
            {!view.allSources && view.prowlarr && (
              <MdCheckbox
                checked={view.includeProwlarr}
                disabled={view.busy}
                label="Prowlarr"
                onChange={(checked) => actions.prowlarr(checked)}
              />
            )}
            <MdCheckbox
              checked={view.onePage}
              disabled={view.busy}
              label={t('resourceOnePage')}
              onChange={(checked) => actions.onePage(checked)}
            />
          </div>
        </details>
      )}
      {view.more && (
        <MdButton variant="tonal" className="resource-load-more" disabled={view.busy} onClick={actions.more}>
          {t('resourceLoadMore')}
        </MdButton>
      )}
    </MdCard>
  )
}
