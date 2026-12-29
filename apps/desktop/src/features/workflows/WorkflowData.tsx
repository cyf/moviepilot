import { MdTextarea } from '@/shared/material'
import type { Translate } from './WorkflowList'

export function WorkflowData({
  id,
  when,
  bindings,
  changeCondition,
  changeBinding,
  t,
}: {
  id: string
  when: string
  bindings: { target: string; value: string; hint: string }[]
  changeCondition: (value: string) => void
  changeBinding: (target: string, value: string) => void
  t: Translate
}) {
  return (
    <details className="workflow-data-editor">
      <summary>{t('workflowData')}</summary>
      <div className="workflow-expression-fields">
        <p className="workflow-muted">
          {t('workflowActionId')} · <code>{id}</code>
        </p>
        <MdTextarea
          label={t('workflowWhen')}
          hint={t('workflowWhenHint')}
          value={when}
          onValueChange={changeCondition}
          rows={2}
          maxLength={4096}
          spellCheck={false}
          placeholder="event is not none"
        />
        {bindings.map(({ target, value, hint }) => (
          <MdTextarea
            key={target}
            label={bindings.length === 1 ? t('workflowInputExpression') : t('workflowInputBinding', { name: target })}
            hint={hint}
            value={value}
            onValueChange={(val) => changeBinding(target, val)}
            rows={3}
            maxLength={4096}
            spellCheck={false}
          />
        ))}
        <p className="workflow-muted">{t('workflowContextHint')}</p>
        <p className="workflow-muted">{t('workflowExpressionHint')}</p>
      </div>
    </details>
  )
}
