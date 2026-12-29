import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Eye, EyeOff, Monitor, Server } from 'lucide-react'
import { type FormEvent, useId, useState } from 'react'
import { desktop, errorMessage, setServerGeneration } from '@/shared/api/client'
import type { Settings } from '@/shared/api/generated'
import { type Appearance, loadClientAppearance, readAppearance } from '@/shared/appearance'
import { component } from '@/shared/controller'
import { setLanguage, translate } from '@/shared/i18n'
import {
  MdBanner,
  MdButton,
  MdDialog,
  MdIconButton,
  MdRadio,
  MdSpinner,
  MdTextField,
  type MdTextFieldProps,
} from '@/shared/material'
import appIcon from '../../assets/icon.svg'
import { ShellTheme } from './Shell'
import { WindowControls } from './WindowControls'
import { WorkspaceHost } from './WorkspaceHost'
import { useWindowChrome } from './window-chrome'
import './desktop.css'

export type ServerTarget = 'local' | 'remote'
export interface ServerSession {
  generation: number
  target: ServerTarget
  endpoint: string | null
  settings: Settings
}
interface ServerSelection {
  local_available: boolean
  target: ServerTarget
  endpoint: string | null
  session: ServerSession | null
}

function applySession(session: ServerSession) {
  setServerGeneration(session.generation)
}

