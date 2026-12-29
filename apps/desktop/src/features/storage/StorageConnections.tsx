import { ExternalLink, Plus } from 'lucide-react'
import type {
  AliPanAuthorization,
  AliPanAuthorizationStatus,
  StorageConnection,
  StorageConnectionConfig,
} from '@/shared/api/generated'
import { MdBadge, MdBanner, MdButton, MdCard, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import type { TranslateStorage } from './StorageBrowser'
import './storage-connections.css'

type Authorization = { qr?: AliPanAuthorization; browser?: string; kind: string; status: AliPanAuthorizationStatus }
const providers = [
  ['webdav', 'WebDAV'],
  ['alist', 'AList / OpenList'],
  ['alistgo', 'AListGo'],
  ['rclone', 'rclone'],
  ['smb', 'SMB'],
  ['alipan', ''],
  ['u115', '115'],
] as const

export function StorageConnections({
  connections,
  draft,
  usesPassword,
  credentials,
  browserSetup,
  authorization,
  busy,
  error,
  isQrProvider,
  providerName,
  commands,
  t,
}: {
  connections: StorageConnection[]
  draft: StorageConnectionConfig
  usesPassword: boolean
  credentials: {
    username: string
    password: string
    setUser: (name: string) => void
    setPassword: (value: string) => void
  }
  browserSetup: { url: string; change: (url: string) => void } | null
  authorization: Authorization | null
  busy: boolean
  error: string
  isQrProvider: (kind: string) => boolean
  providerName: (kind: string) => string
  commands: {
    edit: (connection?: StorageConnection) => void
    change: (patch: Partial<StorageConnectionConfig>) => void
    save: () => void
    test: (connection: StorageConnection) => void
    remove: (connection: StorageConnection) => void
    authorize: (connection: StorageConnection) => void
    browser: (connection: StorageConnection) => void
    signIn: () => void
    closeAuthorization: () => void
  }
  t: TranslateStorage
}) {
  const qr = isQrProvider(draft.kind)
  const rclone = draft.kind === 'rclone'
  const smb = draft.kind === 'smb'
  return (
    <section className="storage-remote-config" aria-label={t('storageRemote')}>
      <div className="storage-remote-heading">
        <h2>{t('storageRemote')}</h2>
        <MdButton variant="tonal" icon={<Plus size={16} />} disabled={busy} onClick={() => commands.edit()}>
          {t('storageRemoteNew')}
        </MdButton>
      </div>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {!!connections.length && (
        <div className="storage-remote-list">
          {connections.map((connection) => {
            const { config } = connection
            const provider = isQrProvider(config.kind)
            return (
              <MdCard key={config.id} variant="outlined" padding="md">
                <article className="storage-remote-card-row">
                  <div>
                    <div className="storage-browser-actions">
                      <strong>{config.name}</strong>
                      {!config.enabled && (
                        <MdBadge tone="neutral" variant="tonal">
                          {t('storageRemoteDisabled')}
                        </MdBadge>
                      )}
                    </div>
                    <p>
                      {provider ? providerName(config.kind) : config.url}
                      {config.base_path ? `/${config.base_path}` : ''}
                    </p>
                  </div>
                  <div className="storage-browser-actions">
                    {provider && (
                      <MdButton variant="tonal" disabled={busy} onClick={() => commands.authorize(connection)}>
                        {t(connection.credential_saved ? 'storageQrReconnect' : 'storageQrConnect', {
                          provider: providerName(config.kind),
                        })}
                      </MdButton>
                    )}
                    {config.kind === 'u115' && (
                      <MdButton variant="tonal" disabled={busy} onClick={() => commands.browser(connection)}>
                        {t('storageBrowserConnect')}
                      </MdButton>
                    )}
                    <MdButton
                      variant="outlined"
                      disabled={busy || (provider && !connection.credential_saved)}
                      onClick={() => commands.test(connection)}
                    >
                      {t('storageRemoteTest')}
                    </MdButton>
                    <MdButton variant="outlined" disabled={busy} onClick={() => commands.edit(connection)}>
                      {t('storageRemoteEdit')}
                    </MdButton>
                    <MdButton variant="text" disabled={busy} onClick={() => commands.remove(connection)}>
                      {t('storageRemoteDelete')}
                    </MdButton>
                  </div>
                </article>
              </MdCard>
            )
          })}
        </div>
      )}
      {browserSetup && (
        <form
          className="storage-remote-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) commands.signIn()
          }}
        >
          <MdTextField
            label={t('storageBrokerUrl')}
            value={browserSetup.url}
            type="url"
            required
            maxLength={2048}
            disabled={busy}
            onValueChange={browserSetup.change}
          />
          <div className="storage-browser-actions">
            <MdButton type="submit" variant="filled" disabled={busy}>
              {t('storageBrowserConnect')}
            </MdButton>
            <MdButton type="button" variant="text" onClick={commands.closeAuthorization}>
              {t('cancel')}
            </MdButton>
          </div>
        </form>
      )}
      {authorization && (
        <StorageAuthorization
          authorization={authorization}
          provider={providerName(authorization.kind)}
          close={commands.closeAuthorization}
          t={t}
        />
      )}
      {!authorization && !browserSetup && (
        <form
          className="storage-remote-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) commands.save()
          }}
        >
          <MdTextField
            label={t('storageRemoteName')}
            value={draft.name}
            required
            maxLength={100}
            disabled={busy}
            onValueChange={(value) => commands.change({ name: value })}
          />
          <MdSelect
            label={t('storageRemoteProvider')}
            value={draft.kind}
            disabled={busy}
            onValueChange={(value) => commands.change({ kind: value as StorageConnectionConfig['kind'] })}
          >
            {providers.map(([id, label]) => (
              <option value={id} key={id}>
                {label || t('storageAliPan')}
              </option>
            ))}
          </MdSelect>
          <MdTextField
            label={
              rclone
                ? t('storageRcloneRemote')
                : qr
                  ? t('storageQrAppId', { provider: providerName(draft.kind) })
                  : t(smb ? 'storageSmbShare' : 'storageRemoteUrl')
            }
            value={draft.url}
            type={rclone || qr ? 'text' : 'url'}
            required
            disabled={busy}
            maxLength={rclone ? 100 : qr ? 128 : undefined}
            placeholder={smb ? 'smb://nas/media' : undefined}
            onValueChange={(value) => commands.change({ url: value })}
          />
          <MdTextField
            label={t('storageRemotePath')}
            value={draft.base_path}
            disabled={busy}
            placeholder={t('storageRemotePathPlaceholder')}
            onValueChange={(value) => commands.change({ base_path: value })}
          />
          {usesPassword && (
            <>
              <MdTextField
                label={t('storageRemoteUsername')}
                value={credentials.username}
                autoComplete="username"
                disabled={busy}
                onValueChange={credentials.setUser}
              />
              <MdTextField
                label={t('storageRemotePassword')}
                value={credentials.password}
                type="password"
                autoComplete="new-password"
                disabled={busy}
                onValueChange={credentials.setPassword}
              />
            </>
          )}
          <MdCheckbox
            label={t('storageRemoteEnabled')}
            checked={draft.enabled}
            disabled={busy}
            onChange={(checked) => commands.change({ enabled: checked })}
          />
          <div className="storage-browser-actions">
            <MdButton type="submit" variant="filled" disabled={busy}>
              {t('storageRemoteSave')}
            </MdButton>
            <MdButton type="button" variant="text" disabled={busy} onClick={() => commands.edit()}>
              {t('cancel')}
            </MdButton>
          </div>
        </form>
      )}
    </section>
  )
}

