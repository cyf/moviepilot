import { Download, Search } from 'lucide-react'
import { MdButton, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import type { TranslateMusic } from './DetailControls'
import './music-acquisition.css'

export function AcquireSearch({
  recording,
  query,
  busy,
  disabled,
  edit,
  t,
}: {
  recording: boolean
  query: string
  busy: boolean
  disabled: boolean
  edit: (query: string) => void
  t: TranslateMusic
}) {
  return (
    <div className="music-acquire-search-row">
      <MdTextField
        containerClassName="music-acquire-query"
        label={t(recording ? 'recordingAcquisitionQuery' : 'musicAcquisitionQuery')}
        hint={t(recording ? 'recordingAcquisitionQueryHint' : 'musicAcquisitionQueryHint')}
        value={query}
        maxLength={200}
        disabled={disabled}
        onValueChange={edit}
      />
      <MdButton
        type="submit"
        variant="filled"
        icon={busy ? <MdSpinner /> : <Search size={16} />}
        disabled={busy || disabled}
      >
        {t(recording ? 'recordingAcquisitionSearch' : 'musicAcquisitionSearch')}
      </MdButton>
    </div>
  )
}

export function AcquireReview({
  recording,
  needsConsent,
  consent,
  busy,
  canSubmit,
  consentChanged,
  submit,
  t,
}: {
  recording: boolean
  needsConsent: boolean
  consent: boolean
  busy: boolean
  canSubmit: boolean
  consentChanged: (value: boolean) => void
  submit: () => void
  t: TranslateMusic
}) {
  return (
    <div className="music-acquire-review-actions">
      {needsConsent && (
        <MdCheckbox
          label={t(recording ? 'recordingAcquisitionCandidateConsent' : 'musicResourceCandidateConsent')}
          checked={consent}
          disabled={busy}
          onChange={consentChanged}
        />
      )}
      <MdButton
        variant="filled"
        icon={busy ? <MdSpinner /> : <Download size={16} />}
        disabled={!canSubmit}
        onClick={submit}
      >
        {t(recording ? 'recordingAcquisitionSubmit' : 'musicAcquisitionSubmit')}
      </MdButton>
    </div>
  )
}
