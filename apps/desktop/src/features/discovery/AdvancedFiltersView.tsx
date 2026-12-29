import { Search, X } from 'lucide-react'
import type { BrowseFilters, CatalogKeywordPage } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdCheckbox, MdChip, MdChipSet, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import './advanced-filters.css'

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string
type Choice = { value: string; label: string }

function CatalogChoice({
  label,
  hint,
  value,
  choices,
  change,
}: {
  label: string
  hint?: string
  value: string
  choices: readonly Choice[]
  change: (value: string) => void
}) {
  return (
    <MdSelect label={label} hint={hint} value={value} onValueChange={change}>
      {value && !choices.some((choice) => choice.value === value) && <option value={value}>{value}</option>}
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </MdSelect>
  )
}

type KeywordControls = {
  query: string
  applied: string
  page: CatalogKeywordPage | null
  names: Record<number, string>
  busy: boolean
  error: string
  setQuery: (value: string) => void
  search: (page?: number, query?: string) => void
  toggle: (id: number, name: string, enabled: boolean) => void
}

function Keywords({
  ids,
  controls,
  configured,
  t,
}: {
  ids: readonly number[]
  controls: KeywordControls
  configured: boolean
  t: Translate
}) {
  const { busy, page, applied, query, search, names } = controls
  const canSearch = configured && !busy && !!query.trim()
  return (
    <fieldset className="catalog-keywords">
      <legend>{t('catalogKeywords')}</legend>
      <div className="catalog-keyword-search">
        <MdTextField
          label={t('catalogKeywordQuery')}
          value={query}
          maxLength={100}
          onValueChange={(value) => controls.setQuery(value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              if (canSearch) search()
            }
          }}
        />
        <MdButton
          variant="tonal"
          icon={busy ? <MdSpinner /> : <Search size={16} />}
          type="button"
          disabled={!canSearch}
          onClick={() => search()}
        >
          {t('catalogFindKeywords')}
        </MdButton>
      </div>
      {!!ids.length && (
        <MdChipSet className="catalog-keyword-selected" aria-label={t('catalogKeywords')}>
          {ids.map((id) => {
            const name = names[id] ?? t('catalogKeywordFallback', { id })
            return (
              <MdChip
                key={id}
                variant="input"
                label={name}
                selected
                icon={<X size={14} />}
                onClick={() => controls.toggle(id, '', false)}
              />
            )
          })}
        </MdChipSet>
      )}
      {controls.error && <MdBanner tone="error">{controls.error}</MdBanner>}
      {page && (
        <>
          <p className="catalog-filter-hint">{t('catalogKeywordResults', { query: applied })}</p>
          {!page.items.length && <p className="catalog-filter-hint">{t('catalogKeywordEmpty')}</p>}
          {!!page.items.length && (
            <div className="catalog-keyword-results">
              {page.items.map(({ id, name }) => (
                <MdCheckbox
                  key={id}
                  label={name}
                  checked={ids.includes(id)}
                  disabled={!ids.includes(id) && ids.length >= 20}
                  onChange={(checked) => controls.toggle(id, name, checked)}
                />
              ))}
            </div>
          )}
          {ids.length >= 20 && <p className="catalog-filter-hint">{t('catalogKeywordLimit')}</p>}
          {page.total_pages > 1 && (
            <nav className="catalog-keyword-selected" aria-label={t('catalogKeywords')}>
              <MdButton
                type="button"
                variant="outlined"
                disabled={busy || page.page <= 1}
                onClick={() => search(page.page - 1, applied)}
              >
                {t('previousPage')}
              </MdButton>
              <span>{t('browsePage', { page: page.page, pages: page.total_pages })}</span>
              <MdButton
                type="button"
                variant="outlined"
                disabled={busy || page.page >= page.total_pages}
                onClick={() => search(page.page + 1, applied)}
              >
                {t('nextPage')}
              </MdButton>
            </nav>
          )}
        </>
      )}
    </fieldset>
  )
}

