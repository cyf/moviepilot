import { X } from 'lucide-react'
import type { TranslateEpisodes } from '@/features/discovery/EpisodeOrder'
import { api } from '@/shared/api/client'
import type { Job } from '@/shared/api/generated'
import { jobTitle } from '@/shared/i18n'
import { MdBadge, MdCard, MdIconButton } from '@/shared/material'
import './subscription-records.css'

export function JobHistory({
  jobs,
  busy,
  task,
  date,
  stateLabel,
  jobDetail,
  t,
}: {
  jobs: Job[]
  busy: boolean
  task: (action: () => Promise<unknown>) => Promise<void>
  date: (value: string) => string
  stateLabel: (state: string) => string
  jobDetail: (job: Job) => string
  t: TranslateEpisodes
}) {
  if (!jobs.length) return null
  return (
    <section className="subscription-job-history" aria-label={t('jobHistory')}>
      <h2>{t('jobHistory')}</h2>
      <div className="subscription-list">
        {jobs.map((job) => {
          const search = job.subscription_search
          const detail = jobDetail(job) || (search ? t(`subscriptionSearch_${search.trigger}`) : '')
          return (
            <MdCard variant="outlined" padding="md" className="subscription-record" key={job.id}>
              <article>
                <div className="subscription-copy">
                  <div className="subscription-heading">
                    <h3>{jobTitle(job)}</h3>
                    <MdBadge tone={job.state === 'completed' ? 'success' : 'primary'}>{stateLabel(job.state)}</MdBadge>
                  </div>
                  <p>
                    {detail ? `${detail} · ` : ''}
                    {date(job.created_at)}
                  </p>
                  {search?.started_at && (
                    <p>
                      {t('subscriptionSearchStarted')}
                      {': '}
                      {date(search.started_at)}
                    </p>
                  )}
                  {search?.finished_at && (
                    <p>
                      {t('subscriptionSearchFinished')}
                      {': '}
                      {date(search.finished_at)}
                    </p>
                  )}
                </div>
                {(job.state === 'running' || job.state === 'queued') && (
                  <div className="subscription-row-buttons">
                    <MdIconButton
                      variant="standard"
                      icon={<X size={16} />}
                      aria-label={t('cancelJob')}
                      disabled={busy}
                      onClick={() => void task(() => api({ type: 'cancel_job', args: { id: job.id } }))}
                    />
                  </div>
                )}
              </article>
            </MdCard>
          )
        })}
      </div>
    </section>
  )
}
