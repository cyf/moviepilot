import type { ReactNode } from 'react'
import { MdDialog } from '@/shared/material'
import './library-review.css'

export function LibraryReview({
  title,
  busy,
  close,
  actions,
  children,
}: {
  title: string
  busy: boolean
  close: () => void
  actions: ReactNode
  children: ReactNode
}) {
  return (
    <MdDialog
      open
      onClose={() => {
        if (!busy) close()
      }}
      title={title}
      size="lg"
      className="library-review-dialog"
      actions={actions}
    >
      <div className="library-review-content">{children}</div>
    </MdDialog>
  )
}
