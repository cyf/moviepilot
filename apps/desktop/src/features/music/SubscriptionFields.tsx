import { Check } from 'lucide-react'
import type { MusicRecordingSubscriptionConfig, MusicSubscriptionConfig } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import type { TranslateMusic } from './DetailControls'
import './music-subscriptions.css'

type SharedFields = Pick<
  MusicRecordingSubscriptionConfig,
  | 'enabled'
  | 'query'
  | 'source'
  | 'interval_minutes'
  | 'min_seeders'
  | 'text_match_mode'
  | 'required'
  | 'excluded'
  | 'allow_upgrades'
  | 'upgrade_until_score'
>
export type EditableSubscription = SharedFields & Pick<Partial<MusicSubscriptionConfig>, 'server_policy'>

export function SubscriptionFields({
  config,
  recording,
  editorKey,
  change,
  t,
}: {
  config: EditableSubscription
  recording: boolean
  editorKey: string
  change: (patch: Partial<EditableSubscription>) => void
  t: TranslateMusic
}) {
  return (
    <div className="music-editor-fields">
      <MdCheckbox
        checked={config.enabled}
        label={t('musicSubscriptionEnable')}
        onChange={(checked) => change({ enabled: checked })}
      />
      <MdTextField
        label={t('musicSubscriptionQuery')}
        hint={t(recording ? 'recordingSubscriptionQueryHint' : 'musicSubscriptionQueryHint')}
        value={config.query}
        maxLength={200}
        onValueChange={(value) => change({ query: value })}
      />
      <div className="music-editor-grid">
        <MdSelect
          label={t('musicSubscriptionSource')}
          value={config.source}
          onValueChange={(value) => change({ source: value as SharedFields['source'] })}
        >
          <option value="search">{t('source_search')}</option>
          <option value="rss">{t('source_rss')}</option>
          <option value="both">{t('source_both')}</option>
        </MdSelect>
        <MdTextField
          label={t('musicSubscriptionInterval')}
          type="number"
          min={5}
          max={525600}
          step={1}
          value={config.interval_minutes?.toString() ?? ''}
          placeholder={t('musicSubscriptionInherited')}
          onChange={(event) => change({ interval_minutes: finiteNumber(event.currentTarget.valueAsNumber) })}
        />
        {config.source !== 'search' && <p className="music-editor-hint">{t('musicSubscriptionScheduleHint')}</p>}
      </div>
      {!recording && (
        <MdSelect
          label={t('musicServerPolicy')}
          hint={t('musicServerPolicyHint')}
          value={config.server_policy ?? 'ignore'}
          onValueChange={(value) => change({ server_policy: value as MusicSubscriptionConfig['server_policy'] })}
        >
          {(['album', 'edition', 'ignore'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`musicServerPolicy_${value}`)}
            </option>
          ))}
        </MdSelect>
      )}
      <div className="music-editor-grid">
        <MdTextField
          label={t('musicSubscriptionSeeders')}
          key={editorKey}
          type="number"
          min={0}
          max={4294967295}
          step={1}
          defaultValue={String(config.min_seeders)}
          required
          onChange={(event) => {
            const min_seeders = finiteNumber(event.currentTarget.valueAsNumber)
            if (min_seeders != null) change({ min_seeders })
          }}
        />
        <MdSelect
          label={t('musicSubscriptionTextMode')}
          value={config.text_match_mode}
          onValueChange={(value) => change({ text_match_mode: value === 'regex' ? 'regex' : 'terms' })}
        >
          <option value="terms">{t('musicSubscriptionTerms')}</option>
          <option value="regex">{t('musicSubscriptionRegex')}</option>
        </MdSelect>
        <MdTextField
          label={t('musicSubscriptionRequired')}
          value={config.required}
          maxLength={2000}
          onValueChange={(value) => change({ required: value })}
        />
        <MdTextField
          label={t('musicSubscriptionExcluded')}
          value={config.excluded}
          maxLength={2000}
          onValueChange={(value) => change({ excluded: value })}
        />
      </div>
      <MdCheckbox
        checked={config.allow_upgrades}
        label={t('musicSubscriptionUpgrades')}
        onChange={(checked) => change({ allow_upgrades: checked })}
      />
      {config.allow_upgrades && (
        <MdTextField
          label={t('musicSubscriptionUpgradeScore')}
          hint={t(recording ? 'recordingSubscriptionUpgradeHint' : 'musicSubscriptionUpgradeHint')}
          type="number"
          min={1}
          max={100}
          step={1}
          value={config.upgrade_until_score?.toString() ?? ''}
          onChange={(event) => change({ upgrade_until_score: finiteNumber(event.currentTarget.valueAsNumber) })}
        />
      )}
    </div>
  )
}

function finiteNumber(value: number) {
  return Number.isFinite(value) ? value : null
}

export function SubscriptionSave({
  saving,
  stale,
  error,
  cancel,
  t,
}: {
  saving: boolean
  stale: boolean
  error: string
  cancel: () => void
  t: TranslateMusic
}) {
  return (
    <div className="music-editor-footer">
      {error && <MdBanner tone="error">{error}</MdBanner>}
      <div className="music-subscription-actions">
        <MdButton variant="outlined" disabled={saving} onClick={cancel}>
          {t('cancel')}
        </MdButton>
        <MdButton
          type="submit"
          variant="filled"
          icon={saving ? <MdSpinner /> : <Check size={16} />}
          disabled={stale || saving}
        >
          {t('save')}
        </MdButton>
      </div>
    </div>
  )
}
