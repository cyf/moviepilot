import { Plus, Trash2 } from 'lucide-react'
import type { WorkflowCondition, WorkflowEdge } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdIconButton, MdSelect } from '@/shared/material'
import type { Translate } from './WorkflowList'

const conditions = {
  success: 'workflowSuccess',
  failure: 'workflowFailure',
  always: 'workflowAlways',
} satisfies Record<WorkflowCondition, TranslationKey>

export function WorkflowConnections({
  edges,
  nodes,
  add,
  remove,
  change,
  t,
}: {
  edges: WorkflowEdge[]
  nodes: { id: string; label: string }[]
  add: () => void
  remove: (index: number) => void
  change: (index: number, patch: Partial<WorkflowEdge>) => void
  t: Translate
}) {
  const options = nodes.map(({ id, label }) => (
    <option key={id} value={id}>
      {label}
    </option>
  ))
  return (
    <section className="workflow-connections">
      <div className="workflow-controls workflow-connections-heading">
        <h3>{t('workflowConnections')}</h3>
        <MdButton
          variant="tonal"
          icon={<Plus size={16} />}
          disabled={nodes.length < 2 || edges.length >= 256}
          onClick={add}
        >
          {t('workflowAddConnection')}
        </MdButton>
      </div>
      {edges.map((edge, index) => (
        <div className="workflow-edge-editor" key={index}>
          <MdSelect
            label={t('workflowFrom')}
            value={edge.source}
            onValueChange={(value) => change(index, { source: value })}
          >
            {options}
          </MdSelect>
          <MdSelect
            label={t('workflowTo')}
            value={edge.target}
            onValueChange={(value) => change(index, { target: value })}
          >
            {options}
          </MdSelect>
          <MdSelect
            label={t('workflowCondition')}
            value={edge.condition}
            onValueChange={(value) => change(index, { condition: value as WorkflowCondition })}
          >
            {Object.entries(conditions).map(([condition, name]) => (
              <option key={condition} value={condition}>
                {t(name)}
              </option>
            ))}
          </MdSelect>
          <MdIconButton
            icon={<Trash2 size={16} />}
            aria-label={t('remove')}
            title={t('remove')}
            onClick={() => remove(index)}
          />
        </div>
      ))}
    </section>
  )
}
