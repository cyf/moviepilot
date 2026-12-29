import { Contrast, Languages, Palette } from 'lucide-react'
import { useId } from 'react'
import type { Appearance, Locale, Theme } from '@/shared/appearance'
import type { TranslationKey } from '@/shared/i18n'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdSelect } from '@/shared/material'
import { HuePicker } from './HuePicker'
import './appearance.css'

const themeLabels: Record<Theme, TranslationKey> = { system: 'systemTheme', light: 'light', dark: 'dark' }

export function AppearanceFields({
  appearance,
  focusHue,
  setTheme,
  setLanguage,
  setHue,
}: {
  appearance: Appearance
  focusHue: boolean
  setTheme: (theme: Theme) => void
  setLanguage: (language: Locale) => void
  setHue: (hue: number) => void
}) {
  const { t } = useTranslation()
  const themeId = useId()
  const languageId = useId()
  const hueId = useId()
  return (
    <div className="appearance-controls">
      <div className="setting-row">
        <Contrast size={20} aria-hidden />
        <label className="setting-row-label" htmlFor={themeId}>
          {t('theme')}
        </label>
        <MdSelect
          id={themeId}
          value={appearance.theme}
          onValueChange={(value) => {
            if (Object.hasOwn(themeLabels, value)) setTheme(value as Theme)
          }}
        >
          {Object.entries(themeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </MdSelect>
      </div>
      <div className="setting-row">
        <Languages size={20} aria-hidden />
        <label className="setting-row-label" htmlFor={languageId}>
          {t('language')}
        </label>
        <MdSelect
          id={languageId}
          value={appearance.language}
          onValueChange={(value) => {
            if (value === 'en' || value === 'zh-Hans') setLanguage(value)
          }}
        >
          <option value="en" lang="en">
            English
          </option>
          <option value="zh-Hans" lang="zh-Hans">
            简体中文
          </option>
        </MdSelect>
      </div>
      <div className="setting-row theme-color-field">
        <Palette size={20} aria-hidden />
        <label className="setting-row-label" htmlFor={hueId}>
          {t('themeColor')}
        </label>
        <HuePicker
          controlId={hueId}
          value={appearance.hue}
          onChange={setHue}
          label={t('themeColor')}
          resetLabel={t('resetThemeColor')}
          autoFocus={focusHue}
        />
      </div>
    </div>
  )
}
