import { RefreshCw, Square } from 'lucide-react'
import type { MusicProcessingPolicy, MusicProcessingSettings, MusicProcessingTask } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdSpinner } from '@/shared/material'
import { displayPath } from '@/shared/path'
import type { TranslateMusic } from './DetailControls'
import { MusicDialog } from './MusicDialog'

type Facts = [string, string | string[] | null][]

function AttemptFacts({ facts }: { facts: Facts }) {
  return (
    <dl className="recognition-facts music-processing-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{Array.isArray(value) ? value.map((entry) => <p key={entry}>{entry}</p>) : value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PolicySnapshot({
  title,
  revision,
  policy,
  t,
}: {
  title: string
  revision: string
  policy: MusicProcessingPolicy
  t: TranslateMusic
}) {
  const yesNo = (value: boolean) => t(value ? 'musicProcessingYes' : 'musicProcessingNo')
  return (
    <section className="recognition-section">
      <h3>{title}</h3>
      <AttemptFacts
        facts={[
          [t('musicProcessingPolicyRevision'), revision],
          [t('musicProcessingRoots'), policy.source_roots],
          [t('musicProcessingDestination'), policy.destination_root],
          [t('musicProcessingTemplate'), policy.template],
          [t('musicProcessingTagPolicy'), t(`musicProcessingTag_${policy.tag_policy}`)],
          [t('musicProcessingCompanions'), yesNo(policy.include_companions)],
          [t('musicProcessingRefreshServers'), yesNo(policy.refresh_media_servers)],
        ]}
      />
    </section>
  )
}

export function ProcessingAttempt({
  task,
  settings,
  loading,
  busy,
  cancelling,
  decision,
  approval,
  skipApproval,
  errors,
  taskError,
  reload,
  close,
  t,
}: {
  task: MusicProcessingTask | null
  settings: MusicProcessingSettings | null
  loading: boolean
  busy: boolean
  cancelling: boolean
  decision: {
    enabled: boolean
    ready: boolean
    retry: boolean
    samePolicy: boolean
    resume: () => void
    rebuild: () => void
    skip: () => void
    cancel: () => void
  }
  approval: { checked: boolean; change: (checked: boolean) => void }
  skipApproval: { checked: boolean; change: (checked: boolean) => void }
  errors: string[]
  taskError: string
  reload: () => void
  close: () => void
  t: TranslateMusic
}) {
  const missing = t('musicProcessingNoChild')
  return (
    <MusicDialog title={t('musicProcessingDetail')} closeLabel={t('close')} close={close}>
      <div className="recognition-heading">
        <div>
          {task && (
            <>
              <h3>{task.title}</h3>
              <p className="recognition-muted">
                {t(`musicProcessingState_${task.state}`)} · {t(`musicProcessingPhase_${task.phase}`)}
              </p>
            </>
          )}
        </div>
        <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={busy || loading} onClick={reload}>
          {t('musicProcessingReloadTask')}
        </MdButton>
      </div>
      {loading && <MdSpinner aria-label={t('loading')} />}
      {errors.map((error) => (
        <MdBanner key={error} tone="error">
          {error}
        </MdBanner>
      ))}
      {task && (
        <>
          {taskError && <p className="processing-task-error">{taskError}</p>}
          {cancelling && <MdBanner tone="info">{t('musicProcessingCancelling')}</MdBanner>}
          <section className="recognition-section">
            <h3>{t('musicProcessingSource')}</h3>
            {task.source ? (
              <>
                <AttemptFacts
                  facts={[
                    [t('musicProcessingSourcePath'), displayPath(task.source.path)],
                    [t('musicProcessingScanRoot'), displayPath(task.source.scan_root)],
                  ]}
                />
                <p className="recognition-muted">
                  {t(task.source.is_directory ? 'musicProcessingSourceDirectory' : 'musicProcessingSourceFile')}
                </p>
              </>
            ) : (
              <p className="recognition-muted">{t('musicProcessingNoSource')}</p>
            )}
          </section>
          <PolicySnapshot
            title={t('musicProcessingFrozen')}
            revision={task.policy_revision}
            policy={task.policy}
            t={t}
          />
          {settings && settings.revision !== task.policy_revision && (
            <PolicySnapshot
              title={t('musicProcessingCurrent')}
              revision={settings.revision}
              policy={settings.policy}
              t={t}
            />
          )}
          {task.state === 'review' && (
            <section className="recognition-section">
              <p className="recognition-muted">{t('musicProcessingReviewHint')}</p>
              <p className="recognition-muted">{t('musicProcessingRebuildHint')}</p>
              {!decision.samePolicy && <MdBanner tone="warning">{t('musicProcessingPolicyMismatch')}</MdBanner>}
              <div className="recognition-approval">
                <MdCheckbox
                  checked={approval.checked}
                  disabled={!decision.ready || !decision.enabled}
                  label={t('musicProcessingApproveRetry')}
                  onChange={approval.change}
                />
                <div className="recognition-actions">
                  <MdButton
                    variant="filled"
                    disabled={!decision.retry || !decision.samePolicy}
                    onClick={decision.resume}
                  >
                    {t('musicProcessingResume')}
                  </MdButton>
                  <MdButton variant="outlined" disabled={!decision.retry} onClick={decision.rebuild}>
                    {t('musicProcessingRebuild')}
                  </MdButton>
                </div>
              </div>
            </section>
          )}
          {(task.state === 'review' || task.state === 'queued') && (
            <div className="recognition-approval">
              <MdCheckbox
                checked={skipApproval.checked}
                disabled={!decision.ready}
                label={t('musicProcessingApproveSkip')}
                onChange={skipApproval.change}
              />
              <MdButton variant="outlined" disabled={!decision.ready || !skipApproval.checked} onClick={decision.skip}>
                {t('musicProcessingSkip')}
              </MdButton>
            </div>
          )}
          {task.state === 'running' && task.job_id && (
            <div className="recognition-actions">
              <MdButton
                variant="outlined"
                icon={<Square size={16} />}
                disabled={!decision.ready || cancelling}
                onClick={decision.cancel}
              >
                {t('cancelJob')}
              </MdButton>
            </div>
          )}
          <div className="recognition-section">
            <AttemptFacts
              facts={[
                [t('musicProcessingTaskId'), task.task_id],
                [t('musicProcessingTargetId'), task.target_id],
                [t('musicProcessingJobId'), task.job_id || missing],
                [t('musicProcessingScanId'), task.scan_job_id || missing],
                [t('musicProcessingRecognitionId'), task.recognition_run_id || missing],
                [t('musicProcessingOrganizationId'), task.organization_plan_id || missing],
                [t('musicProcessingTaggingIds'), task.tagging_plan_ids.length ? task.tagging_plan_ids : missing],
                [t('musicProcessingDestinationIds'), task.destination_ids.length ? task.destination_ids : missing],
              ]}
            />
          </div>
        </>
      )}
    </MusicDialog>
  )
}