function StorageAuthorization({
  authorization,
  provider,
  close,
  t,
}: {
  authorization: Authorization
  provider: string
  close: () => void
  t: TranslateStorage
}) {
  const { browser, qr, status } = authorization
  const title = browser ? t('storageBrowserConnect') : t('storageQrCode', { provider })
  const statusText = {
    waiting: browser ? 'storageBrowserWaiting' : 'storageQrWaiting',
    scanned: 'storageQrScanned',
    connected: 'storageQrConnected',
    expired: browser ? 'storageBrowserExpired' : 'storageQrExpired',
  } as const
  return (
    <section className="storage-qr-authorization" aria-label={title}>
      {qr &&
        (status === 'waiting' || status === 'scanned') &&
        (qr.image ? (
          <img src={`data:${qr.image.mime_type};base64,${qr.image.data}`} alt={title} width={160} height={160} />
        ) : (
          <MdTextField label={t('storageQrUrl')} value={qr.qr_url} readOnly />
        ))}
      <div className="storage-qr-status">
        <p role="status">{t(statusText[status], { provider })}</p>
        <div className="storage-browser-actions">
          {browser && status === 'waiting' && (
            <MdButton
              as="a"
              href={browser}
              variant="filled"
              icon={<ExternalLink size={16} />}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('storageBrowserLink')}
            </MdButton>
          )}
          <MdButton variant="outlined" onClick={close}>
            {t('close')}
          </MdButton>
        </div>
      </div>
    </section>
  )
}
