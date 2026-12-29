import { RefreshCw, Save, Trash2 } from 'lucide-react'
import type {
  CommandResults,
  MusicAlbumDetails,
  MusicArtist,
  MusicCueTrackBinding,
  MusicLibraryFile,
  MusicRecognitionReview,
  MusicTrack,
} from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdField, MdRadio, MdSelect } from '@/shared/material'
import { MusicFeedback, type TranslateMusic } from './DetailControls'
import { MusicDialog } from './MusicDialog'
import { PlanApproval } from './PlanApproval'
import { RecognitionCandidates } from './RecognitionCandidates'
import { RecognitionIdentity } from './RecognitionIdentity'

type RecognitionViewProps = {
  observed: MusicLibraryFile
  tags: Record<'title' | 'artists' | 'album', string>
  state: CommandResults['music_recognition'] | null
  stateBusy: boolean
  stateError: string
  notice: string
  cueTracks: readonly { number: number; title: string }[]
  cueWarning: string
  selectedCueTrack: number | null
  selectedTrackId: string
  setCueTrack: (number: number) => void
  cueHost: (element: HTMLDivElement | null) => void
  artistHost: (element: HTMLDivElement | null) => void
  editionsHost: (element: HTMLDivElement | null) => void
  comparisonHost: (element: HTMLDivElement | null) => void
  browsedArtist: MusicArtist | null
  album: MusicAlbumDetails | null
  albumBusy: boolean
  albumError: string
  discs: readonly { number: number; tracks: MusicTrack[] }[]
  chooseTrack: (track: MusicTrack) => void
  showPreview: boolean
  review: MusicRecognitionReview | null
  reviewBusy: boolean
  reviewError: string
  selectedReview: boolean
  expired: boolean
  approved: boolean
  correction: boolean
  removeApproved: boolean
  mutating: boolean
  canRemove: boolean
  canSave: boolean
  mutationError: string
  canRetryMutation: boolean
  setApproved: (checked: boolean) => void
  setCorrection: (checked: boolean) => void
  setRemoveApproved: (checked: boolean) => void
  reload: () => void
  retryState: () => void
  retryAlbum: () => void
  retryMutation: () => void
  preview: () => void
  save: () => void
  remove: () => void
  removeCue: (binding: MusicCueTrackBinding) => void
  close: () => void
  date: (date: string) => string
  candidates: React.ComponentProps<typeof RecognitionCandidates>
  t: TranslateMusic
}

const trackNumber = (number: number) => String(number).padStart(2, '0')

