import { RefreshCw, Search } from 'lucide-react'
import { ClassificationDetails } from '@/features/classification/ClassificationDetails'
import type { LibraryFile, Media, NfoImportPlan, NfoImportResult } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdBanner, MdButton, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import { displayPath } from '@/shared/path'
import { LibraryReview } from './LibraryReview'

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string

function titleId(media: Media) {
  const provider = media.provider ?? 'tmdb'
  const names = { tmdb: 'TMDB', imdb: 'IMDb', tvdb: 'TVDB', ani_list: 'AniList', bangumi: 'Bangumi', douban: 'Douban' }
  const id = provider === 'imdb' ? (media.imdb_id ?? media.id) : media.id
  return `${names[provider]} ${id}`
}

export function NfoImportView({
  available,
  busy,
  error,
  query,
  unidentified,
  files,
  selected,
  canSelectPage,
  page,
  pages,
  plans,
  history,
  jobs,
  commands,
  date,
  t,
}: {
  available: boolean
  busy: boolean
  error: string
  query: string
  unidentified: boolean
  files: LibraryFile[]
  selected: string[]
  canSelectPage: boolean
  page: number
  pages: number
  plans: NfoImportPlan[]
  history: NfoImportResult[]
  jobs: { id: string; title: string; state: string; detail: string; running: boolean }[]
  commands: {
    open: () => void
    filter: (value: string) => void
    setUnidentified: (value: boolean) => void
    select: (id: string, checked: boolean) => void
    selectPage: () => void
    clear: () => void
    preview: () => void
    changePage: (page: number) => void
    load: () => void
    review: (plan: NfoImportPlan) => void
    discard: (plan: NfoImportPlan) => void
    cancel: (id: string) => void
  }
  date: (value: string) => string
  t: Translate
}) {
  const title = t('nfoImportTitle')
  return (
    <section className="library-review-section" aria-label={title}>
      <details
        onToggle={(event) => {
          if (event.target === event.currentTarget && event.currentTarget.open) commands.open()
        }}
      >
        <summary>{title}</summary>
        <div className="library-review-content">
          {!available && <MdBanner tone="info">{t('errorDesktop')}</MdBanner>}
          {error && (
            <MdBanner tone="error">
              <span role="alert">{error}</span>
            </MdBanner>
          )}
          {available && (
            <>
              <div className="library-review-actions">
                <MdTextField
                  containerClassName="library-batch-search"
                  leadingIcon={<Search size={16} />}
                  aria-label={t('filterLibrary')}
                  placeholder={t('filterLibrary')}
                  value={query}
                  onValueChange={commands.filter}
                />
                <MdCheckbox
                  label={t('nfoImportOnlyUnidentified')}
                  checked={unidentified}
                  onChange={commands.setUnidentified}
                />
              </div>
              <div className="library-review-actions">
                <MdButton
                  variant="outlined"
                  disabled={busy || !files.length || !canSelectPage}
                  onClick={commands.selectPage}
                >
                  {t('nfoImportSelectPage')}
                </MdButton>
                <MdButton variant="text" disabled={busy || !selected.length} onClick={commands.clear}>
                  {t('nfoImportClear')}
                </MdButton>
                <MdButton variant="filled" disabled={busy || !selected.length} onClick={commands.preview}>
                  {t('nfoImportPreview', { count: selected.length })}
                </MdButton>
              </div>
              {!canSelectPage && <p className="library-review-muted">{t('nfoImportLimit')}</p>}
              {files.length ? (
                <ul className="library-review-list">
                  {files.map((file) => {
                    const checked = selected.includes(file.id)
                    return (
                      <li key={file.id}>
                        <MdCheckbox
                          label={
                            <span>
                              {file.path}
                              {file.library_item_id && <small>{t('identifiedFiles')}</small>}
                            </span>
                          }
                          checked={checked}
                          disabled={busy || (!checked && selected.length >= 200)}
                          onChange={(next) => commands.select(file.id, next)}
                        />
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="library-review-muted">{t('noLibraryMatches')}</p>
              )}
              {pages > 1 && (
                <nav className="library-review-actions" aria-label={title}>
                  <MdButton
                    variant="outlined"
                    disabled={busy || page <= 1}
                    onClick={() => commands.changePage(page - 1)}
                  >
                    {t('previousPage')}
                  </MdButton>
                  <span>{t('libraryPage', { page, pages })}</span>
                  <MdButton
                    variant="outlined"
                    disabled={busy || page >= pages}
                    onClick={() => commands.changePage(page + 1)}
                  >
                    {t('nextPage')}
                  </MdButton>
                </nav>
              )}
              <div className="library-review-actions">
                <MdButton variant="text" icon={<RefreshCw size={15} />} disabled={busy} onClick={commands.load}>
                  {t('nfoImportReload')}
                </MdButton>
              </div>
              {!!plans.length && <h3>{t('nfoImportPending')}</h3>}
              {plans.map((plan) => (
                <article className="library-review-row" key={plan.id}>
                  <span>
                    {t('nfoImportFileCount', { count: plan.entries.length })} · {date(plan.created_at)}
                  </span>
                  <div className="library-review-actions">
                    <MdButton variant="tonal" disabled={busy} onClick={() => commands.review(plan)}>
                      {t('nfoImportReview')}
                    </MdButton>
                    <MdButton variant="text" disabled={busy} onClick={() => commands.discard(plan)}>
                      {t('nfoImportDiscard')}
                    </MdButton>
                  </div>
                </article>
              ))}
              {!!history.length && <h3>{t('nfoImportHistory')}</h3>}
              {history.map((entry) => (
                <details key={entry.plan_id} className="nfo-history">
                  <summary>
                    {t('nfoImportDone', { count: entry.items.length })} · {date(entry.completed_at)}
                  </summary>
                  {entry.items.map((item) => (
                    <p className="library-review-muted" key={item.id}>
                      {item.media.title} · {titleId(item.media)} · {item.path}
                    </p>
                  ))}
                </details>
              ))}
              {jobs.map((job) => (
                <article key={job.id} className="library-review-row">
                  <div>
                    <strong>{job.title}</strong>
                    {job.detail && <p className="library-review-muted">{job.detail}</p>}
                  </div>
                  <div className="library-review-actions">
                    <MdBadge variant="tonal" tone="neutral">
                      {job.state}
                    </MdBadge>
                    {job.running && (
                      <MdButton variant="outlined" onClick={() => commands.cancel(job.id)}>
                        {t('cancelJob')}
                      </MdButton>
                    )}
                  </div>
                </article>
              ))}
            </>
          )}
        </div>
      </details>
    </section>
  )
}

export function NfoReviewView({
  plan,
  result,
  error,
  busy,
  approved,
  approve,
  close,
  execute,
  reason,
  t,
}: {
  plan: NfoImportPlan
  result: NfoImportResult | null
  error: string
  busy: boolean
  approved: string[]
  approve: (id: string, checked: boolean) => void
  close: () => void
  execute: () => void
  reason: (code: string) => string
  t: Translate
}) {
  return (
    <LibraryReview
      title={t('nfoImportReview')}
      busy={busy}
      close={close}
      actions={
        <>
          <MdButton variant="outlined" disabled={busy} onClick={close}>
            {t(result ? 'close' : 'cancel')}
          </MdButton>
          {!result && (
            <MdButton
              variant="filled"
              disabled={busy || !approved.length}
              icon={busy ? <MdSpinner /> : undefined}
              onClick={execute}
            >
              {t('nfoImportConfirm', { count: approved.length })}
            </MdButton>
          )}
        </>
      }
    >
      <p className="library-review-muted">{displayPath(plan.root)}</p>
      {error && (
        <MdBanner tone="error">
          <span role="alert">{error}</span>
        </MdBanner>
      )}
      {result && (
        <MdBanner tone="success">
          <span role="status">{t('nfoImportDone', { count: result.items.length })}</span>
        </MdBanner>
      )}
      <div>
        {plan.entries.map((entry) => (
          <article key={entry.file_id} className="library-review-entry">
            <MdCheckbox
              label={entry.path}
              checked={approved.includes(entry.file_id)}
              disabled={busy || !!result || !!entry.error_code || !entry.media}
              onChange={(checked) => approve(entry.file_id, checked)}
            />
            {entry.error_code && <p className="library-review-error">{reason(entry.error_code)}</p>}
            {entry.media && (
              <>
                <h3>
                  {entry.media.title} <small>{entry.media.year}</small>
                </h3>
                <p className="library-review-muted">
                  {t(entry.media.kind === 'tv' ? 'tv' : 'movies')} · {titleId(entry.media)}
                </p>
                {entry.season !== null && (
                  <p>{t('nfoImportEpisodes', { season: entry.season, episodes: entry.episodes.join(', ') })}</p>
                )}
                {entry.replaces && (
                  <p className="library-review-warning">
                    {t('nfoImportReplaces', { title: entry.replaces.title, id: titleId(entry.replaces) })}
                  </p>
                )}
                <ClassificationDetails snapshot={entry.classification} t={t} />
                <details>
                  <summary>{t('nfoImportMetadata')}</summary>
                  {entry.media.overview && <p>{entry.media.overview}</p>}
                  {entry.sources.map((source) => (
                    <p key={source} className="library-review-muted">
                      {source}
                    </p>
                  ))}
                </details>
              </>
            )}
          </article>
        ))}
      </div>
    </LibraryReview>
  )
}