export function Desktop({ initialAppearance }: { initialAppearance: Appearance }) {
  const [selection, setSelection] = useState<ServerSelection>()
  const [loading, setLoading] = useState(desktop)
  const [failure, setFailure] = useState('')
  const [switching, setSwitching] = useState<ServerSelection>()
  const [appearance, setAppearance] = useState<Appearance>(initialAppearance)
  const t: typeof translate = (key, params) => translate(key, params, appearance.language)

  async function load() {
    setLoading(true)
    setFailure('')
    try {
      const [saved, clientAppearance] = await Promise.all([
        invoke<ServerSelection>('server_selection'),
        loadClientAppearance(),
      ])
      setAppearance(clientAppearance)
      setLanguage(clientAppearance.language)
      if (saved.session) applySession(saved.session)
      setSelection(saved)
    } catch (error) {
      setFailure(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  useState(() => {
    if (desktop) void load()
  })

  async function switchServer() {
    setAppearance(readAppearance())
    try {
      setSwitching(await invoke<ServerSelection>('server_selection', { switching: true }))
    } catch {
      // The last selection can still be used if the native check is temporarily unavailable.
      setSwitching(selection)
    }
  }

  function connected(session: ServerSession) {
    if (!selection) return
    if (selection.session) {
      // Discard the previous document, including drafts, modal state, cached data,
      // pending handlers and module-level stores.
      window.location.reload()
      return
    }
    applySession(session)
    setSelection({ ...selection, target: session.target, endpoint: session.endpoint ?? selection.endpoint, session })
  }

  if (!desktop) return <WorkspaceHost />
  if (selection?.session) {
    return (
      <>
        <WorkspaceHost
          settings={selection.session.settings}
          server={selection.session}
          switchServer={() => void switchServer()}
        />
        {switching && (
          <ShellTheme appearance={appearance}>
            <ServerChooser selection={switching} t={t} connected={connected} cancel={() => setSwitching(undefined)} />
          </ShellTheme>
        )}
      </>
    )
  }
  return (
    <ShellTheme appearance={appearance}>
      <div className="startup-window">
        {!loading && <StartupTitlebar />}
        <main className="startup">
          <section
            className={selection ? 'startup-card' : 'startup-card startup-status'}
            aria-labelledby="startup-title"
          >
            {selection ? (
              <ServerChooser selection={selection} t={t} connected={connected} />
            ) : (
              <>
                <StartupBrand />
                {loading ? (
                  <div className="startup-loading" role="status" aria-live="polite">
                    <MdSpinner aria-label={t('loading')} />
                    <span>{t('loading')}</span>
                  </div>
                ) : (
                  <>
                    <MdBanner tone="error">{failure}</MdBanner>
                    <div className="startup-actions">
                      <MdButton variant="outlined" onClick={() => void getCurrentWindow().close()}>
                        {t('startupQuit')}
                      </MdButton>
                      <MdButton variant="filled" onClick={() => void load()}>
                        {t('startupRetry')}
                      </MdButton>
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </main>
      </div>
    </ShellTheme>
  )
}

const StartupTitlebar = component((scope) => {
  const chrome = useWindowChrome(scope)
  const bindTitlebar = (element: HTMLElement | null) => {
    if (!element) return
    element.addEventListener('mousedown', chrome.drag)
    return () => element.removeEventListener('mousedown', chrome.drag)
  }
  return () =>
    chrome.available && (
      <header className="startup-titlebar native-titlebar" ref={bindTitlebar}>
        <WindowControls
          resize={chrome.resize}
          maximized={chrome.maximized.value}
          busy={chrome.busy.value}
          failed={chrome.failed.value}
          minimize={chrome.minimize}
          maximize={chrome.toggleMaximize}
          close={chrome.close}
          closeToTray={false}
          dismiss={() => {
            chrome.failed.value = false
          }}
        />
      </header>
    )
})

function StartupBrand() {
  return (
    <div className="startup-brand">
      <img src={appIcon} alt="" width={48} height={48} />
      <h1 id="startup-title">MoviePilot Desktop</h1>
    </div>
  )
}

function PasswordInput({ t, ...props }: MdTextFieldProps & { t: typeof translate }) {
  const [visible, setVisible] = useState(false)
  const label = t(visible ? 'startupHidePassword' : 'startupShowPassword')
  return (
    <MdTextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailingIcon={
        <MdIconButton
          type="button"
          aria-label={label}
          title={label}
          disabled={props.disabled}
          icon={visible ? <EyeOff size={18} /> : <Eye size={18} />}
          onClick={() => setVisible(!visible)}
        />
      }
    />
  )
}

function ServerChooser({
  selection,
  t,
  connected,
  cancel,
}: {
  selection: ServerSelection
  t: typeof translate
  connected: (session: ServerSession) => void
  cancel?: () => void
}) {
  const [target, setTarget] = useState<ServerTarget>(
    selection.local_available ? (selection.session?.target ?? selection.target) : 'remote',
  )
  const [endpoint, setEndpoint] = useState(selection.endpoint ?? '')
  const [remoteUsername, setRemoteUsername] = useState('')
  const [remotePassword, setRemotePassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [setup, setSetup] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const localDescriptionId = useId()
  const remoteDescriptionId = useId()
  const rememberedEndpoint = !!selection.endpoint && endpoint.trim() === selection.endpoint
  const title = t(cancel ? 'switchServer' : 'chooseServer')
  const localSetup = target === 'local' && setup
  const passwordMismatch = localSetup && failure === t('initialPasswordMismatch')
  const detailTitle = t(
    target === 'remote' ? 'startupRemoteSignIn' : localSetup ? 'createInitialAdmin' : 'startupLocalConnect',
  )
  const DetailHeading = cancel ? 'h3' : 'h2'

  function selectTarget(next: ServerTarget) {
    setTarget(next)
    setFailure('')
    setPassword('')
    setConfirmation('')
    setRemotePassword('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setFailure('')
    try {
      if (setup && target === 'local') {
        if (password !== confirmation) {
          setFailure(t('initialPasswordMismatch'))
          return
        }
        await invoke('initialize_local', { username: username.trim(), password })
        setSetup(false)
        setPassword('')
        setConfirmation('')
      }
      const session = await invoke<ServerSession>('select_server', {
        target,
        endpoint: target === 'remote' ? endpoint.trim() : null,
        username: target === 'remote' ? remoteUsername.trim() || null : null,
        password: target === 'remote' ? remotePassword || null : null,
      })
      setRemotePassword('')
      connected(session)
    } catch (error) {
      if (
        target === 'local' &&
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'setup_required'
      ) {
        setSetup(true)
      } else {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'already_initialized') {
          setSetup(false)
          setPassword('')
          setConfirmation('')
        }
        setFailure(errorMessage(error))
      }
    } finally {
      setBusy(false)
    }
  }

  const form = (
    <form className="server-selection" aria-busy={busy} onSubmit={(event) => void submit(event)}>
      {selection.local_available && (
        <div className="server-options">
          {!cancel && (
            <>
              <StartupBrand />
              <h2 className="server-options-title">{title}</h2>
            </>
          )}
          <div className="server-options-list" role="radiogroup" aria-label={title}>
            <div className={`server-option${target === 'local' ? ' selected' : ''}`}>
              <MdRadio
                name="server-target"
                value="local"
                checked={target === 'local'}
                disabled={busy}
                aria-label={t('serverLocal')}
                aria-describedby={localDescriptionId}
                onSelect={() => selectTarget('local')}
                label={
                  <span className="server-option-label">
                    <Monitor size={22} className="server-option-icon" aria-hidden />
                    <span className="server-option-copy">
                      <strong>{t('serverLocal')}</strong>
                      <span id={localDescriptionId}>{t('startupLocalDescription')}</span>
                    </span>
                  </span>
                }
              />
            </div>
            <div className={`server-option${target === 'remote' ? ' selected' : ''}`}>
              <MdRadio
                name="server-target"
                value="remote"
                checked={target === 'remote'}
                disabled={busy}
                aria-label={t('serverRemote')}
                aria-describedby={remoteDescriptionId}
                onSelect={() => selectTarget('remote')}
                label={
                  <span className="server-option-label">
                    <Server size={22} className="server-option-icon" aria-hidden />
                    <span className="server-option-copy">
                      <strong>{t('serverRemote')}</strong>
                      <span id={remoteDescriptionId}>{t('startupRemoteDescription')}</span>
                    </span>
                  </span>
                }
              />
            </div>
          </div>
        </div>
      )}
      <div className="server-details">
        {!selection.local_available && !cancel && <StartupBrand />}
        <header className="server-details-heading">
          <DetailHeading>{detailTitle}</DetailHeading>
          {target === 'local' && <p>{t(localSetup ? 'startupInitialAdminDescription' : 'startupLocalAccess')}</p>}
        </header>
        {localSetup && (
          <div className="server-fields">
            <MdTextField
              label={t('initialAdminUsername')}
              required
              value={username}
              autoComplete="username"
              maxLength={128}
              disabled={busy}
              onValueChange={setUsername}
            />
            <PasswordInput
              t={t}
              label={t('initialAdminPassword')}
              hint={t('initialPasswordHint')}
              required
              value={password}
              autoComplete="new-password"
              disabled={busy}
              onValueChange={(value) => {
                setPassword(value)
                if (passwordMismatch) setFailure('')
              }}
            />
            <PasswordInput
              t={t}
              label={t('initialAdminConfirmPassword')}
              required
              error={passwordMismatch ? t('initialPasswordMismatch') : undefined}
              value={confirmation}
              autoComplete="new-password"
              disabled={busy}
              onValueChange={(value) => {
                setConfirmation(value)
                if (passwordMismatch) setFailure('')
              }}
            />
          </div>
        )}
        {target === 'remote' && (
          <div className="server-fields">
            <MdTextField
              label={t('remoteConnectionEndpoint')}
              required
              type="url"
              value={endpoint}
              placeholder="https://moviepilot.example.com"
              spellCheck={false}
              disabled={busy}
              onValueChange={setEndpoint}
            />
            <MdTextField
              label={t('remoteAccountUsername')}
              required={!rememberedEndpoint}
              value={remoteUsername}
              autoComplete="username"
              disabled={busy}
              onValueChange={setRemoteUsername}
            />
            <PasswordInput
              t={t}
              label={t('initialAdminPassword')}
              required={!rememberedEndpoint}
              hint={rememberedEndpoint ? t('remoteSavedSession') : undefined}
              value={remotePassword}
              autoComplete="current-password"
              disabled={busy}
              onValueChange={setRemotePassword}
            />
          </div>
        )}
        {failure && <MdBanner tone="error">{failure}</MdBanner>}
        <div className="startup-actions">
          {cancel ? (
            <MdButton type="button" variant="text" disabled={busy} onClick={cancel}>
              {t('cancel')}
            </MdButton>
          ) : (
            <MdButton type="button" variant="outlined" onClick={() => void getCurrentWindow().close()}>
              {t('startupQuit')}
            </MdButton>
          )}
          <MdButton
            variant="filled"
            type="submit"
            disabled={busy}
            icon={busy ? <MdSpinner aria-label={t('startupConnecting')} /> : undefined}
          >
            {t(busy ? 'startupConnecting' : localSetup ? 'createInitialAdmin' : 'remoteConnectionConnect')}
          </MdButton>
        </div>
      </div>
    </form>
  )
  return cancel ? (
    <MdDialog
      open
      onClose={() => {
        if (!busy) cancel()
      }}
      closeLabel={t('close')}
      title={title}
      size="md"
      className="server-dialog"
    >
      {form}
    </MdDialog>
  ) : (
    form
  )
}
