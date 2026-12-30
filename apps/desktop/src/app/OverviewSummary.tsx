import { ArrowRight, ChevronRight, Compass, Download, FolderOpen, History, Link2, Server, Tv } from 'lucide-react'
import type { Dashboard, Job } from '@/shared/api/generated'
import { jobTitle, type TranslationKey } from '@/shared/i18n'
import { BackdropHero, EmptyIllustration, MdBadge, MdButton, MdCard } from '@/shared/material'
import type { Page } from './navigation'
import './overview.css'

const highlights = [
  { field: 'subscriptions', label: 'subscribedTitles', page: 'subscriptions', icon: Tv, tone: 'primary' },
  { field: 'library_items', label: 'libraryFiles', page: 'library', icon: FolderOpen, tone: 'secondary' },
  { field: 'active_jobs', label: 'activeJobs', page: 'downloads', icon: Download, tone: 'tertiary' },
] as const

export type OverviewService = { name: string; ready: boolean }

export function OverviewDetails({
  jobs,
  services,
  date,
  state,
  t,
}: {
  jobs: Dashboard['recent_jobs']
  services: OverviewService[]
  date: (value: string) => string
  state: (value: Job['state']) => string
  t: (key: TranslationKey) => string
}) {
  return (
    <div className="overview-details">
      <MdCard variant="filled" padding="lg" className="overview-detail">
        <div className="overview-detail-header">
          <History size={18} aria-hidden />
          <h2>{t('recentActivity')}</h2>
        </div>
        {jobs.length ? (
          <ul>
            {jobs.map((job) => (
              <li key={job.id}>
                <div className="overview-activity">
                  <strong>{jobTitle(job)}</strong>
                  <span>{date(job.created_at)}</span>
                </div>
                <MdBadge tone={job.state === 'failed' ? 'error' : job.state === 'completed' ? 'success' : 'primary'}>
                  {state(job.state)}
                </MdBadge>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyIllustration kind="workflows" description={t('noActivity')} className="overview-empty" />
        )}
      </MdCard>
      <MdCard variant="filled" padding="lg" className="overview-detail">
        <div className="overview-detail-header">
          <Server size={18} aria-hidden />
          <h2>{t('services')}</h2>
        </div>
        <ul>
          {services.map(({ name, ready }) => (
            <li key={name}>
              <span>{name}</span>
              <MdBadge tone={ready ? 'success' : 'neutral'} variant={ready ? 'tonal' : 'outlined'}>
                {ready ? t('connectionConfigured') : t('credentialMissing')}
              </MdBadge>
            </li>
          ))}
        </ul>
      </MdCard>
    </div>
  )
}

export function OverviewSummary({
  dashboard,
  configured,
  readyServices,
  totalServices,
  navigate,
  t,
}: {
  dashboard: Dashboard
  configured: boolean
  readyServices: number
  totalServices: number
  navigate: (page: Page) => void
  t: (key: TranslationKey) => string
}) {
  return (
    <section className="overview-summary" aria-label={t('overview')}>
      <BackdropHero
        className="overview-hero"
        badges={
          <MdBadge tone={configured ? 'success' : 'warning'}>
            {readyServices}/{totalServices} {t('services')}
          </MdBadge>
        }
        title={configured ? t('overviewHeroTitle') : t('connectionSetup')}
        subtitle={configured ? t('setupDescription') : t('connectionSetupHint')}
        actions={
          <>
            <MdButton
              variant="filled"
              icon={configured ? <Compass size={16} /> : <Link2 size={16} />}
              onClick={() => navigate(configured ? 'discover' : 'settingsConnections')}
            >
              {t(configured ? 'browse' : 'openSettings')}
            </MdButton>
            <MdButton
              variant="tonal"
              trailingIcon
              icon={<ArrowRight size={16} />}
              onClick={() => navigate(configured ? 'subscriptions' : 'discover')}
            >
              {t(configured ? 'subscriptions' : 'browse')}
            </MdButton>
          </>
        }
      />

      <div className="overview-metrics">
        {highlights.map(({ field, label, page, icon: Icon, tone }) => (
          <MdCard key={field} variant="filled" padding="md" className="overview-metric" onClick={() => navigate(page)}>
            <span className="metric-icon" data-tone={tone} aria-hidden="true">
              <Icon size={22} />
            </span>
            <span className="metric-copy">
              <span className="metric-label">{t(label)}</span>
              <strong>{dashboard[field] ?? 0}</strong>
            </span>
            <ChevronRight size={18} className="metric-chevron" aria-hidden />
          </MdCard>
        ))}
        <MdCard
          variant="filled"
          padding="md"
          className="overview-metric"
          onClick={() => navigate('settingsConnections')}
        >
          <span className="metric-icon" data-tone="success" aria-hidden="true">
            <Server size={22} />
          </span>
          <span className="metric-copy">
            <span className="metric-label">{t('services')}</span>
            <strong>
              {readyServices}/{totalServices}
            </strong>
          </span>
          <ChevronRight size={18} className="metric-chevron" aria-hidden />
        </MdCard>
      </div>
    </section>
  )
}
