import type { Workflow, WorkflowTrigger } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import type { Translate } from './WorkflowList'

const kinds = {
  manual: 'workflowManual',
  interval: 'workflowInterval',
  cron: 'workflowCron',
  event: 'workflowEvent',
  webhook: 'workflowWebhook',
} satisfies Record<Exclude<WorkflowTrigger['kind'], 'filtered_event'>, TranslationKey>

const events = [
  'download_completed',
  'files_organized',
  'subscription_completed',
  'site_refreshed',
  'media_server_webhook',
] as const
export type TriggerKind = keyof typeof kinds

export function WorkflowTriggerFields({
  name,
  maxWorkers,
  enabled,
  trigger,
  change,
  setKind,
  setTrigger,
  t,
}: {
  name: string
  maxWorkers?: number
  enabled: boolean
  trigger: WorkflowTrigger
  change: (value: Partial<Pick<Workflow, 'name' | 'max_workers' | 'enabled'>>) => void
  setKind: (kind: TriggerKind) => void
  setTrigger: (trigger: WorkflowTrigger) => void
  t: Translate
}) {
  return (
    <div className="workflow-trigger-fields">
      <MdTextField
        label={t('workflowName')}
        required
        value={name}
        maxLength={120}
        onValueChange={(value) => change({ name: value })}
      />
      <MdSelect
        label={t('workflowTrigger')}
        value={trigger.kind === 'filtered_event' ? 'event' : trigger.kind}
        onValueChange={(value) => setKind(value as TriggerKind)}
      >
        {Object.entries(kinds).map(([value, label]) => (
          <option key={value} value={value}>
            {t(label)}
          </option>
        ))}
      </MdSelect>
      {trigger.kind === 'interval' && (
        <MdTextField
          label={t('workflowMinutes')}
          required
          type="number"
          min={1}
          max={10080}
          value={Number.isNaN(trigger.minutes) ? '' : String(trigger.minutes)}
          onChange={(event) => setTrigger({ ...trigger, minutes: event.currentTarget.valueAsNumber })}
        />
      )}
      {trigger.kind === 'cron' && (
        <MdTextField
          label={t('workflowCronExpression')}
          hint={t('workflowCronHint')}
          required
          value={trigger.expression}
          placeholder="0 3 * * *"
          onValueChange={(value) => setTrigger({ ...trigger, expression: value })}
        />
      )}
      {(trigger.kind === 'event' || trigger.kind === 'filtered_event') && (
        <MdSelect
          label={t('workflowEvent')}
          hint={t('workflowEventHint')}
          value={trigger.event}
          disabled={trigger.kind === 'filtered_event'}
          onValueChange={(value) => setTrigger({ ...trigger, event: value as (typeof events)[number] })}
        >
          {events.map((event) => (
            <option key={event} value={event}>
              {t(`event_${event}`)}
            </option>
          ))}
        </MdSelect>
      )}
      {trigger.kind === 'webhook' && <p className="workflow-trigger-hint">{t('workflowWebhookHint')}</p>}
      <MdTextField
        label={t('workflowConcurrentActions')}
        type="number"
        min={1}
        max={64}
        value={maxWorkers === undefined || Number.isNaN(maxWorkers) ? '' : String(maxWorkers)}
        placeholder="4"
        onChange={(event) =>
          change({ max_workers: event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber })
        }
      />
      <MdCheckbox label={t('workflowEnabled')} checked={enabled} onChange={(checked) => change({ enabled: checked })} />
    </div>
  )
}
