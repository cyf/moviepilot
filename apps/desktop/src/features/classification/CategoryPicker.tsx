import { useEffect, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { ClassificationCategory } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSelect } from '@/shared/material'

export function CategoryPicker({
  value,
  change,
  kind,
  label,
  emptyLabel,
  hint,
  disabled,
  t,
}: {
  value?: string | null
  change: (value: string | null) => void
  kind?: string
  label?: string
  emptyLabel?: string
  hint?: string
  disabled?: boolean
  t: (key: TranslationKey) => string
}) {
  const [revision, reload] = useState(0)
  const [categories, setCategories] = useState<ClassificationCategory[]>([])
  const [failure, setFailure] = useState<unknown>(null)
  useEffect(() => {
    const refresh = () => reload((current) => current + 1)
    window.addEventListener('classification-published', refresh)
    return () => window.removeEventListener('classification-published', refresh)
  }, [])
  useEffect(() => {
    let current = true
    void api({ type: 'classification_library' }).then(
      (library) => {
        if (!current) return
        setCategories(library?.state?.policy.categories ?? [])
        setFailure(null)
      },
      (error: unknown) => {
        if (current) setFailure(error)
      },
    )
    return () => {
      current = false
    }
  }, [revision])

  const available = categories.filter((category) => category.enabled && (!kind || category.media_kind === kind))
  return (
    <div className="category-picker">
      <MdSelect
        label={label ?? t('classificationOverride')}
        hint={hint ?? t('classificationOverrideHint')}
        disabled={disabled}
        value={value ?? ''}
        onValueChange={(next) => change(next || null)}
      >
        <option value="">{emptyLabel ?? t('classificationAutomatic')}</option>
        {value && !available.some((category) => category.id === value) && (
          <option value={value} disabled>
            {t('classificationUnavailable')} · {value}
          </option>
        )}
        {available.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name} · {t(category.media_kind === 'tv' ? 'tv' : 'movies')}
          </option>
        ))}
      </MdSelect>
      {failure != null && (
        <MdBanner
          tone="error"
          actions={
            <MdButton variant="text" onClick={() => reload((current) => current + 1)}>
              {t('refresh')}
            </MdButton>
          }
        >
          {errorMessage(failure)}
        </MdBanner>
      )}
    </div>
  )
}
