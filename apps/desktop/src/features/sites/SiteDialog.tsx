import type { ReactNode } from 'react'
import { MdBanner, MdDialog } from '@/shared/material'
import './sites.css'

export type SiteTranslate = (key: string, parameters?: Record<string, string | number>) => string

export function SiteError({ children }: { children: string }) {
  return <MdBanner tone="error">{children}</MdBanner>
}

export function SiteDialog({
  title,
  busy,
  alert,
  close,
  submit,
  actions,
  children,
  t,
}: {
  title: string
  busy?: boolean
  alert?: boolean
  close: () => void
  submit?: () => void
  actions?: ReactNode
  children: ReactNode
  t: SiteTranslate
}) {
  return (
    <MdDialog
      open
      onClose={() => {
        if (!busy) close()
      }}
      title={title}
      size={alert ? 'sm' : 'lg'}
      closeLabel={t('close')}
      className="fluent-site-dialog"
      actions={submit ? undefined : actions}
    >
      {submit ? (
        <form
          className="site-dialog-form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="site-dialog-content">{children}</div>
          {actions ? <div className="mp-dialog-actions">{actions}</div> : null}
        </form>
      ) : (
        <div className="site-dialog-content">{children}</div>
      )}
    </MdDialog>
  )
}
