import { Check } from 'lucide-react'
import { HuePicker } from '@/features/settings/HuePicker'
import type { Appearance, Locale, Theme } from '@/shared/appearance'
import { MdButton, MdCard, MdSelect, MdSwitch, MdTextField } from '@/shared/material'
import { type Label, useLabels } from './messages'

export const settingsGroups = [
  'appearance',
  'servicesConnections',
  'storageOrganization',
  'automationRules',
  'systemBackups',
] as const
export type SettingsGroup = (typeof settingsGroups)[number]
export const modes = [
  { value: 'system', label: 'systemMode' },
  { value: 'light', label: 'lightMode' },
  { value: 'dark', label: 'darkMode' },
] as const satisfies ReadonlyArray<{ value: Theme; label: Label }>

export type SettingsDraft = { prowlarr: string; library: string; autoOrganize: boolean; memoryCache: boolean }

type Props = {
  appearance: Appearance
  setAppearance: (appearance: Appearance) => void
  draft: SettingsDraft
  setDraft: (draft: SettingsDraft) => void
  group: SettingsGroup
  setGroup: (group: SettingsGroup) => void
  focusHue: boolean
  saved: boolean
  save: () => void
}

export function Settings({
  appearance,
  setAppearance,
  draft,
  setDraft,
  group,
  setGroup,
  focusHue,
  saved,
  save,
}: Props) {
  const { t } = useLabels()
  return (
    <>
      <div className="page-heading">
        <h1 tabIndex={-1}>{t('settings')}</h1>
      </div>
      <div className="settings-layout">
        <div className="settings-tabs" role="tablist" aria-label={t('settings')}>
          {settingsGroups.map((id) => (
            <MdButton
              key={id}
              variant={group === id ? 'tonal' : 'text'}
              className="settings-tab-btn"
              aria-selected={group === id}
              onClick={() => setGroup(id)}
            >
              {t(id)}
            </MdButton>
          ))}
        </div>
        <MdCard variant="outlined" padding="lg" className="surface settings-panel" aria-label={t(group)}>
          {group === 'appearance' && (
            <>
              <div className="settings-fields">
                <MdSelect
                  label={t('theme')}
                  value={appearance.theme}
                  onValueChange={(value) => setAppearance({ ...appearance, theme: value as Theme })}
                >
                  {modes.map((mode) => (
                    <option key={mode.value} value={mode.value}>
                      {t(mode.label)}
                    </option>
                  ))}
                </MdSelect>
                <MdSelect
                  label={t('language')}
                  value={appearance.language}
                  onValueChange={(value) => setAppearance({ ...appearance, language: value as Locale })}
                >
                  <option value="en">English</option>
                  <option value="zh-Hans">简体中文</option>
                </MdSelect>
              </div>
              <HuePicker
                label={t('themeColorLabel')}
                resetLabel={t('resetHue')}
                value={appearance.hue}
                onChange={(hue) => setAppearance({ ...appearance, hue })}
                autoFocus={focusHue}
              />
            </>
          )}
          {group === 'servicesConnections' && (
            <MdTextField
              label="Prowlarr"
              type="url"
              value={draft.prowlarr}
              onValueChange={(value) => setDraft({ ...draft, prowlarr: value })}
            />
          )}
          {group === 'storageOrganization' && (
            <MdTextField
              label={t('libraryPath')}
              value={draft.library}
              onValueChange={(value) => setDraft({ ...draft, library: value })}
            />
          )}
          {group === 'automationRules' && (
            <MdSwitch
              label={t('autoOrganization')}
              checked={draft.autoOrganize}
              onChange={(checked) => setDraft({ ...draft, autoOrganize: checked })}
            />
          )}
          {group === 'systemBackups' && (
            <MdSwitch
              label={t('memoryCache')}
              checked={draft.memoryCache}
              onChange={(checked) => setDraft({ ...draft, memoryCache: checked })}
            />
          )}
          <div className="settings-actions">
            <MdButton variant="filled" icon={<Check size={16} />} onClick={save}>
              {t('saveAppearance')}
            </MdButton>
            {saved && <span role="status">{t('saved')}</span>}
          </div>
        </MdCard>
      </div>
    </>
  )
}
