import { useMemo, useState } from 'react'
import type { Release, ResourceSearchResult } from '@/shared/api/generated'
import { localizedError } from '@/shared/i18n'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdBanner, MdButton, MdCheckbox, MdSelect } from '@/shared/material'
import { ResourceQuery, type ResourceQueryActions, type SearchQueryView } from './ResourceQuery'
import { ResourceResults, type ResultsLayout } from './ResourceResults'
import {
  emptyFilters,
  facets,
  filterResourceResults,
  groupReleases,
  type ReleaseFilters,
  type ReleaseSort,
  sortFields,
} from './results'

function readLayout(): ResultsLayout {
  try {
    return localStorage.getItem('resourceView') === 'cards' ? 'cards' : 'table'
  } catch {
    return 'table'
  }
}

export function ResourceWorkspace({
  active,
  query,
  actions,
  report,
  attempt,
  applied,
  releases,
  tags,
  previews,
  previewTags,
  filterRevision,
  searched,
  size,
  date,
  openSites,
  download,
}: {
  active: boolean
  query: SearchQueryView
  actions: ResourceQueryActions
  report: ResourceSearchResult | null
  attempt: string
  applied: string
  releases: readonly Release[]
  tags: NonNullable<ResourceSearchResult['tags']>
  previews: readonly Release[]
  previewTags: NonNullable<ResourceSearchResult['tags']>
  filterRevision: number
  searched: boolean
  size: (bytes: number) => string
  date: (time: string) => string
  openSites: () => void
  download: (release: Release) => void
}) {
  const { t } = useTranslation()
  const [filters, setFilters] = useState<{ revision: number; values: ReleaseFilters }>({
    revision: filterRevision,
    values: emptyFilters,
  })
  const [sort, setSort] = useState<ReleaseSort>('resourceDefaultOrder')
  const [ascending, setAscending] = useState(false)
  const [layout, setLayout] = useState(readLayout)
  const selected = filters.revision === filterRevision ? filters.values : emptyFilters
  const searching = previews.length > 0
  const results = searching ? previews : releases
  const resultTags = searching ? previewTags : tags
  const { options, visible } = useMemo(
    () => filterResourceResults(results, resultTags, selected, sort, ascending),
    [results, resultTags, selected, sort, ascending],
  )

  function changeLayout(value: ResultsLayout) {
    setLayout(value)
    try {
      localStorage.setItem('resourceView', value)
    } catch {
      return
    }
  }

  if (!active) return null
  return (
    <>
      <ResourceQuery view={query} actions={actions} t={t} />
      {report && (
        <div className="resource-search-report">
          <p className="helper">{t('siteSearchAttempt', { count: report.searched, query: attempt })}</p>
          {!!report.failures.length && (
            <MdBanner
              tone="error"
              title={t('siteSearchFailures')}
              actions={
                <MdButton variant="text" onClick={openSites}>
                  {t('siteSearchSources')}
                </MdButton>
              }
            >
              {report.failures.map((issue) => (
                <p key={issue.site_id ?? issue.name}>
                  {issue.name}: {localizedError(issue.code, t('errorSiteResponse'))}
                </p>
              ))}
            </MdBanner>
          )}
          {!!report.truncated.length && (
            <p className="info-note">{t('siteSearchLimited', { sites: report.truncated.join(' · ') })}</p>
          )}
          {!!report.deferred?.length && (
            <p className="info-note">
              {t('siteSearchDeferred', { sites: report.deferred.map(({ name }) => name).join(' · ') })}
            </p>
          )}
        </div>
      )}
      {!!releases.length && !searching && (
        <p className="helper resource-results-context">{t('siteSearchResultsFor', { query: applied })}</p>
      )}
      {!!results.length && (
        <details className="resource-search-report">
          <summary>{t('resourceFilterResults')}</summary>
          <div className="form-grid resource-filter-controls">
            <MdSelect label={t('resourceSortBy')} value={sort} onValueChange={(value) => setSort(value as ReleaseSort)}>
              {sortFields.map((field) => (
                <option key={field} value={field}>
                  {t(field)}
                </option>
              ))}
            </MdSelect>
            {sort !== 'resourceDefaultOrder' && (
              <MdSelect
                label={t('resourceSortDirection')}
                value={String(ascending)}
                onValueChange={(value) => setAscending(value === 'true')}
              >
                <option value="false">{t('resourceDescending')}</option>
                <option value="true">{t('resourceAscending')}</option>
              </MdSelect>
            )}
            {facets.map(
              (facet) =>
                !!options[facet].size && (
                  <details className="resource-filter-options" key={facet}>
                    <summary>{t(facet)}</summary>
                    {[...options[facet]].map((value) => (
                      <MdCheckbox
                        key={value}
                        label={
                          facet === 'resourcePromotion'
                            ? value === '0'
                              ? t('resourceFree')
                              : t('resourceDownloadFactor', { percent: Number(value) * 100 })
                            : value
                        }
                        checked={selected[facet].includes(value)}
                        onChange={(checked) =>
                          setFilters({
                            revision: filterRevision,
                            values: {
                              ...selected,
                              [facet]: checked
                                ? [...selected[facet], value]
                                : selected[facet].filter((entry) => entry !== value),
                            },
                          })
                        }
                      />
                    ))}
                  </details>
                ),
            )}
          </div>
          {facets.some((facet) => selected[facet].length > 0) && (
            <MdButton variant="text" onClick={() => setFilters({ revision: filterRevision, values: emptyFilters })}>
              {t('resourceClearFilters')}
            </MdButton>
          )}
        </details>
      )}
      <ResourceResults
        results={visible}
        groups={groupReleases(visible, resultTags)}
        layout={layout}
        published={results.some((release) => release.attributes.published_at)}
        searching={searching}
        searched={searched}
        filtered={facets.some((facet) => selected[facet].length > 0)}
        size={size}
        date={date}
        t={t}
        changeLayout={changeLayout}
        download={download}
      />
    </>
  )
}
