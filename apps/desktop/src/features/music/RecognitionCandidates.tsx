import { ChevronRight, Fingerprint, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import type {
  CommandResults,
  MusicAlbum,
  MusicAlbumDetails,
  MusicArtist,
  MusicRecognitionReview,
} from '@/shared/api/generated'
import { AvatarArtwork, CoverArtwork, MdBanner, MdButton, MdTextField } from '@/shared/material'
import { MusicFeedback, MusicPagination, type TranslateMusic } from './DetailControls'
import { RecognitionIdentity } from './RecognitionIdentity'

type CandidatesProps = {
  enabled: boolean
  query: string
  setQuery: (value: string) => void
  search: (value: string | null, page?: number, fingerprint?: boolean) => void
  searchedQuery: string | null
  fingerprint: boolean
  allowFingerprint: boolean
  resultTitle: string
  results: CommandResults['music_recognition_candidates'] | null
  busy: boolean
  error: string
  retry: () => void
  review: (candidate: MusicRecognitionReview['candidate']) => void
  canBrowse: (source: MusicArtist['source'], id: string, kind: 'artist' | 'album') => boolean
  artist: (value: MusicArtist) => void
  album: (value: MusicAlbum) => void
  edition: (value: MusicAlbumDetails) => void
  t: TranslateMusic
}

function CandidateRow({
  name,
  label,
  disabled,
  artwork,
  children,
  choose,
}: {
  name: string
  label: string
  disabled: boolean
  artwork?: ReactNode
  children?: ReactNode
  choose: () => void
}) {
  return (
    <li>
      <button
        type="button"
        className="recognition-catalog-choice"
        aria-label={label}
        disabled={disabled}
        onClick={choose}
      >
        {artwork}
        <span className="recognition-catalog-label">
          <strong>{name}</strong>
          {children}
        </span>
        <ChevronRight size={16} aria-hidden />
      </button>
    </li>
  )
}

export function RecognitionCandidates(props: CandidatesProps) {
  const { t, results, enabled, busy } = props
  const typed = props.query.trim()
  const label = t('musicRecognitionSearch')
  return (
    <>
      <form
        className="recognition-search"
        onSubmit={(event) => {
          event.preventDefault()
          if (enabled && typed) props.search(typed)
        }}
      >
        <MdTextField
          label={label}
          maxLength={200}
          value={props.query}
          disabled={!enabled}
          onValueChange={props.setQuery}
        />
        <MdButton variant="filled" type="submit" icon={<Search size={16} />} disabled={!enabled || !typed}>
          {t('searchAction')}
        </MdButton>
      </form>
      <div className="recognition-actions">
        <MdButton variant="tonal" disabled={!enabled} onClick={() => props.search(null)}>
          {t('musicRecognitionTagged')}
        </MdButton>
        {props.allowFingerprint && (
          <>
            <MdButton
              variant="tonal"
              icon={<Fingerprint size={16} />}
              disabled={!enabled || busy}
              onClick={() => props.search(null, 1, true)}
            >
              {t('musicRecognitionFingerprint')}
            </MdButton>
            <p className="recognition-muted" id="recognition-fingerprint-help">
              {t('musicRecognitionFingerprintHint')}
            </p>
          </>
        )}
      </div>
      <MusicFeedback loading={busy} error={props.error} retry={props.retry} disabled={!enabled} t={t} />
      {results && (
        <section className="recognition-section" aria-label={props.resultTitle}>
          <h3>{props.resultTitle}</h3>
          {results.truncated && <MdBanner tone="warning">{t('musicRecognitionCandidatesPartial')}</MdBanner>}
          {!!results.proposals.length && (
            <section aria-label={t('musicRecognitionProposals')}>
              <h4>{t('musicRecognitionProposals')}</h4>
              <ul className="recognition-list">
                {results.proposals.map((candidate) => (
                  <li key={`${candidate.release.id}-${candidate.track.id}`} className="recognition-row">
                    <RecognitionIdentity candidate={candidate} compact t={t} />
                    <MdButton
                      variant="tonal"
                      data-release-id={candidate.release.id}
                      data-track-id={candidate.track.id}
                      aria-label={t('musicRecognitionReviewProposal', {
                        name: `${candidate.release.title} · ${candidate.track.title}`,
                      })}
                      disabled={!enabled}
                      onClick={() => props.review(candidate)}
                    >
                      {t('musicRecognitionReviewProposal', { name: candidate.track.title })}
                    </MdButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!(results.artists.length || results.albums.length || results.editions.length) && (
            <ul className="recognition-list">
              {results.artists.map((item) => (
                <CandidateRow
                  key={`artist-${item.source}-${item.id}`}
                  name={item.name}
                  label={t('musicRecognitionChooseArtist', { name: item.name })}
                  disabled={!enabled || !props.canBrowse(item.source, item.id, 'artist')}
                  artwork={<AvatarArtwork name={item.name} size="sm" />}
                  choose={() => props.artist(item)}
                />
              ))}
              {results.albums.map((item) => (
                <CandidateRow
                  key={`album-${item.source}-${item.id}`}
                  name={item.title}
                  label={t('musicRecognitionChooseAlbum', { name: `${item.artist_name} · ${item.title}` })}
                  disabled={!enabled || !props.canBrowse(item.source, item.id, 'album')}
                  artwork={
                    <div style={{ width: 36, flexShrink: 0 }}>
                      <CoverArtwork title={item.title} />
                    </div>
                  }
                  choose={() => props.album(item)}
                >
                  <p className="recognition-muted">{item.artist_name}</p>
                </CandidateRow>
              ))}
              {results.editions.map((item) => (
                <CandidateRow
                  key={`edition-${item.release_id ?? item.album.id}`}
                  name={item.album.title}
                  label={t('musicSelectEdition', {
                    name: `${item.album.title} · ${item.release_id ?? t('musicUnknown')}`,
                  })}
                  disabled={!enabled}
                  artwork={
                    <div style={{ width: 36, flexShrink: 0 }}>
                      <CoverArtwork title={item.album.title} />
                    </div>
                  }
                  choose={() => props.edition(item)}
                >
                  <p className="recognition-muted">
                    {item.selected_release?.date || t('musicUnknown')} · {item.release_id}
                  </p>
                </CandidateRow>
              ))}
            </ul>
          )}
          {!(
            busy ||
            results.proposals.length ||
            results.albums.length ||
            results.artists.length ||
            results.editions.length
          ) && <p className="recognition-muted">{t('musicRecognitionNoResults')}</p>}
          <MusicPagination
            page={results.page}
            pages={results.pages}
            label={label}
            disabled={busy || !enabled}
            change={(page) => props.search(props.searchedQuery, page, props.fingerprint)}
            t={t}
          />
        </section>
      )}
    </>
  )
}
