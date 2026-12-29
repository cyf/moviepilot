import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSpinner } from '@/shared/material'
import './music-details.css'

export type TranslateMusic = (key: TranslationKey, params?: Record<string, string | number>) => string

export function MusicFeedback({
  loading,
  error,
  retry,
  disabled,
  t,
}: {
  loading: boolean
  error: string
  retry: () => void
  disabled?: boolean
  t: TranslateMusic
}) {
  return (
    <>
      {loading && <MdSpinner className="music-detail-loading" aria-label={t('loading')} />}
      {error && (
        <MdBanner
          tone="error"
          actions={
            <MdButton variant="text" disabled={disabled} onClick={retry}>
              {t('browseRetry')}
            </MdButton>
          }
        >
          {error}
        </MdBanner>
      )}
    </>
  )
}

export function MusicPagination({
  page,
  pages,
  label,
  disabled,
  change,
  t,
}: {
  page: number
  pages: number
  label: string
  disabled?: boolean
  change: (page: number) => void
  t: TranslateMusic
}) {
  if (pages <= 1) return null
  return (
    <nav className="music-detail-pagination" aria-label={label}>
      <MdButton variant="outlined" disabled={disabled || page <= 1} onClick={() => change(page - 1)}>
        {t('previousPage')}
      </MdButton>
      <span>{t('browsePage', { page, pages })}</span>
      <MdButton variant="outlined" disabled={disabled || page >= pages} onClick={() => change(page + 1)}>
        {t('nextPage')}
      </MdButton>
    </nav>
  )
}
