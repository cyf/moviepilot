import type { WorkflowAction, WorkflowNode } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdSelect, MdTextField } from '@/shared/material'
import type { Translate } from './WorkflowList'

const joins = {
  all: 'workflowJoinAll',
  any: 'workflowJoinAny',
  any_success: 'workflowJoinFirstSuccess',
  all_done: 'workflowJoinAllDone',
  fail_fast: 'workflowJoinFailFast',
} satisfies Record<WorkflowNode['join'], TranslationKey>

const failures = {
  stop: 'workflowFailStop',
  continue: 'workflowFailContinue',
  ignore: 'workflowFailIgnore',
} satisfies Record<NonNullable<WorkflowNode['fail_policy']>, TranslationKey>

const retryable = new Set<WorkflowAction['kind']>([
  'fetch_media',
  'fetch_media_charts',
  'search_resources',
  'scan_library',
  'reconcile_downloads',
  'await_downloads',
])

export function WorkflowNodeFields({
  node,
  kinds,
  change,
  setKind,
  t,
}: {
  node: WorkflowNode
  kinds: WorkflowAction['kind'][]
  change: (patch: Partial<WorkflowNode>) => void
  setKind: (value: WorkflowAction['kind']) => void
  t: Translate
}) {
  function timing(field: 'timeout_seconds' | 'retry_backoff', value: number | null) {
    const next = { timeout_seconds: null, retry_backoff: null, ...node.timing, [field]: value }
    change({ timing: next.timeout_seconds === null && next.retry_backoff === null ? null : next })
  }
  const showRetry = retryable.has(node.action.kind)
  return (
    <div className="workflow-node-fields">
      <MdSelect
        label={t('workflowAction')}
        value={node.action.kind}
        onValueChange={(value) => setKind(value as WorkflowAction['kind'])}
      >
        {kinds.map((value) => (
          <option key={value} value={value}>
            {t(`action_${value}`)}
          </option>
        ))}
      </MdSelect>
      <MdTextField
        label={t('workflowActionName')}
        value={node.name}
        maxLength={120}
        onValueChange={(value) => change({ name: value })}
      />
      <MdTextField
        label={t('workflowConcurrencyGroup')}
        hint={t('workflowConcurrencyHint')}
        value={node.concurrency_key ?? ''}
        maxLength={128}
        pattern="[A-Za-z0-9_\-]+"
        onValueChange={(value) => change({ concurrency_key: value })}
      />
      <MdSelect
        label={t('workflowJoin')}
        value={node.join}
        onValueChange={(value) => change({ join: value as WorkflowNode['join'] })}
      >
        {Object.entries(joins).map(([value, label]) => (
          <option key={value} value={value}>
            {t(label)}
          </option>
        ))}
      </MdSelect>
      <MdSelect
        label={t('workflowFailPolicy')}
        value={node.fail_policy ?? 'continue'}
        onValueChange={(value) => change({ fail_policy: value as WorkflowNode['fail_policy'] })}
      >
        {Object.entries(failures).map(([value, label]) => (
          <option key={value} value={value}>
            {t(label)}
          </option>
        ))}
      </MdSelect>
      <MdTextField
        label={t('workflowActionTimeout')}
        type="number"
        min={1}
        max={3600}
        defaultValue={node.timing?.timeout_seconds == null ? '' : String(node.timing.timeout_seconds)}
        onChange={(event) => timing('timeout_seconds', event.target.value ? event.target.valueAsNumber : null)}
      />
      {showRetry && (
        <MdTextField
          label={t('workflowAttempts')}
          required
          type="number"
          min={1}
          max={3}
          value={Number.isNaN(node.max_attempts) ? '' : String(node.max_attempts)}
          onChange={(event) => change({ max_attempts: event.currentTarget.valueAsNumber })}
        />
      )}
      {showRetry && node.max_attempts > 1 && (
        <>
          <MdTextField
            label={t('workflowRetryDelay')}
            required
            type="number"
            min={1}
            max={30}
            value={Number.isNaN(node.retry_delay_seconds) ? '' : String(node.retry_delay_seconds)}
            onChange={(event) => change({ retry_delay_seconds: event.currentTarget.valueAsNumber })}
          />
          <MdTextField
            label={t('workflowRetryBackoff')}
            type="number"
            min={1}
            max={10}
            step="any"
            defaultValue={String(node.timing?.retry_backoff ?? 1)}
            onChange={(event) => timing('retry_backoff', event.target.value ? event.target.valueAsNumber : null)}
          />
        </>
      )}
    </div>
  )
}
