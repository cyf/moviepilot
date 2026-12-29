import { Download, Search } from 'lucide-react'
import type { SubtitleResult } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdBanner, MdButton, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import './subtitle-search.css'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string

export function SubtitleSearchView({
  inLibrary,
  desktop,
  configured,
  canSearch,
  providers,
  provider,
  language,
  site,
  query,
  applied,
  downloaded,
  results,
  error,
  busy,
  page,
  pageSize,
  setProvider,
  setQuery,
  setLanguage,
  settings,
  search,
  download,
  t,
}: {
  inLibrary: boolean
  desktop: boolean
  configured: boolean
  canSearch: boolean
  providers: { id: string; name: string }[]
  provider: string
  language: string
  site: boolean
  query: string
  applied: string
  downloaded: string
  results: SubtitleResult[]
  error: string
  busy: number | null
  page: number
  pageSize: number
  setProvider: (id: string) => void
  setQuery: (value: string) => void
  setLanguage: (value: string) => void
  settings: () => void
  search: (page: number) => void
  download: (item: SubtitleResult) => void
  t: Translate
}) {
  const active = busy !== null
  const ready = desktop && canSearch && !active && !!query.trim()
  const content = (
    <>
      {!canSearch && (
        <MdBanner
          tone="info"
          actions={
            <MdButton variant="tonal" onClick={settings}>
              {t('openSettings')}
            </MdButton>
          }
        >
          {t('subtitleSearchNeedsKey')}
        </MdBanner>
      )}
      <form
        className="subtitle-search-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) search(1)
        }}
      >
        {!!providers.length && (
          <MdSelect label={t('subtitleSearchSource')} value={provider} disabled={active} onValueChange={setProvider}>
            {configured && <option value="">OpenSubtitles</option>}
            {providers.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </MdSelect>
        )}
        <MdTextField
          label={t('subtitleSearchQuery')}
          containerClassName="subtitle-query"
          value={query}
          maxLength={200}
          disabled={!canSearch || active}
          placeholder={t('subtitleSearchPlaceholder')}
          required
          onValueChange={setQuery}
        />
        {!site && (
          <MdTextField
            label={t('subtitleSearchLanguage')}
            value={language}
            maxLength={16}
            disabled={!configured || active}
            placeholder={t('subtitleDefaultLanguagePlaceholder')}
            onValueChange={setLanguage}
          />
        )}
        <MdButton
          variant="filled"
          type="submit"
          disabled={!ready}
          icon={busy === 0 ? <MdSpinner /> : <Search size={15} />}
        >
          {t('subtitleSearchAction')}
        </MdButton>
      </form>
      {error && (
        <MdBanner tone="error">
          <span role="alert">{error}</span>
        </MdBanner>
      )}
      {applied && <p className="subtitle-muted">{t('subtitleSearchPage', { query: applied, page })}</p>}
      {results.length ? (
        <div className="subtitle-results">
          {results.map((item) => (
            <article key={item.file_id}>
              <div>
                <strong>{item.file_name}</strong>
                <p className="subtitle-muted">
                  {item.language || t('subtitleUnknownLanguage')} ·{' '}
                  {t('subtitleDownloadCount', { count: item.downloads })}
                </p>
              </div>
              <MdButton
                variant="tonal"
                disabled={active}
                icon={busy === item.file_id ? <MdSpinner /> : <Download size={15} />}
                aria-label={t(inLibrary ? 'subtitleSaveFile' : 'subtitleDownloadFile', { name: item.file_name })}
                onClick={() => download(item)}
              >
                {t(inLibrary ? 'subtitleSaveToLibrary' : 'subtitleDownload')}
              </MdButton>
            </article>
          ))}
        </div>
      ) : (
        applied && !active && !error && <EmptyIllustration kind="search" description={t('subtitleSearchEmpty')} />
      )}
      {downloaded && (
        <MdBanner tone="success">
          <span role="status">{t(inLibrary ? 'subtitleSaved' : 'subtitleDownloaded', { name: downloaded })}</span>
        </MdBanner>
      )}
      {applied && (page > 1 || results.length === pageSize) && (
        <nav className="library-pagination" aria-label={t('subtitleSearchTitle')}>
          <MdButton variant="outlined" disabled={active || page <= 1} onClick={() => search(page - 1)}>
            {t('previousPage')}
          </MdButton>
          <span>{t('subtitleSearchPageNumber', { page })}</span>
          <MdButton
            variant="outlined"
            disabled={active || results.length < pageSize || page >= 20}
            onClick={() => search(page + 1)}
          >
            {t('nextPage')}
          </MdButton>
        </nav>
      )}
    </>
  )
  return inLibrary ? (
    <div className="subtitle-search-content">{content}</div>
  ) : (
    <details className="subtitle-search">
      <summary>{t('subtitleSearchTitle')}</summary>
      <div className="subtitle-search-content">{content}</div>
    </details>
  )
}
