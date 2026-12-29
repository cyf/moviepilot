import type { DownloaderKind, Settings } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdButton, MdSelect, MdTextField } from '@/shared/material'
import './destination-fields.css'

export const providers = {
  qbittorrent: { name: 'qBittorrent', label: 'serviceUrl', example: 'http://localhost:8080' },
  transmission: {
    name: 'Transmission',
    label: 'transmissionRpcUrl',
    example: 'http://localhost:9091/transmission/rpc',
  },
  rtorrent: { name: 'rTorrent', label: 'rtorrentRpcUrl', example: 'scgi://localhost:5000' },
} as const satisfies Record<DownloaderKind, { name: string; label: TranslationKey; example: string }>

export type ProviderSetting = 'downloader_kind' | `${DownloaderKind}_url` | `${DownloaderKind}_username`
export type ProviderPassword = `${DownloaderKind}_password`

export function ProviderSettings({
  settings,
  password,
  passwordSaved,
  testing,
  tested,
  changed,
  update,
  updatePassword,
  test,
  t,
}: {
  settings: Pick<Settings, ProviderSetting>
  password: string
  passwordSaved: boolean
  testing: boolean
  tested: boolean
  changed: boolean
  update: <K extends ProviderSetting>(key: K, value: Settings[K]) => void
  updatePassword: (key: ProviderPassword, value: string) => void
  test: () => void
  t: (key: TranslationKey) => string
}) {
  const kind = settings.downloader_kind
  const provider = providers[kind]
  const urlKey = `${kind}_url` as const
  const usernameKey = `${kind}_username` as const
  const username = settings[usernameKey]
  const url = settings[urlKey]
  const rpc = kind === 'rtorrent'
  const useCredentials = !rpc || /^https?:\/\//i.test(url)
  const showCredentialStatus = kind === 'qbittorrent' || (useCredentials && username)
  const connectionHint = rpc ? 'rtorrentHint' : kind === 'transmission' ? 'transmissionHint' : undefined
  const authHint = rpc
    ? useCredentials
      ? 'rtorrentAuthHint'
      : 'rtorrentScgiHint'
    : kind === 'transmission'
      ? 'transmissionAuthHint'
      : undefined
  return (
    <fieldset className="downloader-settings" aria-label={t('downloader')}>
      <MdSelect
        label={t('downloader')}
        hint={t('downloaderChoiceHint')}
        value={kind}
        onValueChange={(value) => {
          if (Object.hasOwn(providers, value)) update('downloader_kind', value as DownloaderKind)
        }}
      >
        {Object.entries(providers).map(([value, { name }]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </MdSelect>
      <div className="service-form-heading">
        <h3>{provider.name}</h3>
        {showCredentialStatus && (
          <MdBadge variant="tonal" tone={passwordSaved ? 'success' : 'neutral'}>
            {t(passwordSaved ? 'credentialSaved' : 'credentialMissing')}
          </MdBadge>
        )}
      </div>
      <div className="form-grid">
        <MdTextField
          containerClassName="full-width"
          label={t(provider.label)}
          hint={connectionHint && t(connectionHint)}
          type={rpc ? 'text' : 'url'}
          inputMode="url"
          spellCheck={false}
          value={url}
          placeholder={provider.example}
          onValueChange={(value) => update(urlKey, value)}
        />
        {useCredentials && (
          <>
            <MdTextField
              label={t('username')}
              value={username}
              autoComplete="username"
              placeholder={kind === 'qbittorrent' ? 'admin' : undefined}
              onValueChange={(value) => update(usernameKey, value)}
            />
            <MdTextField
              label={t('password')}
              type="password"
              value={password}
              autoComplete="new-password"
              placeholder={passwordSaved ? '••••••••' : ''}
              onValueChange={(value) => updatePassword(`${kind}_password`, value)}
            />
          </>
        )}
      </div>
      {authHint && <p className="helper">{t(authHint)}</p>}
      <div className="downloader-test">
        {changed && <p className="helper">{t('downloaderSaveHint')}</p>}
        <MdButton variant="tonal" disabled={testing || changed} onClick={test}>
          {t(tested && !changed ? 'connectionSuccess' : 'test')}
        </MdButton>
      </div>
    </fieldset>
  )
}
