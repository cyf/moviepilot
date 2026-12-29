import { Check } from 'lucide-react'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdButton, MdCheckbox, MdSpinner } from '@/shared/material'
import './settings-controls.css'

export function SaveSettings({ saving }: { saving: boolean }) {
  const { t } = useTranslation()
  return (
    <MdButton
      type="submit"
      variant="filled"
      className="settings-submit"
      disabled={saving}
      icon={saving ? <MdSpinner aria-label={t('saving')} /> : <Check size={16} />}
    >
      {t(saving ? 'saving' : 'save')}
    </MdButton>
  )
}

export function MemoryCache({ value, change }: { value: boolean; change: (value: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <div className="memory-cache">
      <MdCheckbox checked={value} label={t('memoryCache')} onChange={change} />
      <p id="memory-cache-hint">{t('memoryCacheHint')}</p>
    </div>
  )
}
