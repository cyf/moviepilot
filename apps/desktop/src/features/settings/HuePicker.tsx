import { RotateCcw } from 'lucide-react'
import { useEffect, useId } from 'react'
import { defaultHue, maxHue, minHue, normalizeHue } from '@/shared/appearance'
import type { TranslationKey } from '@/shared/i18n'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdIconButton, MdSlider } from '@/shared/material'
import './hue-picker.css'

const HUE_PRESETS: readonly { hue: number; labelKey: TranslationKey }[] = [
  { hue: 250, labelKey: 'hueOcean' },
  { hue: 275, labelKey: 'hueIndigo' },
  { hue: 185, labelKey: 'hueTeal' },
  { hue: 150, labelKey: 'hueEmerald' },
  { hue: 75, labelKey: 'hueAmber' },
  { hue: 25, labelKey: 'hueCoral' },
  { hue: 350, labelKey: 'hueRose' },
  { hue: 305, labelKey: 'hueViolet' },
]

export function HuePicker({
  value,
  onChange,
  label,
  resetLabel,
  autoFocus = false,
  controlId,
}: {
  value: number
  onChange: (hue: number) => void
  label: string
  resetLabel: string
  autoFocus?: boolean
  controlId?: string
}) {
  const { t } = useTranslation()
  const generatedId = useId()
  const id = controlId ?? generatedId
  const hue = normalizeHue(value)

  useEffect(() => {
    if (autoFocus) document.getElementById(id)?.focus()
  }, [autoFocus, id])

  const controls = (
    <div className="hue-controls">
      <span className="hue-live-swatch" style={{ backgroundColor: `oklch(0.65 0.17 ${hue})` }} aria-hidden="true" />
      <output className="theme-color-value" htmlFor={id}>
        {hue}°
      </output>
      <MdIconButton
        className="theme-color-reset"
        icon={<RotateCcw size={15} />}
        aria-label={resetLabel}
        title={resetLabel}
        disabled={hue === defaultHue}
        onClick={() => onChange(defaultHue)}
      />
    </div>
  )

  return (
    <div className={controlId ? 'theme-color-picker theme-color-inline' : 'theme-color-picker'}>
      {!controlId && (
        <div className="hue-label">
          <label htmlFor={id}>{label}</label>
          {controls}
        </div>
      )}
      <div className="hue-picker-main">
        <div className="theme-color-track">
          <div className="hue-colors" aria-hidden="true">
            {Array.from({ length: 24 }, (_, index) => (
              <span key={index * 15} style={{ backgroundColor: `oklch(0.72 0.16 ${index * 15})` }} />
            ))}
          </div>
          <MdSlider
            id={id}
            min={minHue}
            max={maxHue}
            step={1}
            value={hue}
            className="theme-color-slider"
            onValueChange={onChange}
          />
        </div>
        {controlId && controls}
      </div>
      <fieldset className="hue-presets" aria-label={label}>
        {HUE_PRESETS.map((preset) => {
          const active = hue === preset.hue
          const presetName = t(preset.labelKey)
          return (
            <button
              key={preset.hue}
              type="button"
              className={`hue-preset-chip${active ? ' active' : ''}`}
              title={`${presetName} (${preset.hue}°)`}
              aria-label={`${presetName} ${preset.hue}°`}
              aria-pressed={active}
              onClick={() => onChange(preset.hue)}
            >
              <span className="hue-preset-dot" style={{ backgroundColor: `oklch(0.65 0.17 ${preset.hue})` }} />
              {!controlId && <span className="hue-preset-name">{presetName}</span>}
            </button>
          )
        })}
      </fieldset>
      <div className="hue-tonal-preview" aria-hidden="true">
        <span className="hue-tone-swatch primary" />
        <span className="hue-tone-swatch primary-container" />
        <span className="hue-tone-swatch secondary-container" />
        <span className="hue-tone-swatch tertiary-container" />
      </div>
    </div>
  )
}