export function AdvancedFiltersView({
  filters,
  update,
  languages,
  countries,
  providers,
  busy,
  error,
  configured,
  setOpen,
  refresh,
  reset,
  changeRegion,
  keywords,
  t,
}: {
  filters: BrowseFilters
  update: (patch: Partial<BrowseFilters>) => void
  languages: Choice[]
  countries: Choice[]
  providers: Choice[]
  busy: boolean
  error: string
  configured: boolean
  setOpen: (open: boolean) => void
  refresh: () => void
  reset: () => void
  changeRegion: (value: string) => void
  keywords: KeywordControls
  t: Translate
}) {
  const match = [
    { value: 'all', label: t('catalogMatchAll') },
    { value: 'any', label: t('catalogMatchAny') },
  ]
  const empty = (label: string) => ({ value: '', label })
  const numeric = (value: string) => (value ? Number(value) : null)
  return (
    <details
      className="catalog-advanced"
      onToggle={(event) => {
        if (event.currentTarget === event.target) setOpen(event.currentTarget.open)
      }}
    >
      <summary>{t('catalogAdvanced')}</summary>
      <div className="catalog-filter-body">
        {busy && (
          <div className="recommendation-loading" role="status">
            <MdSpinner aria-label={t('catalogChoicesLoading')} />
            <span>{t('catalogChoicesLoading')}</span>
          </div>
        )}
        {error && (
          <MdBanner
            tone="error"
            actions={
              <MdButton type="button" variant="text" disabled={busy || !configured} onClick={refresh}>
                {t('catalogChoicesRetry')}
              </MdButton>
            }
          >
            {error}
          </MdBanner>
        )}
        <div className="catalog-filter-grid">
          <CatalogChoice
            label={t('catalogLanguage')}
            value={filters.original_language ?? ''}
            choices={[empty(t('catalogAnyLanguage')), ...languages]}
            change={(value) => update({ original_language: value || null })}
          />
          <CatalogChoice
            label={t('catalogCountry')}
            value={filters.origin_country ?? ''}
            choices={[empty(t('catalogAnyCountry')), ...countries]}
            change={(value) => update({ origin_country: value || null })}
          />
          <MdTextField
            label={t('catalogMinRating')}
            type="number"
            min={0}
            max={10}
            step={0.1}
            value={String(filters.min_rating ?? '')}
            onValueChange={(value) => update({ min_rating: numeric(value) })}
          />
          <MdTextField
            label={t('catalogMinVotes')}
            hint={t('catalogVotesHint')}
            type="number"
            min={0}
            max={1000000000}
            step={1}
            value={String(filters.min_votes ?? '')}
            onValueChange={(value) => update({ min_votes: numeric(value) })}
          />
          <MdTextField
            label={t('catalogReleaseFrom')}
            type="date"
            min="1870-01-01"
            max="2200-12-31"
            value={filters.release_from ?? ''}
            onValueChange={(value) => update({ release_from: value || null })}
          />
          <MdTextField
            label={t('catalogReleaseTo')}
            hint={t('catalogDatesHint')}
            type="date"
            min={filters.release_from ?? '1870-01-01'}
            max="2200-12-31"
            value={filters.release_to ?? ''}
            onValueChange={(value) => update({ release_to: value || null })}
          />
          <CatalogChoice
            label={t('catalogGenreMatch')}
            value={filters.genre_match}
            choices={match}
            change={(value) => update({ genre_match: value as 'all' | 'any' })}
          />
          <CatalogChoice
            label={t('catalogKeywordMatch')}
            value={filters.keyword_match}
            choices={match}
            change={(value) => update({ keyword_match: value as 'all' | 'any' })}
          />
        </div>
        <Keywords ids={filters.keyword_ids} controls={keywords} configured={configured} t={t} />
        <div className="catalog-filter-grid">
          <CatalogChoice
            label={t('catalogWatchRegion')}
            value={filters.watch_region ?? ''}
            choices={[empty(t('catalogChooseRegion')), ...countries]}
            change={changeRegion}
          />
          <CatalogChoice
            label={t('catalogProviderMatch')}
            value={filters.watch_provider_match}
            choices={match}
            change={(value) => update({ watch_provider_match: value as 'all' | 'any' })}
          />
          <MdSelect
            label={t('catalogWatchProviders')}
            hint={t('catalogWatchHint')}
            containerClassName="full-width"
            className="catalog-provider-select"
            multiple
            size={4}
            value={filters.watch_provider_ids.map(String)}
            disabled={!filters.watch_region || busy || !!error}
            onChange={(event) =>
              update({
                watch_provider_ids: Array.from(event.currentTarget.selectedOptions, (option) => Number(option.value)),
              })
            }
          >
            {providers.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </MdSelect>
        </div>
        <MdButton type="button" variant="text" onClick={reset}>
          {t('catalogReset')}
        </MdButton>
      </div>
    </details>
  )
}
