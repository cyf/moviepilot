import { MdCheckbox, MdField } from '@/shared/material'

export function ImdbOption({
  value,
  label,
  hint,
  change,
}: {
  value: boolean
  label: string
  hint: string
  change: (value: boolean) => void
}) {
  return (
    <MdField className="full-width" hint={hint}>
      <MdCheckbox label={label} checked={value} onChange={(checked) => change(checked)} />
    </MdField>
  )
}
