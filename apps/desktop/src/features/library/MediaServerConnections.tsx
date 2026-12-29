import { Plus } from 'lucide-react'
import type { MediaServerConfig, MediaServerInstance, ServerLibrary } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdBanner, MdButton, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import { ScanPathFields } from './ScanPathFields'
import './server-connections.css'

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string
type Login = { username: string; password: string; access_code: string }

const scanProviders = new Set(['jellyfin', 'emby', 'plex', 'vyo', 'trimemedia', 'ugreen_internal', 'zspace'])

export function MediaServerConnections({
  servers,
  editing,
  busy,
  tested,
  error,
  edit,
  test,
  remove,
  retry,
  t,
}: {
  servers: readonly MediaServerInstance[]
  editing: React.ReactNode
  busy: boolean
  tested: string | null
  error: string
  edit: (config?: MediaServerConfig) => void
  test: (id: string) => void
  remove: (config: MediaServerConfig) => void
  retry: () => void
  t: Translate
}) {
  const title = t('serverConnections')
  return (
    <section className="server-connections" aria-label={title} aria-busy={busy}>
      <div className="server-connections-heading">
        <h2>{title}</h2>
        <MdButton variant="tonal" icon={<Plus size={15} />} disabled={busy} onClick={() => edit()}>
          {t('serverAdd')}
        </MdButton>
      </div>
      {servers.map(({ config, credential_saved }) => (
        <article key={config.id} className="server-connection-row">
          <div>
            <div className="server-connection-actions">
              <h3>{config.name}</h3>
              {!config.enabled && (
                <MdBadge variant="tonal" tone="neutral">
                  {t('disabled')}
                </MdBadge>
              )}
            </div>
            <p>{config.url}</p>
            <p>
              {providerLabel(config.kind, t)} · {t(credential_saved ? 'credentialSaved' : 'credentialMissing')}
              {config.sync_enabled &&
                config.enabled &&
                ` · ${t('serverIntervalSummary', { minutes: config.sync_interval_minutes })}`}
            </p>
          </div>
          <div className="server-connection-actions">
            <MdButton variant="outlined" disabled={busy} onClick={() => edit(config)}>
              {t('settings')}
            </MdButton>
            {config.enabled && (
              <MdButton variant="text" disabled={busy} onClick={() => test(config.id)}>
                {t(tested === config.id ? 'connectionSuccess' : 'test')}
              </MdButton>
            )}
            <MdButton variant="text" disabled={busy} onClick={() => remove(config)}>
              {t('remove')}
            </MdButton>
          </div>
        </article>
      ))}
      {error && (
        <MdBanner
          tone="error"
          actions={
            <MdButton variant="tonal" disabled={busy} onClick={retry}>
              {t('browseRetry')}
            </MdButton>
          }
        >
          <span role="alert">{error}</span>
        </MdBanner>
      )}
      {editing}
    </section>
  )
}

const providers = [
  ['jellyfin', 'Jellyfin'],
  ['emby', 'Emby'],
  ['plex', 'Plex'],
  ['kodi', 'Kodi'],
  ['navidrome', 'Navidrome'],
  ['vyo', 'Vyo'],
] as const
const localizedProviders = {
  trimemedia: 'trimeProvider',
  zspace: 'zspaceProvider',
  ugreen: 'ugreenProvider',
  ugreen_internal: 'ugreenInternalProvider',
} as const

function providerLabel(kind: string, t: Translate) {
  if (Object.hasOwn(localizedProviders, kind)) return t(localizedProviders[kind as keyof typeof localizedProviders])
  return providers.find(([id]) => id === kind)?.[1] ?? kind
}

