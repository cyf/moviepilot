import { Download, LayoutGrid, Table as TableIcon } from 'lucide-react'
import type { Release } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdBadge, MdButton, MdCard, MdChip, MdChipSet } from '@/shared/material'
import './resource-results.css'

export type ResultsLayout = 'table' | 'cards'
type Props = {
  results: readonly Release[]
  groups: readonly [Release, ...Release[]][]
  layout: ResultsLayout
  published: boolean
  searching: boolean
  searched: boolean
  filtered: boolean
  t: (key: TranslationKey) => string
  size: (bytes: number) => string
  date: (date: string) => string
  changeLayout: (layout: ResultsLayout) => void
  download: (release: Release) => void
}

export function ResourceResults({
  results,
  groups,
  layout,
  published,
  searching,
  searched,
  filtered,
  t,
  size,
  date,
  changeLayout,
  download,
}: Props) {
  if (!results.length) {
    return (
      <MdCard variant="outlined" padding="lg" className="resource-empty" aria-live="polite">
        <EmptyIllustration
          kind="search"
          title={t(filtered ? 'resourceNoFilteredResults' : searched ? 'noResults' : 'noReleases')}
          description={!filtered ? t(searched ? 'tryQuery' : 'noReleasesBody') : undefined}
        />
      </MdCard>
    )
  }

  const downloadButton = (release: Release) => (
    <MdButton
      type="button"
      variant="tonal"
      icon={<Download size={16} />}
      disabled={searching}
      onClick={() => download(release)}
    >
      {t('download')}
    </MdButton>
  )

  return (
    <>
      <fieldset className="resource-layout" aria-label={t('search')}>
        <MdChipSet aria-label={t('search')}>
          <MdChip
            variant="filter"
            label={t('resourceTable')}
            icon={<TableIcon size={16} />}
            selected={layout === 'table'}
            onClick={() => changeLayout('table')}
          />
          <MdChip
            variant="filter"
            label={t('resourceCards')}
            icon={<LayoutGrid size={16} />}
            selected={layout === 'cards'}
            onClick={() => changeLayout('cards')}
          />
        </MdChipSet>
      </fieldset>
      {layout === 'cards' ? (
        <div className="resource-card-grid fluent-resource-cards">
          {groups.map(([first, ...remaining]) => (
            <MdCard key={first.guid} variant="outlined" padding="md" className="resource-card">
              <div className="resource-card-head">
                <h3>{first.title}</h3>
                <div className="resource-card-badges">
                  <MdBadge tone="secondary">{size(first.size)}</MdBadge>
                </div>
              </div>
              <div className="resource-card-sources">
                {[first, ...remaining].map((release) => (
                  <div key={release.guid} className="resource-card-source">
                    <div className="resource-card-source-meta">
                      <MdBadge tone="tertiary">{release.indexer}</MdBadge>
                      <MdBadge tone={release.seeders > 0 ? 'success' : 'neutral'}>
                        {t('seeders')} {release.seeders}
                      </MdBadge>
                    </div>
                    {downloadButton(release)}
                  </div>
                ))}
              </div>
            </MdCard>
          ))}
        </div>
      ) : (
        <MdCard variant="outlined" padding="none" className="table-wrap fluent-resource-table">
          <table aria-label={t('search')}>
            <thead>
              <tr>
                <th>{t('release')}</th>
                <th>{t('indexer')}</th>
                <th>{t('size')}</th>
                <th>{t('seeders')}</th>
                {published && <th>{t('resourcePublished')}</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {results.map((release) => (
                <tr key={release.guid}>
                  <td className="release-title">{release.title}</td>
                  <td>
                    <MdBadge tone="secondary">{release.indexer}</MdBadge>
                  </td>
                  <td className="nowrap">{size(release.size)}</td>
                  <td className="seeder-value">
                    <MdBadge tone={release.seeders > 0 ? 'success' : 'neutral'}>{release.seeders}</MdBadge>
                  </td>
                  {published && (
                    <td className="nowrap">
                      {release.attributes.published_at ? date(release.attributes.published_at) : '—'}
                    </td>
                  )}
                  <td>{downloadButton(release)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </MdCard>
      )}
    </>
  )
}
