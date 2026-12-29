import { Pause, Play, Plus, Settings, Trash2, Workflow as WorkflowIcon } from 'lucide-react'
import type { Workflow, WorkflowRun, WorkflowRunPage, WorkflowRuntime, WorkflowTrigger } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdBadge, MdBanner, MdButton, MdCard, MdIconButton, MdSelect } from '@/shared/material'
import './workflow.css'

export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string

export function WorkflowList({
  workflows,
  runtime,
  history,
  filter,
  error,
  working,
  date,
  triggerLabel,
  commands,
  t,
}: {
  workflows: Workflow[]
  runtime: WorkflowRuntime[]
  history: WorkflowRunPage
  filter: string
  error: string
  working: (key: string) => boolean
  date: (value: string | null) => string
  triggerLabel: (trigger: WorkflowTrigger) => string
  commands: {
    monitor: () => void
    edit: (workflow?: Workflow) => void
    start: (workflow: Workflow) => void
    toggle: (workflow: Workflow) => void
    remove: (workflow: Workflow) => void
    viewRun: (run: WorkflowRun) => void
    filter: (id: string) => void
    paginate: (page: number) => void
  }
  t: Translate
}) {
  const schedules = new Map(runtime.map((schedule) => [schedule.workflow_id, schedule]))
  return (
    <div className="workflow-list">
      <div className="workflow-controls workflow-page-actions">
        <MdButton variant="text" onClick={commands.monitor}>
          {t('workflowMonitorFolder')}
        </MdButton>
        <MdButton variant="filled" icon={<Plus size={16} />} onClick={() => commands.edit()}>
          {t('newWorkflow')}
        </MdButton>
      </div>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {workflows.length ? (
        workflows.map((workflow) => {
          const schedule = schedules.get(workflow.id)
          const active = !!schedule?.active_state
          const busy = working(workflow.id)
          const trigger = workflow.trigger
          return (
            <MdCard variant="outlined" padding="md" className="workflow-list-row workflow-card" key={workflow.id}>
              <WorkflowIcon className="workflow-list-icon" size={20} aria-hidden="true" />
              <div className="workflow-list-copy">
                <h3>{workflow.name}</h3>
                <p className="workflow-muted">
                  {triggerLabel(trigger)}
                  {trigger.kind === 'interval' && (
                    <>
                      {' '}
                      · {trigger.minutes} {t('minutesShort')}
                    </>
                  )}
                  {trigger.kind === 'cron' && <> · {trigger.expression}</>}
                  {!workflow.enabled && (
                    <>
                      {' '}
                      · <span>{t('workflowPaused')}</span>
                    </>
                  )}
                  {schedule?.next_run_at && (
                    <> · {t('dashboardWorkflowNextRun', { date: date(schedule.next_run_at) })}</>
                  )}
                </p>
                {!!workflow.nodes.length && (
                  <ol className="workflow-list-actions">
                    {workflow.nodes.map((node) => (
                      <li key={node.id}>{node.name || t(`action_${node.action.kind}`)}</li>
                    ))}
                  </ol>
                )}
                {active && <p className="workflow-muted">{t('workflowBlocked')}</p>}
              </div>
              <div className="workflow-controls">
                <MdButton
                  variant="tonal"
                  icon={<Play size={14} />}
                  disabled={busy || active}
                  onClick={() => commands.start(workflow)}
                >
                  {t('runNow')}
                </MdButton>
                <MdIconButton
                  title={t(workflow.enabled ? 'pause' : 'resume')}
                  aria-label={t(workflow.enabled ? 'pause' : 'resume')}
                  icon={workflow.enabled ? <Pause size={16} /> : <Play size={16} />}
                  disabled={busy}
                  onClick={() => commands.toggle(workflow)}
                />
                <MdIconButton
                  title={t('workflowEdit')}
                  aria-label={t('workflowEdit')}
                  icon={<Settings size={16} />}
                  onClick={() => commands.edit(workflow)}
                />
                <MdIconButton
                  title={t('remove')}
                  aria-label={t('remove')}
                  icon={<Trash2 size={16} />}
                  disabled={busy || active}
                  onClick={() => commands.remove(workflow)}
                />
              </div>
            </MdCard>
          )
        })
      ) : (
        <MdCard variant="outlined" padding="md">
          <EmptyIllustration kind="workflows" title={t('noWorkflows')} />
        </MdCard>
      )}
      <section className="workflow-history" aria-label={t('workflowHistory')}>
        <div className="workflow-controls workflow-history-heading">
          <h2>{t('workflowHistory')}</h2>
          <MdSelect aria-label={t('workflowHistory')} value={filter} onValueChange={commands.filter}>
            <option value="">{t('workflowAll')}</option>
            {workflows.map((workflow) => (
              <option key={workflow.id} value={workflow.id}>
                {workflow.name}
              </option>
            ))}
          </MdSelect>
        </div>
        {history.items.length ? (
          history.items.map((run) => (
            <MdCard variant="outlined" padding="sm" className="workflow-run-row" key={run.id}>
              <div className="workflow-list-copy">
                <h3>{run.definition.name}</h3>
                <p className="workflow-muted">
                  {date(run.created_at)} · {triggerLabel(run.trigger)}
                </p>
                <p className="workflow-muted">
                  {t('workflowProgress', {
                    completed: run.nodes.filter((node) => !['pending', 'running'].includes(node.state)).length,
                    total: run.nodes.length,
                  })}
                </p>
              </div>
              <div className="workflow-controls">
                <MdBadge
                  variant="tonal"
                  tone={run.state === 'failed' ? 'error' : run.state === 'interrupted' ? 'warning' : 'neutral'}
                >
                  {t(`workflowState_${run.state}`)}
                </MdBadge>
                <MdButton variant="outlined" onClick={() => commands.viewRun(run)}>
                  {t('workflowViewRun')}
                </MdButton>
              </div>
            </MdCard>
          ))
        ) : (
          <p className="workflow-muted">{t('workflowNoRuns')}</p>
        )}
        {history.pages > 1 && (
          <nav className="workflow-controls workflow-history-pages" aria-label={t('workflowHistory')}>
            <MdButton
              variant="outlined"
              disabled={working('history') || history.page <= 1}
              onClick={() => commands.paginate(history.page - 1)}
            >
              {t('previousPage')}
            </MdButton>
            <span>{t('libraryPage', { page: history.page, pages: history.pages })}</span>
            <MdButton
              variant="outlined"
              disabled={working('history') || history.page >= history.pages}
              onClick={() => commands.paginate(history.page + 1)}
            >
              {t('nextPage')}
            </MdButton>
          </nav>
        )}
      </section>
    </div>
  )
}
