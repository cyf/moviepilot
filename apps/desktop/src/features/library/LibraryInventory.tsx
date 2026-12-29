import { FolderOpen, RefreshCw, Search } from 'lucide-react'
import { ClassificationDetails } from '@/features/classification/ClassificationDetails'
import type { LibraryAvailability, LibraryFile, LibraryInventory, LibraryItem } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdChip,
  MdChipSet,
  MdSelect,
  MdTextField,
  PosterArtwork,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import type { Translate } from './LibraryBatch'
import './library-review.css'

const tabs = {
  identified: 'identifiedFiles',
  unidentified: 'unidentifiedFiles',
  all: 'inventoryFiles',
} satisfies Record<string, TranslationKey>

const fileStatuses = {
  present: 'libraryPresent',
  missing: 'libraryMissing',
  unavailable: 'libraryUnavailable',
  unchecked: 'libraryUnchecked',
} satisfies Record<LibraryAvailability, TranslationKey>

export type InventoryTab = keyof typeof tabs
export type InventoryRow = {
  id: string
  title: string
  path: string
  item?: LibraryItem
  file?: LibraryFile
  availability: LibraryAvailability
}

export function LibraryInventoryView({
  busy,
  available,
  libraryPath,
  serverConfigured,
  subtitlesConfigured,
  scanReport,
  tab,
  query,
  availability,
  rows,
  page,
  pages,
  error,
  notice,
  date,
  commands,
  t,
}: {
  busy: boolean
  available: boolean
  libraryPath: string
  serverConfigured: boolean
  subtitlesConfigured: boolean
  scanReport: LibraryInventory['last_scan']
  tab: InventoryTab
  query: string
  availability: string
  rows: InventoryRow[]
  page: number
  pages: number
  error: string
  notice: string
  date: (value: string) => string
  commands: {
    scan: () => void
    refresh: () => void
    settings: () => void
    selectTab: (value: InventoryTab) => void
    filter: (value: string) => void
    setAvailability: (value: string) => void
    setPage: (value: number) => void
    identify: (file: LibraryFile, item?: LibraryItem) => void
    scrape: (item: LibraryItem) => void
    subtitles: (item: LibraryItem) => void
  }
  t: Translate
}) {
  return (
    <MdCard variant="elevated" padding="lg" className="library-inventory">
      <div className="library-review-actions library-inventory-heading">
        {libraryPath && (
          <div className="library-location">
            <span className="library-review-muted">{t('libraryScanRoot')}</span>
            <strong>{displayPath(libraryPath)}</strong>
          </div>
        )}
        <div className="library-review-actions">
          {serverConfigured && (
            <MdButton
              variant="outlined"
              icon={<RefreshCw size={15} />}
              disabled={busy || !available}
              onClick={commands.refresh}
            >
              {t('refreshServer')}
            </MdButton>
          )}
          <MdButton
            variant="filled"
            icon={<FolderOpen size={15} />}
            disabled={busy || !available || !libraryPath}
            onClick={commands.scan}
          >
            {busy ? t('working') : t('scanLibrary')}
          </MdButton>
        </div>
      </div>
      {error && (
        <MdBanner tone="error">
          <span role="alert">{error}</span>
        </MdBanner>
      )}
      {notice && (
        <MdBanner tone="success">
          <span role="status">{notice}</span>
        </MdBanner>
      )}
      {scanReport && (
        <div className="library-inventory-report" role="status">
          <strong>{t('libraryScanSummary', scanReport)}</strong>
          <p className="library-review-muted">{t('lastLibraryScan', { date: date(scanReport.scanned_at) })}</p>
          {scanReport.root !== libraryPath && (
            <p className="library-review-muted">
              {t('libraryScanRoot')} · {displayPath(scanReport.root)}
            </p>
          )}
          {!!scanReport.skipped_links && (
            <p className="library-review-muted">{t('skippedLibraryLinks', { count: scanReport.skipped_links })}</p>
          )}
        </div>
      )}
      <div className="library-review-actions library-inventory-controls">
        <MdChipSet className="library-inventory-tabs" aria-label={t('library')}>
          {(Object.keys(tabs) as InventoryTab[]).map((id) => (
            <MdChip
              key={id}
              variant="filter"
              label={t(tabs[id])}
              selected={id === tab}
              onClick={() => commands.selectTab(id)}
            />
          ))}
        </MdChipSet>
        <MdTextField
          containerClassName="library-inventory-search"
          leadingIcon={<Search size={16} />}
          aria-label={t('filterLibrary')}
          placeholder={t('filterLibrary')}
          value={query}
          onValueChange={commands.filter}
        />
        <MdSelect
          containerClassName="library-inventory-select"
          aria-label={t('allAvailability')}
          value={availability}
          onValueChange={commands.setAvailability}
        >
          <option value="all">{t('allAvailability')}</option>
          {(Object.keys(fileStatuses) as LibraryAvailability[]).map((state) => (
            <option key={state} value={state}>
              {t(fileStatuses[state])}
            </option>
          ))}
        </MdSelect>
      </div>
      {rows.length ? (
        <div className="library-inventory-list">
          {rows.map(({ id, title, path, item, file, availability }) => {
            const canManage = item && (availability === 'present' || availability === 'unchecked')
            return (
              <article key={id} className="library-inventory-row">
                <div className="library-inventory-poster">
                  <PosterArtwork
                    src={item?.media.poster}
                    title={title || displayPath(path)}
                    kind={item?.media.kind === 'tv' ? 'tv' : 'movie'}
                  />
                </div>
                <div className="library-inventory-copy">
                  <h3>
                    {title || displayPath(path)}
                    {item?.media.year && <small> {item.media.year}</small>}
                  </h3>
                  {!!title && <p className="library-review-muted">{displayPath(path)}</p>}
                  <ClassificationDetails snapshot={item?.classification} t={t} />
                  {item?.recognition?.season != null && (
                    <p className="library-review-muted">
                      S{String(item.recognition.season).padStart(2, '0')}{' '}
                      {item.recognition.episodes.map((episode) => `E${String(episode).padStart(2, '0')}`).join(' ')}
                    </p>
                  )}
                </div>
                <div className="library-review-actions library-inventory-file-actions">
                  <MdBadge
                    variant="tonal"
                    tone={availability === 'missing' || availability === 'unavailable' ? 'error' : 'neutral'}
                  >
                    {t(fileStatuses[availability])}
                  </MdBadge>
                  {canManage && (
                    <MdButton
                      variant="text"
                      disabled={busy || !available}
                      aria-label={t('scrapeMetadataFor', { title })}
                      onClick={() => commands.scrape(item)}
                    >
                      {t('scrapeMetadata')}
                    </MdButton>
                  )}
                  {canManage && subtitlesConfigured && (
                    <MdButton variant="text" disabled={busy || !available} onClick={() => commands.subtitles(item)}>
                      {t('subtitleSearchTitle')}
                    </MdButton>
                  )}
                  {file && availability === 'present' && (
                    <MdButton
                      variant="tonal"
                      disabled={busy || !available}
                      onClick={() => commands.identify(file, item)}
                    >
                      {t(item ? 'correctIdentification' : 'identifyFile')}
                    </MdButton>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyIllustration
          kind="library"
          title={t(scanReport || query || availability !== 'all' ? 'noLibraryMatches' : 'noLibrary')}
          description={!scanReport && libraryPath ? t('scanFirst') : undefined}
          action={
            !libraryPath ? (
              <MdButton variant="tonal" onClick={commands.settings}>
                {t('openSettings')}
              </MdButton>
            ) : undefined
          }
        />
      )}
      {pages > 1 && (
        <nav className="library-review-actions" aria-label={t('library')}>
          <MdButton variant="outlined" disabled={page === 1} onClick={() => commands.setPage(page - 1)}>
            {t('previousPage')}
          </MdButton>
          <span>{t('libraryPage', { page, pages })}</span>
          <MdButton variant="outlined" disabled={page === pages} onClick={() => commands.setPage(page + 1)}>
            {t('nextPage')}
          </MdButton>
        </nav>
      )}
    </MdCard>
  )
}