export function MediaServerEditor({
  draft,
  credentials,
  update,
  changeProvider,
  library,
  busy,
  canSave,
  cancel,
  submit,
  t,
}: {
  draft: MediaServerConfig
  credentials: {
    usesLogin: boolean
    editingLogin: boolean
    token: string
    setToken: (value: string) => void
    clear: boolean
    setClear: (value: boolean) => void
    saved: boolean
    login: Login
    changeLogin: (values: Partial<Login>) => void
  }
  update: (values: Partial<MediaServerConfig>) => void
  changeProvider: (provider: string) => void
  library: {
    items: readonly ServerLibrary[]
    all: boolean
    setAll: (value: boolean) => void
    load: () => void
    canLoad: boolean
  }
  busy: boolean
  canSave: boolean
  cancel: () => void
  submit: () => void
  t: Translate
}) {
  const selected = draft.sync_libraries
  const { login, changeLogin } = credentials
  return (
    <form
      className="server-connection-editor"
      aria-label={t('serverEdit')}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <h3>{t(draft.id ? 'serverEdit' : 'serverAdd')}</h3>
      <fieldset disabled={busy}>
        <div className="server-connection-fields">
          <MdTextField
            label={t('serverConnectionName')}
            value={draft.name}
            required
            maxLength={100}
            onValueChange={(name) => update({ name })}
          />
          <MdSelect label={t('mediaServer')} value={draft.kind} onValueChange={changeProvider}>
            {[...providers.map(([id]) => id), ...Object.keys(localizedProviders)].map((kind) => (
              <option key={kind} value={kind}>
                {providerLabel(kind, t)}
              </option>
            ))}
          </MdSelect>
          <MdTextField
            label={t('serviceUrl')}
            containerClassName="full-width"
            value={draft.url}
            type="url"
            required
            maxLength={4096}
            spellCheck={false}
            onValueChange={(url) => update({ url })}
          />
        </div>
        <div className="server-connection-fields">
          {credentials.usesLogin ? (
            <>
              <MdTextField
                label={t('username')}
                value={login.username}
                disabled={credentials.clear}
                required={credentials.editingLogin && !credentials.clear}
                autoComplete="off"
                maxLength={256}
                onValueChange={(username) => changeLogin({ username })}
              />
              <MdTextField
                label={t('password')}
                value={login.password}
                type="password"
                disabled={credentials.clear}
                required={credentials.editingLogin && !credentials.clear}
                autoComplete="new-password"
                maxLength={1024}
                onValueChange={(password) => changeLogin({ password })}
              />
              {draft.kind === 'trimemedia' && (
                <MdTextField
                  label={t('trimeAccessCode')}
                  value={login.access_code}
                  type="password"
                  disabled={credentials.clear}
                  autoComplete="off"
                  maxLength={512}
                  onValueChange={(access_code) => changeLogin({ access_code })}
                />
              )}
            </>
          ) : (
            <MdTextField
              label={t('apiKey')}
              hint={t(
                draft.kind === 'kodi'
                  ? 'kodiTokenHint'
                  : draft.kind === 'navidrome'
                    ? 'navidromeTokenHint'
                    : 'serverTokenHint',
              )}
              containerClassName="full-width"
              value={credentials.token}
              type="password"
              disabled={credentials.clear}
              autoComplete="new-password"
              maxLength={8192}
              onValueChange={credentials.setToken}
            />
          )}
          {credentials.saved && (
            <div className="full-width">
              <MdCheckbox
                label={t(credentials.usesLogin ? 'serverClearLogin' : 'serverClearToken')}
                checked={credentials.clear}
                onChange={credentials.setClear}
              />
            </div>
          )}
        </div>
        <div className="server-connection-fields">
          <div className="server-connection-checks">
            <MdCheckbox
              label={t('serverEnabled')}
              checked={draft.enabled}
              onChange={(enabled) => update({ enabled })}
            />
            <MdCheckbox
              label={t('serverSyncEnabled')}
              checked={draft.sync_enabled}
              onChange={(sync_enabled) => update({ sync_enabled })}
            />
          </div>
          <MdTextField
            label={t('serverInterval')}
            value={Number.isFinite(draft.sync_interval_minutes) ? String(draft.sync_interval_minutes) : ''}
            type="number"
            min={1}
            max={10080}
            step={1}
            required
            onChange={(event) => update({ sync_interval_minutes: event.currentTarget.valueAsNumber })}
          />
          {scanProviders.has(draft.kind) && (
            <ScanPathFields paths={draft.scan_paths ?? []} change={(scan_paths) => update({ scan_paths })} t={t} />
          )}
        </div>
        <div className="server-library-selection">
          <div className="server-connections-heading">
            <h3>{t('serverLibraries')}</h3>
            <MdButton variant="outlined" disabled={!library.canLoad} onClick={library.load}>
              {t('serverLoadLibraries')}
            </MdButton>
          </div>
          {!library.canLoad && <p>{t('serverLoadHint')}</p>}
          <MdCheckbox
            label={t('serverAllLibraries')}
            checked={library.all}
            disabled={!library.items.length && library.all}
            onChange={library.setAll}
          />
          {!library.all && (
            <>
              {library.items.map(({ id, name }) => (
                <MdCheckbox
                  key={id}
                  label={name}
                  checked={selected.includes(id)}
                  onChange={(checked) =>
                    update({
                      sync_libraries: checked ? [...selected, id] : selected.filter((item) => item !== id),
                    })
                  }
                />
              ))}
              {!selected.length && <p>{t('serverSelectAtLeastOne')}</p>}
              {!library.items.length && !!selected.length && (
                <p>{t('serverSelectedLibraries', { ids: selected.join(', ') })}</p>
              )}
            </>
          )}
        </div>
      </fieldset>
      <div className="server-connection-actions">
        <MdButton variant="filled" type="submit" disabled={busy || !canSave}>
          {t('save')}
        </MdButton>
        <MdButton variant="outlined" disabled={busy} onClick={cancel}>
          {t('cancel')}
        </MdButton>
      </div>
    </form>
  )
}
