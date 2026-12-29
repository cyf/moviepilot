import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdBanner, MdButton, MdSpinner } from '@/shared/material'

type Props = {
  title: string
  subtitle: string
  actions?: ReactNode
  loading: boolean
  refreshing: boolean
  error: string
  refresh?: () => void
  dismiss: () => void
}

export function PageHeader({ title, subtitle, actions, loading, refreshing, error, refresh, dismiss }: Props) {
  const { t } = useTranslation()
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions}
        {refresh && (
          <MdButton
            variant="tonal"
            disabled={refreshing}
            icon={refreshing ? <MdSpinner aria-label={t('loading')} /> : <RefreshCw size={16} />}
            onClick={refresh}
          >
            {t('refresh')}
          </MdButton>
        )}
      </div>
      {error && (
        <MdBanner
          className="page-error"
          tone="error"
          title={t('actionFailed')}
          onDismiss={dismiss}
          dismissLabel={t('close')}
        >
          {error}
        </MdBanner>
      )}
      {loading && (
        <div className="page-loading" role="status" aria-live="polite">
          <MdSpinner aria-label={t('loading')} />
          <span>{t('loading')}</span>
        </div>
      )}
    </>
  )
}
