import { FilePenLine } from 'lucide-react'
import type { MusicTaggingCoverSource, MusicTagPolicy } from '@/shared/api/generated'
import { CoverArtwork, MdBanner, MdButton, MdSelect, MdTextField } from '@/shared/material'
import type { TranslateMusic } from './DetailControls'
import './tagging-policy.css'

const policies: MusicTagPolicy[] = ['skip', 'missing_only', 'overwrite']

export function TaggingFields({
  textPolicy,
  coverPolicy,
  coverSource,
  coverPath,
  coverUrl,
  coverValid,
  canPreview,
  setText,
  setCover,
  setSource,
  setPath,
  t,
}: {
  textPolicy: MusicTagPolicy
  coverPolicy: MusicTagPolicy
  coverSource: MusicTaggingCoverSource
  coverPath: string
  coverUrl: string | null
  coverValid: boolean
  canPreview: boolean
  setText: (value: MusicTagPolicy) => void
  setCover: (value: MusicTagPolicy) => void
  setSource: (value: MusicTaggingCoverSource) => void
  setPath: (value: string) => void
  t: TranslateMusic
}) {
  const title = t('musicTaggingPolicies')
  const options = policies.map((policy) => (
    <option key={policy} value={policy}>
      {t(`musicTaggingPolicy_${policy}`)}
    </option>
  ))
  return (
    <section className="tagging-fields" aria-label={title}>
      <h3>{title}</h3>
      <div className="tagging-fields-grid">
        <MdSelect
          label={t('musicTaggingTextPolicy')}
          value={textPolicy}
          onValueChange={(value) => setText(value as MusicTagPolicy)}
        >
          {options}
        </MdSelect>
        <MdSelect
          label={t('musicTaggingCoverPolicy')}
          value={coverPolicy}
          onValueChange={(value) => setCover(value as MusicTagPolicy)}
        >
          {options}
        </MdSelect>
      </div>
      <MdSelect
        label={t('musicTaggingCoverSource')}
        hint={coverPolicy === 'skip' ? undefined : t(`musicTaggingCoverSourceHint_${coverSource}`)}
        value={coverSource}
        disabled={coverPolicy === 'skip'}
        onValueChange={(value) => setSource(value === 'release' ? 'release' : 'local')}
      >
        <option value="local">{t('musicTaggingCoverSource_local')}</option>
        <option value="release">{t('musicTaggingCoverSource_release')}</option>
      </MdSelect>
      {coverSource === 'local' && (
        <MdTextField
          label={t('musicTaggingCoverPath')}
          hint={coverPolicy === 'skip' ? undefined : t('musicTaggingCoverHint')}
          value={coverPath}
          maxLength={4096}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!coverValid}
          disabled={coverPolicy === 'skip'}
          onValueChange={setPath}
        />
      )}
      {coverSource === 'release' && coverPolicy !== 'skip' && coverUrl && (
        <div className="tagging-cover-source" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 48, flexShrink: 0 }}>
            <CoverArtwork src={coverUrl} title={t('musicTaggingCoverArchiveReady')} />
          </div>
          <div>
            <strong>{t('musicTaggingCoverArchiveReady')}</strong>
            <p>{coverUrl}</p>
          </div>
        </div>
      )}
      {!coverValid && (
        <MdBanner tone="error">
          {t(coverSource === 'release' ? 'musicTaggingCoverArchiveSelectEdition' : 'musicTaggingCoverAbsolute')}
        </MdBanner>
      )}
      <MdButton type="submit" variant="filled" icon={<FilePenLine size={16} />} disabled={!canPreview}>
        {t('musicTaggingPreview')}
      </MdButton>
    </section>
  )
}
