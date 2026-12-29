import { Download } from 'lucide-react'
import { MdBadge, MdBanner, MdButton, MdProgressBar, MdSpinner } from '@/shared/material'

export function StorageJob({
  title,
  state,
  stateCode,
  detail,
  hint,
  error,
  file,
  cancel,
  download,
}: {
  title: string
  state: string
  stateCode: string
  detail: string
  hint: string
  error: string
  file: { name: string; detail: string; progress: string; fraction?: number } | null
  cancel: { label: string; disabled: boolean; action: () => void } | null
  download: {
    label: string
    discardLabel: string
    downloading: boolean
    inactive: boolean
    locked: boolean
    save: () => void
    discard: () => void
  } | null
}) {
  return (
    <>
      {title && (
        <section className="storage-job" aria-live="polite">
          <div className="storage-pathbar">
            <h3>{title}</h3>
            <MdBadge
              variant="tonal"
              tone={stateCode === 'completed' ? 'success' : stateCode === 'failed' ? 'error' : 'neutral'}
            >
              {state}
            </MdBadge>
          </div>
          {detail && <p>{detail}</p>}
          {hint && <p>{hint}</p>}
          {file && (
            <>
              <p>
                <strong>{file.name}</strong> · {file.detail}
              </p>
              {file.progress && (
                <>
                  <div
                    role="progressbar"
                    aria-label={file.progress}
                    aria-valuenow={file.fraction}
                    aria-valuemin={0}
                    aria-valuemax={1}
                  >
                    <MdProgressBar value={file.fraction} />
                  </div>
                  <p>{file.progress}</p>
                </>
              )}
            </>
          )}
          {(cancel || download) && (
            <div className="storage-browser-actions">
              {cancel && (
                <MdButton variant="outlined" disabled={cancel.disabled} onClick={cancel.action}>
                  {cancel.label}
                </MdButton>
              )}
              {download && (
                <>
                  <MdButton
                    variant="filled"
                    icon={download.downloading ? <MdSpinner aria-label={download.label} /> : <Download size={16} />}
                    disabled={download.inactive}
                    onClick={download.save}
                  >
                    {download.label}
                  </MdButton>
                  <MdButton variant="outlined" disabled={download.locked} onClick={download.discard}>
                    {download.discardLabel}
                  </MdButton>
                </>
              )}
            </div>
          )}
        </section>
      )}
      {error && <MdBanner tone="error">{error}</MdBanner>}
    </>
  )
}
