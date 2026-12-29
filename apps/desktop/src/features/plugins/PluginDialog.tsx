import { X } from 'lucide-react'
import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useRef } from 'react'
import { MdBanner, MdButton, MdIconButton } from '@/shared/material'
import './plugins.css'

export type Translate = (key: string, options?: Record<string, string | number>) => string

export function PluginConfirmation({
  label,
  message,
  close,
  confirm,
  t,
}: {
  label: string
  message: string
  close: () => void
  confirm: () => void
  t: Translate
}) {
  return (
    <PluginDialog
      open={!!message}
      title={label}
      alert
      close={close}
      t={t}
      actions={
        <>
          <MdButton variant="text" onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton variant="filled" onClick={confirm}>
            {label}
          </MdButton>
        </>
      }
    >
      <p>{message}</p>
    </PluginDialog>
  )
}

export function PluginError({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <MdBanner tone="error" actions={action}>
      {text}
    </MdBanner>
  )
}

export function PluginDialog({
  open,
  title,
  busy,
  close,
  children,
  actions,
  submit,
  alert,
  style,
  className,
  t,
}: {
  open: boolean
  title: string
  busy?: boolean
  close: () => void
  children: ReactNode
  actions: ReactNode
  submit?: () => void
  alert?: boolean
  style?: CSSProperties
  className?: string
  t: Translate
}) {
  const label = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const surface = dialog.current
    if (!open || !surface) return
    surface.showModal()
    return () => surface.close()
  }, [open])

  if (!open) return null
  const body = (
    <>
      <header className="fluent-plugin-dialog-title">
        <h2 id={label}>{title}</h2>
        {!alert && <MdIconButton icon={<X size={18} />} aria-label={t('close')} disabled={busy} onClick={close} />}
      </header>
      <div className="fluent-plugin-dialog-content">{children}</div>
      <div className="fluent-plugin-dialog-actions">{actions}</div>
    </>
  )
  return (
    <dialog
      ref={dialog}
      aria-labelledby={label}
      role={alert ? 'alertdialog' : undefined}
      className={className ? `fluent-plugin-dialog ${className}` : 'fluent-plugin-dialog'}
      style={style}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      {submit ? (
        <form
          className="fluent-plugin-dialog-body"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {body}
        </form>
      ) : (
        <div className="fluent-plugin-dialog-body">{body}</div>
      )}
    </dialog>
  )
}
