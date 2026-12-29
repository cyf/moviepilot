import { useState } from 'react'
import type { DownloadRemovalBatchPreview } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdDialog } from '@/shared/material'
import { blankConsent, RemovalOptions } from './RemovalOptions'
import './download-removal.css'

type Translate = (key: TranslationKey, values?: Record<string, number>) => string
type Submit = { deleteFiles: boolean; filesConfirmed: boolean }

export function BatchRemoval({
  preview,
  busy,
  error,
  dismiss,
  submit,
  t,
}: {
  preview: DownloadRemovalBatchPreview | null
  busy: boolean
  error: string
  dismiss: () => void
  submit: (value: Submit) => void
  t: Translate
}) {
  const [edit, setEdit] = useState<{ id: string; value: typeof blankConsent }>()
  const consent = edit?.id === preview?.id ? (edit?.value ?? blankConsent) : blankConsent
  const paths = preview?.local_source_paths ?? []
  const close = () => {
    if (!busy) dismiss()
  }

  return (
    <MdDialog
      open={!!preview}
      onClose={close}
      title={t('downloadBatchRemovalTitle')}
      closeLabel={t('close')}
      className="removal-dialog"
      actions={
        <>
          <MdButton variant="text" disabled={busy} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton
            variant="filled"
            disabled={busy || !preview?.downloads.length || !consent.torrent || (consent.deleteFiles && !consent.files)}
            onClick={() => submit({ deleteFiles: consent.deleteFiles, filesConfirmed: consent.files })}
          >
            {t(consent.deleteFiles ? 'downloadRemovalSubmitFiles' : 'downloadRemovalSubmit')}
          </MdButton>
        </>
      }
    >
      <div className="removal-content">
        {!!error && <MdBanner tone="error">{error}</MdBanner>}
        {preview && (
          <>
            {preview.downloads.length > 0 && (
              <ul className="removal-targets">
                {preview.downloads.map((download) => (
                  <li key={download.hash}>{download.name}</li>
                ))}
              </ul>
            )}
            {preview.missing.length > 0 && (
              <p className="removal-empty">{t('downloadBatchRemovalMissing', { count: preview.missing.length })}</p>
            )}
            <RemovalOptions
              consent={consent}
              update={(value) => setEdit({ id: preview.id, value })}
              busy={busy}
              deleteSupported={preview.delete_files_supported}
              local={paths.length > 0}
              confirmation={t('downloadBatchRemovalConfirm', { count: preview.downloads.length })}
              t={t}
            >
              {consent.deleteFiles && paths.length > 0 && (
                <dl className="removal-paths">
                  <dt>{t('downloadRemovalLocalPath')}</dt>
                  <dd>
                    <ul className="removal-targets">
                      {paths.map((path) => (
                        <li key={path}>
                          <code>{path}</code>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </dl>
              )}
            </RemovalOptions>
          </>
        )}
      </div>
    </MdDialog>
  )
}
