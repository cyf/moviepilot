import { RefreshCw } from 'lucide-react'
import type { Site, SiteStatisticsPolicy } from '@/shared/api/generated'
import { MdButton, MdCard, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import { SiteDialog, SiteError, type SiteTranslate } from './SiteDialog'

export function SiteStatistics({
  sites,
  aggregate,
  aggregateStatus,
  jobs,
  policy,
  selected,
  runningJob,
  eligible,
  busy,
  saved,
  error,
  interval,
  change,
  changeInterval,
  refresh,
  cancel,
  save,
  close,
  host,
  t,
}: {
  sites: Site[]
  aggregate: { label: string; value: string | number }[]
  aggregateStatus: string
  jobs: string[]
  policy: SiteStatisticsPolicy
  selected?: Site
  runningJob?: string | null
  eligible: string[]
  busy: boolean
  saved: boolean
  error: string
  interval: string
  change: (patch: Partial<SiteStatisticsPolicy>) => void
  changeInterval: (value: string) => void
  refresh: (siteIds: string[]) => void
  cancel: (job: string) => void
  save: () => void
  close: () => void
  host: (node: HTMLDivElement | null) => void
  t: SiteTranslate
}) {
  return (
    <>
      <MdCard variant="outlined" padding="md" className="site-stats-overview" aria-label={t('siteStats')}>
        <header className="site-stats-heading">
          <h2>{t('siteStats')}</h2>
          <MdButton
            variant="tonal"
            icon={<RefreshCw size={15} />}
            disabled={busy || !!jobs.length || !eligible.length}
            onClick={() => refresh(eligible)}
          >
            {t('siteStatsRefreshAll')}
          </MdButton>
        </header>
        {jobs.length > 0 && (
          <div className="site-row-actions">
            <div role="status" className="site-row-actions">
              <MdSpinner aria-label={t('siteStatsRunning')} />
              <span>{t('siteStatsRunning')}</span>
            </div>
            {jobs.map((job) => (
              <MdButton key={job} variant="outlined" disabled={busy} onClick={() => cancel(job)}>
                {t('cancelJob')}
              </MdButton>
            ))}
          </div>
        )}
        <section aria-label={t('siteStatsAggregate')} className="site-stats-summary">
          <dl className="aggregate-grid">
            {aggregate.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {aggregateStatus && <p className="site-secondary">{aggregateStatus}</p>}
        </section>
        <details className="site-stats-schedule">
          <summary>{t('siteStatsSchedule')}</summary>
          <form
            className="site-stats-policy"
            onSubmit={(event) => {
              event.preventDefault()
              save()
            }}
          >
            <MdCheckbox
              checked={policy.enabled}
              disabled={busy}
              label={t('siteStatsScheduled')}
              onChange={(checked) => change({ enabled: checked })}
            />
            <MdTextField
              label={t('siteStatsInterval')}
              type="number"
              min={30}
              max={10080}
              required
              disabled={busy}
              value={interval}
              onValueChange={changeInterval}
            />
            <fieldset className="site-stats-targets" disabled={busy}>
              <legend>{t('siteStatsTargets')}</legend>
              {sites.map(({ config }) => (
                <MdCheckbox
                  key={config.id}
                  checked={policy.site_ids.includes(config.id)}
                  label={config.enabled ? config.name : `${config.name} (${t('disabled')})`}
                  onChange={(checked) =>
                    change({
                      site_ids: checked
                        ? [...policy.site_ids, config.id]
                        : policy.site_ids.filter((id) => id !== config.id),
                    })
                  }
                />
              ))}
            </fieldset>
            <MdButton variant="filled" type="submit" disabled={busy || (policy.enabled && !policy.site_ids.length)}>
              {t('siteStatsSaveSchedule')}
            </MdButton>
            {saved && <p role="status">{t('siteStatsScheduleSaved')}</p>}
          </form>
        </details>
        {error && !selected && <SiteError>{error}</SiteError>}
      </MdCard>
      {selected && (
        <SiteDialog title={t('siteStatsTitle', { name: selected.config.name })} close={close} t={t}>
          <div className="site-row-actions">
            <MdButton
              variant="tonal"
              icon={<RefreshCw size={15} />}
              disabled={busy || !!jobs.length || !selected.config.enabled}
              onClick={() => refresh([selected.config.id])}
            >
              {t('siteStatsRefresh')}
            </MdButton>
            {runningJob && (
              <MdButton variant="outlined" disabled={busy} onClick={() => cancel(runningJob)}>
                {t('cancelJob')}
              </MdButton>
            )}
          </div>
          {runningJob && <p role="status">{t('siteStatsRunning')}</p>}
          {error && <SiteError>{error}</SiteError>}
          <div className="site-stats-detail" ref={host} />
        </SiteDialog>
      )}
    </>
  )
}
