import type { ComponentProps, ReactNode } from 'react'
import { MdBanner, MdButton, MdCheckbox, MdDialog, MdSpinner, MdTextField } from '@/shared/material'
import './storage-operation.css'

export function StorageOperation({
  title,
  cancel,
  cancelLabel,
  submit,
  submitLabel,
  busy,
  ready,
  error,
  warning,
  children,
}: {
  title: string
  cancel: () => void
  cancelLabel: string
  submit: () => void
  submitLabel: string
  busy: boolean
  ready: boolean
  error: string
  warning?: boolean
  children: ReactNode
}) {
  return (
    <MdDialog
      open
      onClose={() => {
        if (!busy) cancel()
      }}
      title={title}
      size="md"
      closeLabel={cancelLabel}
      actions={
        <>
          <MdButton type="button" variant="text" disabled={busy} onClick={cancel}>
            {cancelLabel}
          </MdButton>
          <MdButton
            type="button"
            variant="filled"
            className={warning ? 'storage-operation-delete' : undefined}
            disabled={!ready || busy}
            icon={busy ? <MdSpinner aria-label={submitLabel} /> : undefined}
            onClick={() => {
              if (ready && !busy) submit()
            }}
          >
            {submitLabel}
          </MdButton>
        </>
      }
    >
      <form
        className="storage-operation-content"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready && !busy) submit()
        }}
      >
        {children}
        {error && <MdBanner tone="error">{error}</MdBanner>}
      </form>
    </MdDialog>
  )
}

export function FileOperation({
  path,
  name,
  removal,
  busy,
  ...action
}: Omit<ComponentProps<typeof StorageOperation>, 'children' | 'warning'> & {
  path: string
  name: { label: string; value: string; change: (value: string) => void }
  removal?: {
    prompt: string
    loadingText: string
    loading: boolean
    summary: string
    confirmed: boolean
    confirmLabel: string
    setConfirmed: (value: boolean) => void
    retry: () => void
    retryLabel: string
    permanent: boolean
  }
}) {
  return (
    <StorageOperation {...action} busy={busy} warning={removal?.permanent}>
      <p className="storage-operation-path">{path}</p>
      {removal ? (
        <>
          <p>{removal.prompt}</p>
          {removal.loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MdSpinner aria-label={removal.loadingText} />
              <span>{removal.loadingText}</span>
            </div>
          ) : removal.summary ? (
            <>
              <strong>{removal.summary}</strong>
              <MdCheckbox
                checked={removal.confirmed}
                label={removal.confirmLabel}
                disabled={busy}
                onChange={removal.setConfirmed}
              />
            </>
          ) : (
            <MdButton
              type="button"
              variant="outlined"
              className="storage-operation-inline"
              disabled={busy}
              onClick={removal.retry}
            >
              {removal.retryLabel}
            </MdButton>
          )}
        </>
      ) : (
        <MdTextField
          label={name.label}
          value={name.value}
          autoFocus
          required
          maxLength={255}
          disabled={busy}
          onValueChange={name.change}
        />
      )}
    </StorageOperation>
  )
}
