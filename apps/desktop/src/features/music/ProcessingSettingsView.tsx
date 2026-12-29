import { RefreshCw, Save } from 'lucide-react'
import type { MusicProcessingPolicy, MusicTagPolicy } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdSelect, MdSpinner, MdTextarea, MdTextField } from '@/shared/material'
import { displayPath } from '@/shared/path'
import type { TranslateMusic } from './DetailControls'
import './processing-settings.css'

export function ProcessingSettingsView({
  policy,
  revision,
  roots,
  setRoots,
  update,
  tagPolicies,
  enabling,
  approved,
  setApproved,
  notice,
  error,
  canSave,
  saving,
  loading,
  save,
  reload,
  t,
}: {
  policy: MusicProcessingPolicy | null
  revision: string
  roots: string
  setRoots: (roots: string) => void
  update: (values: Partial<MusicProcessingPolicy>) => void
  tagPolicies: readonly MusicTagPolicy[]
  enabling: boolean
  approved: boolean
  setApproved: (approved: boolean) => void
  notice: string
  error: string
  canSave: boolean
  saving: boolean
  loading: boolean
  save: () => void
  reload: () => void
  t: TranslateMusic
}) {
  if (!policy && !error) return null
  return (
    <section className="processing-settings music-processing-settings" aria-label={t('musicProcessing')}>
      <div className="recognition-heading">
        <h2>{t('musicProcessing')}</h2>
        {revision && (
          <p className="helper music-processing-revision">
            {t('musicProcessingPolicyRevision')} · <code>{revision}</code>
          </p>
        )}
      </div>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {policy && (
        <>
          <div className="processing-settings-row">
            <MdCheckbox
              checked={policy.enabled}
              onChange={(checked) => update({ enabled: checked })}
              label={t('musicProcessingEnabled')}
            />
          </div>
          <div className="processing-settings-row">
            <MdTextarea
              label={t('musicProcessingRoots')}
              hint={t('musicProcessingRootsHint')}
              value={roots}
              rows={3}
              maxLength={32768}
              spellCheck={false}
              onValueChange={setRoots}
            />
            <MdTextField
              label={t('musicProcessingDestination')}
              hint={t('musicProcessingDestinationHint')}
              value={displayPath(policy.destination_root)}
              maxLength={4096}
              spellCheck={false}
              onValueChange={(value) => update({ destination_root: value })}
            />
          </div>
          <div className="processing-settings-row">
            <MdTextarea
              label={t('musicProcessingTemplate')}
              hint={t('musicProcessingTemplateHint')}
              value={policy.template}
              rows={2}
              maxLength={4096}
              spellCheck={false}
              onValueChange={(value) => update({ template: value })}
            />
            <MdSelect
              label={t('musicProcessingTagPolicy')}
              value={policy.tag_policy}
              onValueChange={(value) => update({ tag_policy: value as MusicTagPolicy })}
            >
              {tagPolicies.map((policy) => (
                <option key={policy} value={policy}>
                  {t(`musicProcessingTag_${policy}`)}
                </option>
              ))}
            </MdSelect>
            <div className="processing-settings-toggles">
              <MdCheckbox
                label={t('musicProcessingCompanions')}
                checked={policy.include_companions}
                onChange={(checked) => update({ include_companions: checked })}
              />
              <MdCheckbox
                label={t('musicProcessingRefreshServers')}
                checked={policy.refresh_media_servers}
                onChange={(checked) => update({ refresh_media_servers: checked })}
              />
            </div>
          </div>
          {enabling && (
            <div className="processing-settings-row">
              <p>{t('musicProcessingAuthorization')}</p>
              <MdCheckbox label={t('musicProcessingApproveEnable')} checked={approved} onChange={setApproved} />
            </div>
          )}
        </>
      )}
      <div className="processing-settings-actions">
        {policy && (
          <MdButton
            variant="filled"
            icon={saving ? <MdSpinner /> : <Save size={16} />}
            disabled={!canSave}
            onClick={save}
          >
            {t('musicProcessingSave')}
          </MdButton>
        )}
        <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={saving || loading} onClick={reload}>
          {t('musicProcessingReloadPolicy')}
        </MdButton>
      </div>
      {notice && <MdBanner tone="success">{notice}</MdBanner>}
    </section>
  )
}
