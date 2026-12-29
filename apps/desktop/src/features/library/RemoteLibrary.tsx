import { FolderOpen, Search } from 'lucide-react'
import type { RemoteLibraryFile, StorageRoot } from '@/shared/api/generated'
import { EmptyIllustration, MdBadge, MdButton, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import { BatchFeedback, type Translate } from './LibraryBatch'

export function RemoteLibrary({
  roots,
  selected,
  watching,
  busy,
  error,
  scanned,
  query,
  hasFiles,
  loaded,
  files,
  scrapedPath,
  page,
  pages,
  commands,
  t,
}: {
  roots: StorageRoot[]
  selected: string
  watching: boolean
  busy: boolean
  error: string
  scanned: string
  query: string
  hasFiles: boolean
  loaded: boolean
  files: RemoteLibraryFile[]
  scrapedPath: string
  page: number
  pages: number
  commands: {
    open: (value: boolean) => void
    select: (value: string) => void
    scan: () => void
    watch: () => void
    filter: (value: string) => void
    identify: (file: RemoteLibraryFile) => void
    scrape: (file: RemoteLibraryFile) => void
    subtitles: (file: RemoteLibraryFile) => void
    paginate: (value: number) => void
  }
  t: Translate
}) {
  const writable = roots.some((root) => root.id === selected && !root.read_only)
  return (
    <section className="library-review-section" aria-label={t('remoteLibrary')}>
      <details
        onToggle={(event) => {
          if (event.currentTarget === event.target) commands.open(event.currentTarget.open)
        }}
      >
        <summary>{t('remoteLibrary')}</summary>
        <div className="library-review-content">
          <BatchFeedback error={error} />
          {!roots.length && !busy && <EmptyIllustration kind="library" description={t('remoteLibraryNoStorage')} />}
          {!!roots.length && (
            <div className="library-review-actions library-batch-toolbar">
              <MdSelect
                aria-label={t('remoteLibraryStorage')}
                value={selected}
                disabled={busy}
                onValueChange={commands.select}
              >
                {roots.map((root) => (
                  <option value={root.id} key={root.id}>
                    {root.name}
                  </option>
                ))}
              </MdSelect>
              <MdButton
                variant="filled"
                icon={<FolderOpen size={15} />}
                disabled={busy || !selected}
                onClick={commands.scan}
              >
                {t('scanLibrary')}
              </MdButton>
              <MdCheckbox
                label={t('remoteLibraryWatch')}
                checked={watching}
                disabled={busy || !selected}
                onChange={commands.watch}
              />
            </div>
          )}
          {scanned && <p className="library-review-muted">{t('lastLibraryScan', { date: scanned })}</p>}
          {hasFiles && (
            <div className="library-review-actions library-batch-toolbar">
              <MdTextField
                type="search"
                containerClassName="library-batch-search"
                leadingIcon={<Search size={16} />}
                aria-label={t('filterLibrary')}
                placeholder={t('filterLibrary')}
                value={query}
                onValueChange={commands.filter}
              />
            </div>
          )}
          {loaded && !files.length && !busy && <p className="library-review-muted">{t('noLibraryMatches')}</p>}
          {!!files.length && (
            <ul className="library-remote-files">
              {files.map((entry) => {
                const { file, media, availability } = entry
                const present = availability === 'present'
                const title = media?.title || entry.recognition.title
                return (
                  <li className="library-review-row" key={file.path}>
                    <div>
                      <strong>{title || file.path}</strong>
                      {title && <p className="library-review-muted">{file.path}</p>}
                    </div>
                    <div className="library-review-actions">
                      <MdBadge variant="tonal" tone={present ? 'neutral' : 'error'}>
                        {t(present ? 'libraryPresent' : 'libraryMissing')}
                      </MdBadge>
                      {scrapedPath === file.path && (
                        <p role="status" className="library-review-muted">
                          {t('remoteLibraryScraped')}
                        </p>
                      )}
                      {present && media?.provider === 'tmdb' && writable && (
                        <MdButton
                          variant="text"
                          disabled={busy}
                          aria-label={t('scrapeMetadataFor', { title: media.title })}
                          onClick={() => commands.scrape(entry)}
                        >
                          {t('scrapeMetadata')}
                        </MdButton>
                      )}
                      {present && (
                        <MdButton variant="tonal" disabled={busy} onClick={() => commands.identify(entry)}>
                          {t(media ? 'correctIdentification' : 'identifyFile')}
                        </MdButton>
                      )}
                      {present && media && writable && (
                        <MdButton variant="text" disabled={busy} onClick={() => commands.subtitles(entry)}>
                          {t('subtitleSearchTitle')}
                        </MdButton>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {pages > 1 && (
            <nav className="library-review-actions" aria-label={t('remoteLibrary')}>
              <MdButton variant="outlined" disabled={page === 1} onClick={() => commands.paginate(page - 1)}>
                {t('previousPage')}
              </MdButton>
              <span>{t('libraryPage', { page, pages })}</span>
              <MdButton variant="outlined" disabled={pages === page} onClick={() => commands.paginate(page + 1)}>
                {t('nextPage')}
              </MdButton>
            </nav>
          )}
        </div>
      </details>
    </section>
  )
}