export function RecognitionView(props: RecognitionViewProps) {
  const { observed, tags, state, t, album, review } = props
  const binding = state?.binding
  const enabled = props.candidates.enabled
  const facts = [
    [t('musicAudioTag_title'), tags.title],
    [t('musicAudioTag_artists'), tags.artists],
    [t('musicAudioTag_album'), tags.album],
    [
      t('musicLibraryStatus'),
      `${t(`musicAudioAvailability_${observed.availability}`)} · ${t(`musicAudioStatus_${observed.evidence.status}`)}`,
    ],
    [
      t('musicLibraryMeasured'),
      [
        observed.evidence.properties?.codec.toUpperCase(),
        observed.evidence.properties?.quality && t(`musicAudioQuality_${observed.evidence.properties.quality}`),
      ]
        .filter(Boolean)
        .join(' · '),
    ],
    [t('musicLibraryRecordingIds'), observed.evidence.identity.recording_ids.join(' · ')],
    [t('musicLibraryReleaseTrackIds'), observed.evidence.identity.release_track_ids.join(' · ')],
    [t('musicLibraryReleaseIds'), observed.evidence.identity.release_ids.join(' · ')],
    [t('musicLibraryReleaseGroupIds'), observed.evidence.identity.release_group_ids.join(' · ')],
  ].filter(([, value]) => value)
  const reviewLocked = !enabled || !review?.can_confirm || props.expired || !props.selectedReview
  const summaryLabel = t('musicRecognitionObserved')
  const currentLabel = t('musicRecognitionCurrent')
  const cueLabel = t('musicCueChooseExactTrack')
  return (
    <MusicDialog title={t('musicRecognition')} closeLabel={t('close')} close={props.close}>
      <div className="recognition-heading">
        <p className="recognition-muted recognition-file-path">{observed.path}</p>
        <MdButton
          variant="tonal"
          icon={<RefreshCw size={16} />}
          disabled={props.stateBusy || props.mutating}
          onClick={props.reload}
        >
          {t('musicRecognitionReload')}
        </MdButton>
      </div>
      <MusicFeedback loading={props.stateBusy} error={props.stateError} retry={props.retryState} t={t} />
      {props.notice && <MdBanner tone="success">{props.notice}</MdBanner>}
      <section className="recognition-section" aria-label={summaryLabel}>
        <h3>{summaryLabel}</h3>
        <dl className="recognition-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {observed.evidence.cue && <div ref={props.cueHost} />}
        {props.cueTracks.length > 1 && (
          <MdSelect
            label={cueLabel}
            containerClassName="recognition-cue-select"
            value={props.selectedCueTrack != null ? String(props.selectedCueTrack) : ''}
            onValueChange={(value) => props.setCueTrack(Number(value))}
            disabled={!enabled}
          >
            {props.cueTracks.map(({ number, title }) => (
              <option key={number} value={number}>
                {trackNumber(number)} · {title}
              </option>
            ))}
          </MdSelect>
        )}
        {props.cueTracks.length > 0 && props.selectedCueTrack != null && (
          <MdBanner tone="info">
            {t('musicCueExactTrack', { number: trackNumber(props.selectedCueTrack) })}. {t('musicCueExactTrackHint')}
          </MdBanner>
        )}
        {props.cueWarning && <MdBanner tone="warning">{props.cueWarning}</MdBanner>}
      </section>
      <section className="recognition-section" aria-label={currentLabel}>
        <h3>{currentLabel}</h3>
        {state?.binding_stale && <MdBanner tone="warning">{t('musicRecognitionStale')}</MdBanner>}
        {binding ? (
          <>
            <RecognitionIdentity candidate={binding.candidate} t={t} />
            {binding.cue_track_number != null && (
              <p>{t('musicCueExactTrack', { number: trackNumber(binding.cue_track_number) })}</p>
            )}
            <p className="recognition-muted">
              {t('musicRecognitionSelectedAt', { date: props.date(binding.selected_at) })}
            </p>
            {binding.correction && <p className="recognition-muted">{t('musicRecognitionCorrectionSaved')}</p>}
            {binding.previous_binding_id && (
              <p className="recognition-muted">{t('musicRecognitionPrevious', { id: binding.previous_binding_id })}</p>
            )}
            <PlanApproval
              discard
              approved={props.removeApproved}
              locked={!enabled}
              ready={props.canRemove}
              confirmation={t('musicRecognitionRemoveConfirm')}
              label={t('musicRecognitionRemove')}
              setApproved={props.setRemoveApproved}
              apply={props.remove}
            />
          </>
        ) : (
          !props.stateBusy &&
          !state?.cue_bindings?.length && <p className="recognition-muted">{t('musicRecognitionUnbound')}</p>
        )}
        {!!state?.cue_bindings?.length && (
          <div className="cue-track-bindings">
            {state.cue_bindings.map(({ binding, stale }) => (
              <article key={binding.id} className="recognition-row">
                <div>
                  <h4>{t('musicCueExactTrack', { number: trackNumber(binding.cue_track_number) })}</h4>
                  <RecognitionIdentity candidate={binding.candidate} compact t={t} />
                  {stale && <p className="recognition-muted">{t('musicRecognitionStale')}</p>}
                </div>
                <MdButton
                  variant="outlined"
                  icon={<Trash2 size={16} />}
                  disabled={props.mutating}
                  onClick={() => props.removeCue(binding)}
                >
                  {t('musicCueTrackRemove')}
                </MdButton>
              </article>
            ))}
          </div>
        )}
      </section>
      <RecognitionCandidates {...props.candidates} />
      {props.browsedArtist && (
        <section className="recognition-section">
          <h3>{props.browsedArtist.name}</h3>
          <fieldset className="recognition-fieldset" disabled={!enabled}>
            <div ref={props.artistHost} />
          </fieldset>
        </section>
      )}
      <MusicFeedback
        loading={props.albumBusy}
        error={props.albumError}
        retry={props.retryAlbum}
        disabled={!enabled}
        t={t}
      />
      {album && (
        <section className="recognition-section" aria-label={t('musicRecognitionAlbum')}>
          <h3>{album.album.title}</h3>
          {!album.tracks_complete && <MdBanner tone="warning">{t('musicRecognitionTrackListPartial')}</MdBanner>}
          <fieldset className="recognition-fieldset" disabled={!enabled}>
            <div ref={props.editionsHost} />
          </fieldset>
          <MdField label={t('musicRecognitionTrack')}>
            <div className="mp-radio-group" role="radiogroup">
              {props.discs.map(({ number, tracks }) => (
                <section key={number} aria-label={t('musicDiscTracks', { number })}>
                  <h4>{t('musicDisc', { number })}</h4>
                  {tracks.map((track) => (
                    <MdRadio
                      className="recognition-track-option"
                      key={track.id}
                      name="recognition-track"
                      value={track.id}
                      checked={props.selectedTrackId === track.id}
                      disabled={!enabled || props.albumBusy}
                      onSelect={() => props.chooseTrack(track)}
                      label={
                        <span>
                          <strong>
                            {track.number} · {track.title}
                          </strong>
                          <span className="recognition-muted"> {track.artist_name || t('musicUnknown')}</span>
                          {props.candidates.results?.fingerprint_recording_id &&
                            track.recording_id === props.candidates.results.fingerprint_recording_id && (
                              <span className="recognition-muted"> · {t('musicRecognitionFingerprintMatch')}</span>
                            )}
                        </span>
                      }
                    />
                  ))}
                </section>
              ))}
            </div>
          </MdField>
          {!album.tracks.length && <p className="recognition-muted">{t('musicRecognitionNoTracks')}</p>}
        </section>
      )}
      {props.showPreview && (
        <div className="recognition-actions">
          <MdButton variant="filled" disabled={!enabled || props.albumBusy || props.reviewBusy} onClick={props.preview}>
            {t('musicRecognitionPreview')}
          </MdButton>
        </div>
      )}
      <MusicFeedback
        loading={props.reviewBusy}
        error={props.reviewError}
        retry={props.preview}
        disabled={!enabled}
        t={t}
      />
      {review && (
        <section className="recognition-section" data-review-id={review.id} aria-label={t('musicRecognitionReview')}>
          <h3>{t('musicRecognitionReview')}</h3>
          <section aria-label={t('musicRecognitionMetadata')}>
            <RecognitionIdentity candidate={review.candidate} t={t} />
          </section>
          <div ref={props.comparisonHost} />
          {[
            !review.can_confirm && t('musicRecognitionBlocked'),
            props.expired && t('musicRecognitionExpired'),
            !props.selectedReview && t('musicRecognitionSourceChanged'),
          ]
            .filter(Boolean)
            .map((warning) => (
              <MdBanner key={String(warning)} tone="warning">
                {warning}
              </MdBanner>
            ))}
          <div className="recognition-approval">
            <MdCheckbox
              checked={props.approved}
              disabled={reviewLocked}
              onChange={props.setApproved}
              label={t('musicRecognitionConfirm')}
            />
            {review.requires_correction && (
              <MdCheckbox
                checked={props.correction}
                disabled={reviewLocked}
                onChange={props.setCorrection}
                label={t('musicRecognitionCorrection')}
              />
            )}
            <MdButton variant="filled" icon={<Save size={16} />} disabled={!props.canSave} onClick={props.save}>
              {t('musicRecognitionSave')}
            </MdButton>
          </div>
        </section>
      )}
      <MusicFeedback
        loading={false}
        error={props.mutationError}
        retry={props.retryMutation}
        disabled={!props.canRetryMutation}
        t={t}
      />
    </MusicDialog>
  )
}
