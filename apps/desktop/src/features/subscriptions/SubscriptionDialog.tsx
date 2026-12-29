import { X } from 'lucide-react'
import { type ReactNode, useId, useLayoutEffect, useRef } from 'react'
import { MdIconButton, MdSpinner } from '@/shared/material'
import './subscription-dialog.css'

export function SubscriptionDialog({
  title,
  closeLabel,
  close,
  children,
}: {
  title: string
  closeLabel: string
  close: () => void
  children: ReactNode
}) {
  const label = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const surface = dialog.current
    if (surface && !surface.open) surface.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="modal library-dialog subscription-dialog"
      aria-labelledby={label}
      onClose={(event) => {
        if (!event.currentTarget.open) close()
      }}
    >
      <MdIconButton
        className="modal-close"
        variant="standard"
        icon={<X size={18} />}
        aria-label={closeLabel}
        onClick={() => dialog.current?.close()}
      />
      <h2 id={label}>{title}</h2>
      <div className="subscription-dialog-content">{children}</div>
    </dialog>
  )
}

export function SubscriptionLoading({ label }: { label: string }) {
  return (
    <div role="status" className="subscription-dialog-loading">
      <MdSpinner aria-label={label} />
      <span>{label}</span>
    </div>
  )
}
