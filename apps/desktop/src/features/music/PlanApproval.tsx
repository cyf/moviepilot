import { Trash2 } from 'lucide-react'
import { MdButton, MdCheckbox } from '@/shared/material'
import './plan-approval.css'

export function PlanApproval({
  discard,
  approved,
  locked,
  ready,
  confirmation,
  label,
  setApproved,
  apply,
}: {
  discard?: boolean
  approved: boolean
  locked: boolean
  ready: boolean
  confirmation: string
  label: string
  setApproved: (value: boolean) => void
  apply: () => void
}) {
  return (
    <div className="music-plan-approval">
      <MdCheckbox label={confirmation} checked={approved} disabled={locked} onChange={setApproved} />
      <MdButton
        variant={discard ? 'tonal' : 'filled'}
        icon={discard ? <Trash2 size={16} /> : undefined}
        disabled={!ready}
        onClick={apply}
      >
        {label}
      </MdButton>
    </div>
  )
}
