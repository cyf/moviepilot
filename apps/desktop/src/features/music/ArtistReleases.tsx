import { ChevronRight } from 'lucide-react'
import type { MusicAlbum, MusicAlbumType, MusicArtistAlbumPage } from '@/shared/api/generated'
import { CoverArtwork, EmptyIllustration, MdButton, MdCheckbox, MdSelect } from '@/shared/material'
import { MusicFeedback, MusicPagination, type TranslateMusic } from './DetailControls'

const releaseTypes: MusicAlbumType[] = [
  'all',
  'album',
  'single',
  'ep',
  'broadcast',
  'other',
  'compilation',
  'soundtrack',
  'live',
  'remix',
]

export function ArtistReleases({
  result,
  type,
  selected,
  busy,
  pending,
  error,
  load,
  retry,
  toggle,
  open,
  clear,
  subscribe,
  t,
}: {
  result: MusicArtistAlbumPage | null
  type: MusicAlbumType
  selected: ReadonlyMap<string, MusicAlbum>
  busy: boolean
  pending?: boolean
  error: string
  load: (page: number, type: MusicAlbumType | null) => void
  retry: () => void
  toggle: (album: MusicAlbum, checked: boolean) => void
  open: (album: MusicAlbum) => void
  clear: () => void
  subscribe: () => void
  t: TranslateMusic
}) {
  const title = t('musicArtistCatalog')
  return (
    <section className="music-detail-section" aria-label={title} aria-busy={busy}>
      <div className="music-detail-heading-row">
        <h3>{title}</h3>
        <div className="music-release-type">
          <MdSelect
            label={t('musicAlbumType')}
            value={type}
            disabled={pending}
            onValueChange={(value) => load(1, value === 'all' ? null : (value as MusicAlbumType))}
          >
            {releaseTypes.map((value) => (
              <option key={value} value={value}>
                {t(`musicType_${value}`)}
              </option>
            ))}
          </MdSelect>
        </div>
      </div>
      <MusicFeedback loading={busy} error={error} retry={retry} disabled={pending} t={t} />
      {result && <p className="music-detail-muted">{t('musicCatalogResults', { count: result.total })}</p>}
      {selected.size > 0 && (
        <div className="music-selection">
          <span>{t('musicArtistSelected', { count: selected.size })}</span>
          <MdButton variant="text" disabled={pending} onClick={clear}>
            {t('clear')}
          </MdButton>
          <MdButton variant="filled" disabled={busy || pending} onClick={subscribe}>
            {t('musicArtistSubscribeSelected')}
          </MdButton>
          <small>{t('musicArtistSubscribeHint')}</small>
        </div>
      )}
      {result?.albums.length ? (
        <ul className="music-detail-list">
          {result.albums.map((album) => (
            <li key={album.id} className="music-artist-release">
              <MdCheckbox
                aria-label={t('musicArtistSelectAlbum', { title: album.title })}
                checked={selected.has(album.id)}
                disabled={pending || busy || (!selected.has(album.id) && selected.size >= 50)}
                onChange={(checked) => toggle(album, checked)}
              />
              <button
                type="button"
                className="music-artist-release-button"
                disabled={pending}
                onClick={() => open(album)}
              >
                <div style={{ width: 40, flexShrink: 0 }}>
                  <CoverArtwork title={album.title} />
                </div>
                <span className="music-detail-row-copy">
                  <strong>{album.title}</strong>
                  {album.release_date && <small>{album.release_date}</small>}
                </span>
                <ChevronRight size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !busy && !error && <EmptyIllustration kind="music" title={t('musicCatalogEmpty')} />
      )}
      {result && (
        <MusicPagination
          page={result.page}
          pages={result.pages}
          label={title}
          disabled={busy || pending}
          change={(page) => load(page, result.album_type)}
          t={t}
        />
      )}
    </section>
  )
}
