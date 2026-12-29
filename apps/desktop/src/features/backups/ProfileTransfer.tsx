import { Download, FolderOpen } from 'lucide-react'
import { useRef } from 'react'
import type { ProfileImportPreview, ProfileImportResult } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCard, MdCheckbox, MdSpinner, MdTextarea } from '@/shared/material'
import type { BackupTranslate } from './BackupView'
import './backups.css'

export function ProfileTransfer({
  payload,
  exported,
  preview,
  result,
  confirmed,
  busy,
  error,
  desktop,
  selectedFile,
  payloadBytes,
  changePayload,
  setConfirmed,
  read,
  exportProfile,
  download,
  review,
  apply,
  t,
}: {
  payload: string
  exported: string
  preview: ProfileImportPreview | null
  result: ProfileImportResult | null
  confirmed: boolean
  busy: boolean
  error: string
  desktop: boolean
  selectedFile: string
  payloadBytes: number
  changePayload: (value: string) => void
  setConfirmed: (value: boolean) => void
  read: (file: File) => void
  exportProfile: () => void
  download: () => void
  review: () => void
  apply: () => void
  t: BackupTranslate
}) {
  const filePicker = useRef<HTMLInputElement>(null)
  const disabled = busy || !desktop
  return (
    <MdCard variant="outlined" padding="md" className="profile-transfer">
      <details aria-label={t('profileTransferTitle')}>
        <summary className="backup-accordion-summary">{t('profileTransferTitle')}</summary>
        <div className="profile-transfer-content">
          <p className="backup-secondary">{t('profilePrivacyHint')}</p>
          {error && <MdBanner tone="error">{error}</MdBanner>}
          {busy && <MdSpinner aria-label={t('loading')} />}
          <section className="profile-transfer-group" aria-label={t('profileExport')}>
            <div className="backup-actions">
              <MdButton variant="tonal" icon={<Download size={16} />} disabled={disabled} onClick={exportProfile}>
                {t('profileExport')}
              </MdButton>
              {exported && (
                <MdButton variant="outlined" disabled={busy} onClick={download}>
                  {t('profileDownload')}
                </MdButton>
              )}
            </div>
            {exported && (
              <MdTextarea
                label={t('profileExportData')}
                value={exported}
                readOnly
                rows={5}
                spellCheck={false}
                className="profile-transfer-textarea"
              />
            )}
          </section>
          <form
            className="profile-transfer-group"
            onSubmit={(event) => {
              event.preventDefault()
              review()
            }}
          >
            <h4>{t('profileImport')}</h4>
            <div className="backup-actions">
              <input
                hidden
                ref={filePicker}
                type="file"
                accept=".json,application/json"
                aria-label={t('profileChooseFile')}
                disabled={disabled}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) read(file)
                }}
              />
              <MdButton
                type="button"
                variant="tonal"
                icon={<FolderOpen size={16} />}
                disabled={disabled}
                onClick={() => filePicker.current?.click()}
              >
                {t('profileChooseFile')}
              </MdButton>
              {selectedFile && <span className="backup-secondary">{selectedFile}</span>}
            </div>
            <MdTextarea
              label={t('profileImportData')}
              hint={payloadBytes ? t('profilePayloadSize', { size: payloadBytes }) : undefined}
              value={payload}
              rows={5}
              disabled={disabled}
              required
              spellCheck={false}
              className="profile-transfer-textarea"
              onValueChange={changePayload}
            />
            <MdButton type="submit" variant="filled" disabled={disabled || !payload.trim()}>
              {t('profileReview')}
            </MdButton>
          </form>
          {preview && (
            <section className="profile-transfer-group profile-review" aria-label={t('profileReviewTitle')}>
              <h4>{t('profileReviewTitle')}</h4>
              <dl className="profile-counts">
                <div>
                  <dt>{t('profileNewCount')}</dt>
                  <dd>{preview.new_count}</dd>
                </div>
                <div>
                  <dt>{t('profileReplaceCount')}</dt>
                  <dd>{preview.replace_count}</dd>
                </div>
              </dl>
              {preview.entries.length > 0 && (
                <ul className="profile-entry-list">
                  {preview.entries.slice(0, 200).map((entry) => (
                    <li key={JSON.stringify([entry.collection, entry.id])}>
                      <code>
                        {entry.collection} / {entry.id}
                      </code>
                    </li>
                  ))}
                </ul>
              )}
              {preview.entries.length > 200 && (
                <p className="backup-secondary">{t('profileMoreEntries', { count: preview.entries.length - 200 })}</p>
              )}
              <MdCheckbox
                checked={confirmed}
                disabled={busy}
                label={t('profileConfirmOverwrite', { count: preview.replace_count })}
                onChange={(checked) => setConfirmed(checked)}
              />
              <MdButton variant="filled" disabled={busy || !confirmed} onClick={apply}>
                {t('profileApply')}
              </MdButton>
            </section>
          )}
          {result && (
            <p role="status">
              {t('profileImported', { imported: result.imported, replaced: result.replaced, total: result.total })}
            </p>
          )}
        </div>
      </details>
    </MdCard>
  )
}
