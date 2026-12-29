import { CheckCircle2, ChevronRight, MoreHorizontal, Plus, Server } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { DownloaderConnections as Connections, DownloaderConfig } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  MdBadge,
  MdBanner,
  MdButton,
  MdCheckbox,
  MdDialog,
  MdIconButton,
  MdMenu,
  MdSelect,
  MdSpinner,
  MdSwitch,
  MdTextField,
} from '@/shared/material'
import { DestinationDirectory } from './DestinationFields'
import { providers } from './ProviderSettings'
import './connections.css'

type Translate = (key: TranslationKey, values?: Record<string, string>) => string

const newConnection: DownloaderConfig = {
  id: '',
  revision: '',
  name: '',
  kind: 'qbittorrent',
  url: '',
  username: '',
  enabled: true,
  download_directory: null,
  path_mappings: [],
}

export function DownloaderConnections({
  state,
  load,
  locale,
  t,
}: {
  state: Connections
  load: () => Promise<void>
  locale: string
  t: Translate
}) {
  const heading = useId()
  const editorForm = useRef<HTMLFormElement>(null)
  const [draft, setDraft] = useState<DownloaderConfig>()
  const [remove, setRemove] = useState<DownloaderConfig>()
  const [password, setPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [busy, setBusy] = useState(desktop)
  const [failure, setFailure] = useState<unknown>()
  const [tested, setTested] = useState<string>()
  const inFlight = useRef(false)

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFailure(undefined)
    setTested(undefined)
    try {
      await action()
    } catch (error) {
      setFailure(error)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (desktop) void run(load)
  }, [load])

  function edit(config = newConnection) {
    setFailure(undefined)
    setDraft(config)
    setPassword('')
    setClearPassword(false)
  }

  function closeEditor() {
    setDraft(undefined)
    setPassword('')
    setClearPassword(false)
    setFailure(undefined)
  }

  function update(changes: Partial<DownloaderConfig>) {
    setDraft((current) => current && { ...current, ...changes })
  }

  function setDefault(id: string | null) {
    void run(async () => {
      await api({ type: 'set_default_downloader', args: { id } })
      await load()
    })
  }

  function save(config: DownloaderConfig) {
    void run(async () => {
      await api({
        type: 'save_downloader_connection',
        args: { config, password: clearPassword ? '' : password || null },
      })
      closeEditor()
      await load()
    })
  }

  function deleteConnection(config: DownloaderConfig) {
    void run(async () => {
      await api({ type: 'delete_downloader_connection', args: { id: config.id, revision: config.revision } })
      setRemove(undefined)
      await load()
    })
  }

  const passwordSaved = state.instances.some(
    ({ config, credential_saved }) => config.id === draft?.id && credential_saved,
  )
  const failureMessage = failure != null && <MdBanner tone="error">{errorMessage(failure)}</MdBanner>

  return (
    <section className="downloader-connections" lang={locale} aria-labelledby={heading} aria-busy={busy}>
      <div className="downloader-connections-heading">
        <h2 id={heading}>{t('downloaderConnections')}</h2>
        <MdButton variant="tonal" icon={<Plus size={16} />} disabled={busy} onClick={() => edit()}>
          {t('downloaderAdd')}
        </MdButton>
      </div>
      <div className="downloader-connections-list">
        <div className="downloader-connection">
          <Server size={20} aria-hidden="true" />
          <div className="downloader-connection-info">
            <h3>{t('downloaderLegacy')}</h3>
            {!state.default_id && (
              <MdBadge variant="tonal" tone="primary">
                {t('downloaderDefault')}
              </MdBadge>
            )}
          </div>
          {!!state.default_id && (
            <MdButton variant="text" disabled={busy} onClick={() => setDefault(null)}>
              {t('downloaderMakeDefault')}
            </MdButton>
          )}
        </div>
        {state.instances.map(({ config, credential_saved }) => {
          const requiresPassword =
            config.kind === 'qbittorrent' ||
            (!!config.username && (config.kind !== 'rtorrent' || /^https?:/i.test(config.url)))
          const menuItems = [
            ...(config.enabled
              ? [
                  {
                    id: 'test',
                    label: t('test'),
                    onSelect: () =>
                      void run(async () => {
                        await api({ type: 'test_downloader_connection', args: { id: config.id } })
                        setTested(config.id)
                      }),
                  },
                ]
              : []),
            ...(config.enabled && state.default_id !== config.id
              ? [
                  {
                    id: 'default',
                    label: t('downloaderMakeDefault'),
                    onSelect: () => setDefault(config.id),
                  },
                ]
              : []),
            {
              id: 'remove',
              label: t('remove'),
              onSelect: () => {
                setFailure(undefined)
                setRemove(config)
              },
            },
          ]

          return (
            <article className="downloader-connection" key={config.id}>
              <Server size={20} aria-hidden="true" />
              <div className="downloader-connection-info">
                <h3>{config.name}</h3>
                {state.default_id === config.id && (
                  <MdBadge variant="tonal" tone="primary">
                    {t('downloaderDefault')}
                  </MdBadge>
                )}
                {!config.enabled && (
                  <MdBadge variant="tonal" tone="neutral">
                    {t('disabled')}
                  </MdBadge>
                )}
                <p>
                  {providers[config.kind].name} · {config.url}
                </p>
                {tested === config.id ? (
                  <p className="downloader-test-result" role="status">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {t('connectionSuccess')}
                  </p>
                ) : (
                  (credential_saved || requiresPassword) && (
                    <p>{t(credential_saved ? 'credentialSaved' : 'credentialMissing')}</p>
                  )
                )}
              </div>
              <div className="downloader-connection-actions">
                <MdButton
                  variant="text"
                  icon={<ChevronRight size={16} />}
                  trailingIcon
                  disabled={busy}
                  onClick={() => edit(config)}
                >
                  {t('settings')}
                </MdButton>
                <MdMenu
                  items={menuItems}
                  trigger={({ open, toggle }) => (
                    <MdIconButton
                      variant="standard"
                      icon={<MoreHorizontal size={18} />}
                      aria-label={t('downloaderActions', { name: config.name })}
                      aria-expanded={open}
                      disabled={busy}
                      onClick={toggle}
                    />
                  )}
                />
              </div>
            </article>
          )
        })}
      </div>
      {busy && !draft && !remove && <MdSpinner aria-label={t('loading')} />}
      {!draft && !remove && failureMessage}
      {!draft && !remove && failure != null && (
        <MdButton variant="text" onClick={() => void run(load)}>
          {t('browseRetry')}
        </MdButton>
      )}
      <MdDialog
        open={!!draft}
        onClose={() => {
          if (!busy) closeEditor()
        }}
        title={
          draft?.id
            ? (state.instances.find(({ config }) => config.id === draft.id)?.config.name ?? t('settings'))
            : t('downloaderAdd')
        }
        closeLabel={t('close')}
        className="downloader-editor"
        actions={
          <>
            <MdButton variant="text" type="button" disabled={busy} onClick={closeEditor}>
              {t('cancel')}
            </MdButton>
            <MdButton variant="filled" disabled={busy} onClick={() => editorForm.current?.requestSubmit()}>
              {t(busy ? 'saving' : 'save')}
            </MdButton>
          </>
        }
      >
        {draft && (
          <form
            ref={editorForm}
            lang={locale}
            onSubmit={(event) => {
              event.preventDefault()
              save(draft)
            }}
          >
            <fieldset className="downloader-editor-fields" disabled={busy}>
              <MdTextField
                label={t('downloaderConnectionName')}
                required
                value={draft.name}
                maxLength={100}
                onValueChange={(value) => update({ name: value })}
              />
              <MdSelect
                label={t('downloader')}
                value={draft.kind}
                onValueChange={(value) => {
                  if (Object.hasOwn(providers, value)) update({ kind: value as DownloaderConfig['kind'] })
                }}
              >
                {Object.entries(providers).map(([kind, provider]) => (
                  <option key={kind} value={kind}>
                    {provider.name}
                  </option>
                ))}
              </MdSelect>
              <MdTextField
                containerClassName="full-width"
                label={t('serviceUrl')}
                required
                value={draft.url}
                inputMode="url"
                maxLength={4096}
                spellCheck={false}
                placeholder={providers[draft.kind].example}
                onValueChange={(value) => update({ url: value })}
              />
              <MdTextField
                label={t('username')}
                value={draft.username}
                autoComplete="username"
                maxLength={256}
                onValueChange={(value) => update({ username: value })}
              />
              <MdTextField
                label={t('password')}
                hint={passwordSaved && !clearPassword ? t('downloaderPasswordHint') : undefined}
                type="password"
                value={clearPassword ? '' : password}
                disabled={clearPassword}
                autoComplete="new-password"
                maxLength={8192}
                onValueChange={setPassword}
              />
              {passwordSaved && (
                <MdCheckbox
                  className="full-width"
                  label={t('downloaderClearPassword')}
                  checked={clearPassword}
                  onChange={setClearPassword}
                />
              )}
              <MdSwitch
                className="full-width"
                label={t('downloaderEnabled')}
                checked={draft.enabled}
                onChange={(checked) => update({ enabled: checked })}
              />
              <DestinationDirectory
                directory={draft.download_directory}
                systemDefault
                change={(value) => update({ download_directory: value })}
                t={t}
              />
              <div className="downloader-mappings full-width">
                <h3>{t('pathMappings')}</h3>
                {draft.path_mappings.map((mapping, index) => (
                  <div className="downloader-mapping" key={index}>
                    <MdTextField
                      label={t('remotePath')}
                      required
                      value={mapping.remote}
                      onValueChange={(value) =>
                        update({
                          path_mappings: draft.path_mappings.map((item, i) =>
                            i === index ? { ...item, remote: value } : item,
                          ),
                        })
                      }
                    />
                    <MdTextField
                      label={t('localPath')}
                      required
                      value={mapping.local}
                      onValueChange={(value) =>
                        update({
                          path_mappings: draft.path_mappings.map((item, i) =>
                            i === index ? { ...item, local: value } : item,
                          ),
                        })
                      }
                    />
                    <MdButton
                      variant="text"
                      type="button"
                      onClick={() => update({ path_mappings: draft.path_mappings.filter((_, i) => i !== index) })}
                    >
                      {t('remove')}
                    </MdButton>
                  </div>
                ))}
                <MdButton
                  variant="outlined"
                  type="button"
                  icon={<Plus size={16} />}
                  onClick={() => update({ path_mappings: [...draft.path_mappings, { remote: '', local: '' }] })}
                >
                  {t('addMapping')}
                </MdButton>
              </div>
            </fieldset>
            {failureMessage}
          </form>
        )}
      </MdDialog>
      <MdDialog
        open={!!remove}
        onClose={() => {
          if (!busy) {
            setRemove(undefined)
            setFailure(undefined)
          }
        }}
        title={remove ? t('downloaderDeleteConfirm', { name: remove.name }) : ''}
        closeLabel={t('close')}
        size="sm"
        actions={
          <>
            <MdButton
              variant="text"
              disabled={busy}
              onClick={() => {
                setRemove(undefined)
                setFailure(undefined)
              }}
            >
              {t('cancel')}
            </MdButton>
            <MdButton variant="filled" disabled={busy} onClick={() => remove && deleteConnection(remove)}>
              {t('remove')}
            </MdButton>
          </>
        }
      >
        {failureMessage}
      </MdDialog>
    </section>
  )
}
