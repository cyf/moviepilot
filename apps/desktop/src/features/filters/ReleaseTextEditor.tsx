import { useMemo, useRef, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { ReleaseFilterPreview, ReleaseFilterPreviewRequest, TextMatchMode } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSelect, MdTextarea, MdTextField } from '@/shared/material'
import './release-filter.css'

type Preview = {
  request: ReleaseFilterPreviewRequest
  result?: ReleaseFilterPreview
  error?: string
  busy: boolean
}

export function ReleaseTextEditor({
  mode,
  required,
  excluded,
  changeMode,
  changeRequired,
  changeExcluded,
  t,
}: {
  mode: TextMatchMode
  required: string
  excluded: string
  changeMode: (mode: TextMatchMode) => void
  changeRequired: (value: string) => void
  changeExcluded: (value: string) => void
  t: (key: TranslationKey) => string
}) {
  const [title, setTitle] = useState('Example.2026.1080p.WEB-DL')
  const [description, setDescription] = useState('')
  const [labels, setLabels] = useState('')
  const request = useMemo(
    () => ({
      text_match_mode: mode,
      required,
      excluded,
      title,
      description,
      labels: labels
        .split('\n')
        .map((label) => label.trim())
        .filter(Boolean),
    }),
    [mode, required, excluded, title, description, labels],
  )
  const [preview, setPreview] = useState<Preview>()
  const latest = useRef<ReleaseFilterPreviewRequest | undefined>(undefined)
  const current = preview?.request === request ? preview : undefined
  const regex = mode === 'regex'

  async function runPreview() {
    if (!desktop || latest.current === request) return
    latest.current = request
    setPreview({ request, busy: true })
    try {
      const result = await api({ type: 'preview_release_filter', args: { request } })
      if (latest.current === request) setPreview({ request, result, busy: false })
    } catch (error) {
      if (latest.current === request) setPreview({ request, error: errorMessage(error), busy: false })
    } finally {
      if (latest.current === request) latest.current = undefined
    }
  }

  return (
    <fieldset className="release-text-filter release-filter">
      <legend>{t('releaseTextRules')}</legend>
      <MdSelect
        label={t('releaseTextMode')}
        hint={t(regex ? 'releaseTextRegexHint' : 'releaseTextTermsHint')}
        value={mode}
        onValueChange={(value) => changeMode(value === 'regex' ? 'regex' : 'terms')}
      >
        <option value="terms">{t('releaseTextTerms')}</option>
        <option value="regex">{t('releaseTextRegex')}</option>
      </MdSelect>
      <div className="form-grid">
        <MdTextField
          label={t('required')}
          value={required}
          maxLength={4000}
          spellCheck={false}
          placeholder={regex ? '(?=.*1080p)(?=.*WEB[ .-]?DL)' : '1080p, WEB-DL'}
          onValueChange={changeRequired}
        />
        <MdTextField
          label={t('excluded')}
          value={excluded}
          maxLength={4000}
          spellCheck={false}
          placeholder={regex ? '\\b(CAM|TS)\\b' : 'CAM, TS'}
          onValueChange={changeExcluded}
        />
      </div>
      <details>
        <summary>{t('releaseTextPreview')}</summary>
        <div className="release-text-preview">
          <MdTextField
            label={t('releaseTextSampleTitle')}
            value={title}
            maxLength={8192}
            spellCheck={false}
            onValueChange={setTitle}
          />
          {regex && (
            <>
              <MdTextarea
                label={t('releaseTextSampleDescription')}
                value={description}
                rows={2}
                maxLength={16384}
                onValueChange={setDescription}
              />
              <MdTextarea
                label={t('releaseTextSampleLabels')}
                hint={t('releaseTextLabelsHint')}
                value={labels}
                rows={2}
                maxLength={8192}
                onValueChange={setLabels}
              />
            </>
          )}
          <div>
            <MdButton
              type="button"
              variant="tonal"
              disabled={current?.busy || !desktop}
              onClick={() => void runPreview()}
            >
              {t(current?.busy ? 'working' : 'releaseTextTest')}
            </MdButton>
          </div>
          {current?.error && <MdBanner tone="error">{current.error}</MdBanner>}
          {current?.result && (
            <output aria-live="polite">
              <strong>{t(current.result.matches ? 'releaseTextAccepted' : 'releaseTextRejected')}</strong>
              <span>
                {t('releaseTextIncludeResult')} ·{' '}
                {t(current.result.required_match ? 'releaseTextPassed' : 'releaseTextFailed')}
              </span>
              <span>
                {t('releaseTextExcludeResult')} ·{' '}
                {t(current.result.excluded_match ? 'releaseTextMatched' : 'releaseTextNotMatched')}
              </span>
            </output>
          )}
          <p className="helper">{t('releaseTextPreviewHint')}</p>
        </div>
      </details>
    </fieldset>
  )
}
