import { useState } from 'react'
import type { TranslationKey } from '@/shared/i18n'
import { MdSelect, MdTextField } from '@/shared/material'
import './editor-fields.css'

export function ScheduleFields({
  value,
  systemHours,
  change,
  t,
}: {
  value: number | null
  systemHours?: number
  change: (value: number | null) => void
  t: (key: TranslationKey, named?: Record<string, number>) => string
}) {
  const [unit, setUnit] = useState<'minutes' | 'hours'>(() =>
    value != null && (value < 60 || value % 60 !== 0) ? 'minutes' : 'hours',
  )
  const hours = unit === 'hours'
  const factor = hours ? 60 : 1
  return (
    <div className="subscription-schedule">
      <MdSelect
        label={t('subscriptionSchedule')}
        hint={value == null && systemHours ? t('subscriptionScheduleInherited', { hours: systemHours }) : undefined}
        value={value == null ? 'system' : 'custom'}
        onValueChange={(next) => {
          setUnit('hours')
          change(next === 'system' ? null : 24 * 60)
        }}
      >
        <option value="system">{t('subscriptionScheduleSystem')}</option>
        <option value="custom">{t('subscriptionScheduleCustom')}</option>
      </MdSelect>
      {value != null && (
        <div className="form-grid">
          <MdTextField
            label={t('subscriptionScheduleValue')}
            required
            type="number"
            min={hours ? 1 : 5}
            max={hours ? 8760 : 525600}
            step={1}
            value={value ? String(value / factor) : ''}
            onValueChange={(next) => change(Number(next) * factor)}
          />
          <MdSelect
            label={t('subscriptionScheduleUnit')}
            value={unit}
            onValueChange={(next) => {
              if (next === 'hours') {
                setUnit('hours')
                change(Math.max(1, Math.ceil(value / 60)) * 60)
              } else {
                setUnit('minutes')
              }
            }}
          >
            <option value="hours">{t('subscriptionScheduleHours')}</option>
            <option value="minutes">{t('subscriptionScheduleMinutes')}</option>
          </MdSelect>
        </div>
      )}
      <small>{t('subscriptionScheduleHint')}</small>
    </div>
  )
}
