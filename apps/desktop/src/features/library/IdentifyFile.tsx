import { Check, Search } from 'lucide-react'
import type { Media } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSelect, MdSpinner, MdTextField, PosterArtwork } from '@/shared/material'
import { LibraryReview } from './LibraryReview'

export function IdentifyFile({
  path,
  query,
  kind,
  season,
  episodes,
  remote,
  busy,
  searched,
  candidates,
  selected,
  error,
  setQuery,
  setKind,
  setSeason,
  setEpisodes,
  search,
  choose,
  confirm,
  close,
  t,
}: {
  path: string
  query: string
  kind: string
  season: number
  episodes: string
  remote: boolean
  busy: boolean
  searched: boolean
  candidates: Media[]
  selected: number | undefined
  error: string
  setQuery: (query: string) => void
  setKind: (kind: string) => void
  setSeason: (season: number) => void
  setEpisodes: (episodes: string) => void
  search: () => void
  choose: (media: Media) => void
  confirm: () => void
  close: () => void
  t: (key: TranslationKey) => string
}) {
  return (
    <LibraryReview
      title={t('identifyFile')}
      busy={busy}
      close={close}
      actions={
        <>
          <MdButton variant="outlined" disabled={busy} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton variant="filled" disabled={busy || selected === undefined} onClick={confirm}>
            {t('confirmFileMatch')}
          </MdButton>
        </>
      }
    >
      <p className="library-review-muted">{path}</p>
      <form
        className="library-identify-search"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy && query.trim()) search()
        }}
      >
        <MdTextField value={query} aria-label={t('searchMedia')} disabled={busy} required onValueChange={setQuery} />
        <MdSelect value={kind} aria-label={t('workflowMediaType')} disabled={busy} onValueChange={setKind}>
          <option value="movie">{t('movies')}</option>
          <option value="tv">{t('tv')}</option>
        </MdSelect>
        <MdButton
          type="submit"
          variant="tonal"
          disabled={busy || !query.trim()}
          icon={busy ? <MdSpinner /> : <Search size={15} />}
        >
          {t('searchAction')}
        </MdButton>
      </form>
      {searched && !candidates.length && <p role="status">{t('noResults')}</p>}
      {!!candidates.length && (
        <ul className="library-review-list library-identify-results">
          {candidates.map((media) => (
            <li key={media.id}>
              <MdButton
                variant={media.id === selected ? 'tonal' : 'text'}
                aria-label={[media.title, media.year].filter(Boolean).join(' ')}
                aria-pressed={media.id === selected}
                disabled={busy}
                icon={media.id === selected ? <Check size={16} /> : undefined}
                trailingIcon
                onClick={() => choose(media)}
              >
                <span className="library-identify-poster">
                  <PosterArtwork src={media.poster} title={media.title} kind={media.kind === 'tv' ? 'tv' : 'movie'} />
                </span>
                <span>
                  <strong>{media.title}</strong>
                  {media.year && <small> {media.year}</small>}
                </span>
              </MdButton>
            </li>
          ))}
        </ul>
      )}
      {kind === 'tv' && !remote && (
        <div className="library-identify-episodes">
          <MdTextField
            label={t('season')}
            type="number"
            value={Number.isFinite(season) ? String(season) : ''}
            min={0}
            max={99}
            required
            disabled={busy}
            onChange={(event) => setSeason(event.currentTarget.valueAsNumber)}
          />
          <MdTextField
            label={t('fileEpisodes')}
            hint={t('fileEpisodesHint')}
            value={episodes}
            placeholder="1,2,3"
            required
            disabled={busy}
            onValueChange={setEpisodes}
          />
        </div>
      )}
      {error && (
        <MdBanner tone="error">
          <span role="alert">{error}</span>
        </MdBanner>
      )}
    </LibraryReview>
  )
}
