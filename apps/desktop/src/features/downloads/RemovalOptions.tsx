import type { ReactNode } from 'react'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdCheckbox, MdSelect } from '@/shared/material'

export const blankConsent = { deleteFiles: false, torrent: false, files: false }

export function RemovalOptions({
  consent,
  update,
  deleteSupported,
  local,
  busy,
  confirmation,
  t,
  children,
}: {
  consent: typeof blankConsent
  update: (value: typeof blankConsent) => void
  deleteSupported: boolean
  local: boolean
  busy: boolean
  confirmation: string
  t: (key: TranslationKey) => string
  children?: ReactNode
}) {
  return (
    <>
      <MdSelect
        label={t('downloadRemovalMode')}
        value={consent.deleteFiles ? 'delete' : 'keep'}
        disabled={busy}
        onValueChange={(value) => update({ ...blankConsent, deleteFiles: value === 'delete' })}
      >
        <option value="keep">{t('downloadRemovalKeepFiles')}</option>
        <option value="delete" disabled={!deleteSupported}>
          {t('downloadRemovalDeleteFiles')}
        </option>
      </MdSelect>
      {!deleteSupported && <p className="removal-empty">{t('downloadRemovalRtorrent')}</p>}
      {children}
      {consent.deleteFiles && (
        <MdBanner tone="warning">{t(local ? 'downloadRemovalLocalWarning' : 'downloadRemovalFilesWarning')}</MdBanner>
      )}
      <div className="removal-consent">
        <MdCheckbox
          label={confirmation}
          checked={consent.torrent}
          disabled={busy}
          onChange={(checked) => update({ ...consent, torrent: checked })}
        />
        {consent.deleteFiles && (
          <MdCheckbox
            label={t(local ? 'downloadRemovalConfirmLocal' : 'downloadRemovalConfirmFiles')}
            checked={consent.files}
            disabled={busy}
            onChange={(checked) => update({ ...consent, files: checked })}
          />
        )}
      </div>
    </>
  )
}
