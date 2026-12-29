import type { ReactNode } from 'react'
import { MdDialog } from '@/shared/material'
import './recognition.css'

export function MusicDialog({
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
  return (
    <MdDialog
      open
      onClose={close}
      title={title}
      size="lg"
      closeLabel={closeLabel}
      className="music-identification-surface"
    >
      <div className="music-identification-content">{children}</div>
    </MdDialog>
  )
}
