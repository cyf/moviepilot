import { useLayoutEffect, useRef, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { RecognitionPreview } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdCard, MdTextarea, MdTextField } from '@/shared/material'
import './words.css'

interface Props {
  words: string
  groups: string
  global?: boolean
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
  updateWords: (text: string) => void
  updateGroups: (text: string) => void
}

const lines = (value: string) => (value ? value.split(/\r?\n/) : [])

export function Words({ words, groups, global = false, t, updateWords, updateGroups }: Props) {
  const [title, setTitle] = useState('Alias.S01E01.1080p.WEB-DL')
  const [description, setDescription] = useState('')
  const [result, setResult] = useState<RecognitionPreview>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)

  useLayoutEffect(() => {
    setResult(undefined)
    setError(undefined)
    setBusy(false)
    return () => {
      generation.current++
    }
  }, [words, groups, title, description, global])

  async function preview() {
    const ticket = ++generation.current
    setBusy(true)
    setError(undefined)
    setResult(undefined)
    try {
      const response = await api({
        type: 'preview_recognition',
        args: {
          request: {
            title,
            description,
            words: lines(words),
            inherit: !global,
            ...(global ? { release_groups: lines(groups) } : {}),
          },
        },
      })
      if (ticket === generation.current) setResult(response)
    } catch (failure) {
      if (ticket === generation.current) setError(failure)
    } finally {
      if (ticket === generation.current) setBusy(false)
    }
  }

  return (
    <MdCard variant="filled" padding="md" className="recognition-words-card">
      <fieldset className="recognition-words mp-recognition-words">
        <legend>{t(global ? 'recognitionGlobalWords' : 'recognitionOverride')}</legend>
        <MdTextarea
          label={t('recognitionWords')}
          hint={!global ? t('recognitionInherited') : undefined}
          value={words}
          rows={4}
          spellCheck={false}
          autoComplete="off"
          onValueChange={updateWords}
        />
        {global && (
          <MdTextarea
            label={t('recognitionReleaseGroups')}
            value={groups}
            rows={4}
            spellCheck={false}
            autoComplete="off"
            onValueChange={updateGroups}
          />
        )}
        <details className="recognition-details">
          <summary>{t('recognitionTry')}</summary>
          <div className="recognition-preview-fields">
            <p className="recognition-hint">{t('recognitionHint')}</p>
            <p className="recognition-hint recognition-syntax">{t('recognitionSyntax')}</p>
            <p className="recognition-hint">{t('recognitionLimits')}</p>
            <MdTextField label={t('recognitionSampleTitle')} value={title} onValueChange={setTitle} maxLength={32768} />
            <MdTextField
              label={t('recognitionSampleDescription')}
              value={description}
              onValueChange={setDescription}
              maxLength={32768}
            />
            <div>
              <MdButton type="button" variant="tonal" disabled={busy} onClick={() => void preview()}>
                {t(busy ? 'working' : 'recognitionPreview')}
              </MdButton>
            </div>
            {!!error && <MdBanner tone="error">{errorMessage(error)}</MdBanner>}
            {result && (
              <output className="recognition-result" aria-live="polite">
                <strong>{t('recognitionTransformedTitle')}</strong>
                <code>{result.title}</code>
                {result.description && (
                  <>
                    <strong>{t('recognitionTransformedDescription')}</strong>
                    <code>{result.description}</code>
                  </>
                )}
                <span>
                  {result.applied_lines.length
                    ? t('recognitionApplied', { lines: result.applied_lines.join(', ') })
                    : t('recognitionNoApplied')}
                </span>
                {result.recognition.release_group && (
                  <>
                    <strong>{t('recognitionReleaseGroup')}</strong>
                    <code>{result.recognition.release_group}</code>
                  </>
                )}
                <span>
                  {t('recognitionResult', {
                    title: result.recognition.title,
                    season: result.recognition.season ?? '—',
                    episodes: result.recognition.episodes.join(', ') || '—',
                  })}
                </span>
              </output>
            )}
          </div>
        </details>
      </fieldset>
    </MdCard>
  )
}
