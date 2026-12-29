import type { Site } from '@/shared/api/generated'
import { component, desktopStrings } from '@/shared/controller'
import { MdBadge, MdCard, SiteFavicon } from '@/shared/material'
import SiteActions from './SiteActions'
import SiteRssButton from './SiteRssButton'

function siteFaviconUrl(url: string): string | null {
  try {
    return new URL('/favicon.ico', url).toString()
  } catch {
    return null
  }
}

const SiteRow = component<
  {
    site: Site
    busy: string
    loginAvailable: boolean
    signingIn: boolean
    rssAvailable: boolean
    typeName: string
    budgetLabel: string
    retryDate: string
    failures: number
    checkedAt: string
    failure: string
  } & { onLogin?: (...args: []) => unknown } & { onSaveLogin?: (...args: []) => unknown } & {
    onStatistics?: (...args: []) => unknown
  } & { onTest?: (...args: []) => unknown } & { onEdit?: (...args: []) => unknown } & {
    onToggle?: (...args: []) => unknown
  } & { onRemove?: (...args: []) => unknown } & { onRefresh?: (...args: []) => unknown }
>((_scope, props) => {
  const { t } = desktopStrings()
  return () => {
    const renderedSite = props.site
    const renderedTypeName = props.typeName
    const renderedBudgetLabel = props.budgetLabel
    const renderedRetryDate = props.retryDate
    const renderedFailures = props.failures
    const renderedCheckedAt = props.checkedAt
    const renderedFailure = props.failure
    const renderedBusy = props.busy
    const renderedLoginAvailable = props.loginAvailable
    const renderedSigningIn = props.signingIn
    const renderedRssAvailable = props.rssAvailable
    return (
      <MdCard variant="outlined" padding="md" className={'site-card'}>
        <div className={'record-main'}>
          <div className={'section-heading'}>
            <SiteFavicon src={siteFaviconUrl(renderedSite.config.url)} name={renderedSite.config.name} size={32} />
            <h3>{renderedSite.config.name}</h3>
            <MdBadge variant="tonal" tone={renderedSite.config.enabled ? 'success' : 'neutral'}>
              {t(renderedSite.config.enabled ? 'enabled' : 'disabled')}
            </MdBadge>
          </div>
          <p className={'file-path'}>{renderedSite.config.url}</p>
          <p className={'helper'}>
            {renderedTypeName}
            {' · '}
            {t('sitePriorityValue', { priority: renderedSite.config.priority })}
          </p>
        </div>
        <div className="site-health">
          <p className={'helper'}>{t(renderedSite.credential_saved ? 'credentialSaved' : 'siteNoCredentials')}</p>
          {renderedBudgetLabel ? (
            <p className={'helper'}>
              <MdBadge variant="outlined" tone="primary">
                {renderedBudgetLabel}
              </MdBadge>
              {renderedRetryDate ? (
                <>
                  {' · '}
                  {t('siteSearchBudgetRetry', { date: renderedRetryDate })}
                </>
              ) : null}
            </p>
          ) : null}
          {renderedFailures ? (
            <p className="helper site-failures">{t('siteSearchBudgetFailures', { count: renderedFailures })}</p>
          ) : null}
          {renderedCheckedAt ? <p className={'helper'}>{t('siteCheckedAt', { date: renderedCheckedAt })}</p> : null}
          {renderedFailure ? (
            <p className={'feed-error'}>{renderedFailure}</p>
          ) : renderedSite.last_results !== null ? (
            <p className={'helper'}>
              {t('siteResultCount', { count: renderedSite.last_results })}
              {renderedSite.truncated ? (
                <>
                  {' · '}
                  {t('siteMoreResults')}
                </>
              ) : null}
            </p>
          ) : null}
        </div>
        <div className={'site-row-actions'}>
          <SiteActions
            site={renderedSite}
            busy={renderedBusy}
            loginAvailable={renderedLoginAvailable}
            signingIn={renderedSigningIn}
            onLogin={() => {
              props.onLogin?.()
            }}
            onSaveLogin={() => {
              props.onSaveLogin?.()
            }}
            onStatistics={() => {
              props.onStatistics?.()
            }}
            onTest={() => {
              props.onTest?.()
            }}
            onEdit={() => {
              props.onEdit?.()
            }}
            onToggle={() => {
              props.onToggle?.()
            }}
            onRemove={() => {
              props.onRemove?.()
            }}
          />
          {renderedRssAvailable ? (
            <SiteRssButton
              site={renderedSite}
              disabled={!!renderedBusy}
              onRefresh={() => {
                props.onRefresh?.()
              }}
            />
          ) : null}
        </div>
      </MdCard>
    )
  }
})
export default SiteRow
