import { Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { McpClient, McpClientConfig } from '@/shared/api/generated'
import {
  MdButton,
  MdCard,
  MdCheckbox,
  MdDialog,
  MdIconButton,
  MdSelect,
  MdSpinner,
  MdTextarea,
  MdTextField,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import { ConnectionError, ConnectionSection, type Translate } from './Connections'

export type ClientSecret = { name: string; value: string }

function ToolList({ client, t }: { client: McpClient; t: Translate }) {
  return (
    <details className="connection-tools-details">
      <summary className="connection-tools-summary">{t('mcpClientTools', { count: client.tools.length })}</summary>
      <ul className="connection-client-tools">
        {client.tools.map((tool) => (
          <li key={tool.name}>
            <strong>{tool.original_name}</strong>
            {tool.description && <p>{tool.description}</p>}
            <details>
              <summary>{t('mcpClientSchema')}</summary>
              <pre>{JSON.stringify(tool.input_schema, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ul>
    </details>
  )
}

function ClientEditor({
  draft,
  argumentsText,
  secrets,
  clear,
  busy,
  change,
  setArguments,
  changeClear,
  addSecret,
  changeSecret,
  removeSecret,
  save,
  cancel,
  t,
}: {
  draft: McpClientConfig
  argumentsText: string
  secrets: ClientSecret[]
  clear: boolean
  busy: boolean
  change: (values: Partial<McpClientConfig>) => void
  setArguments: (value: string) => void
  changeClear: (value: boolean) => void
  addSecret: () => void
  changeSecret: (index: number, value: Partial<ClientSecret>) => void
  removeSecret: (index: number) => void
  save: () => void
  cancel: () => void
  t: Translate
}) {
  const stdio = draft.transport === 'stdio'
  return (
    <form
      className="connection-group"
      aria-label={t('mcpClientEditor')}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <fieldset disabled={busy} className="connection-form">
        <legend>{t('mcpClientEditor')}</legend>
        <div className="connection-client-fields">
          <MdTextField
            label={t('mcpClientName')}
            value={draft.name}
            maxLength={100}
            required
            onValueChange={(value) => change({ name: value })}
          />
          <MdSelect
            label={t('mcpClientTransport')}
            value={draft.transport}
            onValueChange={(value) => change({ transport: value as McpClientConfig['transport'] })}
          >
            <option value="streamable_http">{t('mcpClientTransport_streamable_http')}</option>
            <option value="stdio">{t('mcpClientTransport_stdio')}</option>
            <option value="sse">{t('mcpClientTransport_sse')}</option>
          </MdSelect>
        </div>
        {stdio ? (
          <>
            <MdTextField
              label={t('mcpClientCommand')}
              hint={t('mcpClientStdioHint')}
              value={draft.command}
              maxLength={2048}
              required
              onValueChange={(value) => change({ command: value })}
            />
            <MdTextarea
              label={t('mcpClientArguments')}
              value={argumentsText}
              rows={3}
              spellCheck={false}
              required
              onValueChange={setArguments}
            />
            <MdTextField
              label={t('mcpClientDirectory')}
              value={displayPath(draft.working_directory)}
              maxLength={4096}
              onValueChange={(value) => change({ working_directory: value })}
            />
          </>
        ) : (
          <MdTextField
            label={t('mcpClientUrl')}
            value={draft.url}
            type="url"
            maxLength={2048}
            placeholder="https://example.com/mcp"
            required
            onValueChange={(value) => change({ url: value })}
          />
        )}
        <div className="connection-client-fields">
          <MdTextField
            label={t('mcpClientTimeout')}
            value={Number.isFinite(draft.timeout_seconds) ? String(draft.timeout_seconds) : ''}
            type="number"
            min={1}
            max={600}
            required
            onValueChange={(value) => change({ timeout_seconds: value ? Number(value) : Number.NaN })}
          />
          <MdCheckbox
            label={t('enabled')}
            checked={draft.enabled}
            onChange={(checked) => change({ enabled: checked })}
          />
        </div>
        {!!draft.id && (
          <MdCheckbox
            label={t('mcpClientClearCredentials')}
            checked={clear}
            onChange={(checked) => changeClear(checked)}
          />
        )}
        {secrets.map((secret, index) => (
          <div key={index} className="connection-client-secret">
            <MdTextField
              label={t(stdio ? 'mcpClientEnvName' : 'mcpClientHeaderName')}
              value={secret.name}
              disabled={clear}
              maxLength={100}
              required
              onValueChange={(value) => changeSecret(index, { name: value })}
            />
            <MdTextField
              label={t('mcpClientSecretValue')}
              value={secret.value}
              disabled={clear}
              type="password"
              autoComplete="new-password"
              maxLength={8192}
              required
              onValueChange={(value) => changeSecret(index, { value })}
            />
            <MdIconButton
              icon={<Trash2 size={16} />}
              aria-label={t('remove')}
              disabled={clear}
              onClick={() => removeSecret(index)}
            />
          </div>
        ))}
        <div className="connection-actions">
          <MdButton type="button" variant="tonal" icon={<Plus size={16} />} disabled={clear} onClick={addSecret}>
            {t(stdio ? 'mcpClientAddEnv' : 'mcpClientAddHeader')}
          </MdButton>
        </div>
        <div className="connection-actions">
          <MdButton variant="filled" type="submit">
            {t('mcpClientSave')}
          </MdButton>
          <MdButton type="button" variant="text" onClick={cancel}>
            {t('cancel')}
          </MdButton>
        </div>
      </fieldset>
    </form>
  )
}

export function ClientConnections({
  desktop,
  open,
  toggle,
  clients,
  draft,
  loaded,
  busy,
  error,
  argumentsText,
  secrets,
  clear,
  reload,
  edit,
  discover,
  remove,
  credentialName,
  change,
  setArguments,
  changeClear,
  addSecret,
  changeSecret,
  removeSecret,
  save,
  cancel,
  t,
}: {
  desktop: boolean
  open: boolean
  toggle: (open: boolean) => void
  clients: McpClient[]
  draft: McpClientConfig | null
  loaded: boolean
  busy: string
  error: string
  argumentsText: string
  secrets: ClientSecret[]
  clear: boolean
  reload: () => void
  edit: (client?: McpClient) => void
  discover: (client: McpClient) => void
  remove: (client: McpClient) => void
  credentialName: (name: string) => string
  change: (values: Partial<McpClientConfig>) => void
  setArguments: (value: string) => void
  changeClear: (value: boolean) => void
  addSecret: () => void
  changeSecret: (index: number, value: Partial<ClientSecret>) => void
  removeSecret: (index: number) => void
  save: () => void
  cancel: () => void
  t: Translate
}) {
  const [removing, setRemoving] = useState<McpClient | null>(null)
  return (
    <ConnectionSection label={t('mcpClientsTitle')} open={open} toggle={toggle}>
      {!desktop && <p>{t('mcpClientsDesktop')}</p>}
      {error && <ConnectionError>{error}</ConnectionError>}
      {desktop && (
        <div className="connection-actions">
          <MdButton variant="tonal" icon={<Plus size={16} />} disabled={!!busy} onClick={() => edit()}>
            {t('mcpClientAdd')}
          </MdButton>
          <MdButton variant="text" icon={<RefreshCw size={16} />} disabled={!!busy} onClick={reload}>
            {t('refresh')}
          </MdButton>
        </div>
      )}
      {busy === 'load' && <MdSpinner aria-label={t('loading')} />}
      {loaded && !clients.length && <p className="connection-secondary">{t('mcpClientEmpty')}</p>}
      {clients.map((client) => (
        <MdCard key={client.config.id} variant="outlined" padding="md" className="connection-group connection-client">
          <div className="connection-heading">
            <h3>{client.config.name}</h3>
            {!client.config.enabled && <small>{t('assistantModelDisabled')}</small>}
          </div>
          <p className="connection-secondary">{t(`mcpClientTransport_${client.config.transport}`)}</p>
          <code>{client.config.transport === 'stdio' ? client.config.command : client.config.url}</code>
          <small>
            {client.credential_names.length
              ? client.credential_names.map(credentialName).join(' · ')
              : t(client.credential_saved ? 'credentialSaved' : 'mcpClientNoCredentials')}
          </small>
          <div className="connection-actions">
            <MdButton variant="outlined" disabled={!!busy} onClick={() => edit(client)}>
              {t('mcpClientEdit')}
            </MdButton>
            <MdButton variant="tonal" disabled={!!busy} onClick={() => discover(client)}>
              {t(client.config.transport === 'stdio' ? 'mcpClientStartDiscover' : 'mcpClientDiscover')}
            </MdButton>
            <MdButton variant="text" disabled={!!busy} onClick={() => setRemoving(client)}>
              {t('remove')}
            </MdButton>
          </div>
          {client.discovered_at && !client.tools.length && (
            <p role="status">{t('mcpClientDiscovered', { count: 0 })}</p>
          )}
          {client.tools.length > 0 && (
            <div aria-live="polite">
              <ToolList client={client} t={t} />
            </div>
          )}
        </MdCard>
      ))}
      {draft && (
        <ClientEditor
          draft={draft}
          argumentsText={argumentsText}
          secrets={secrets}
          clear={clear}
          busy={!!busy}
          change={change}
          setArguments={setArguments}
          changeClear={changeClear}
          addSecret={addSecret}
          changeSecret={changeSecret}
          removeSecret={removeSecret}
          save={save}
          cancel={cancel}
          t={t}
        />
      )}
      <MdDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t('remove')}
        size="sm"
        actions={
          <>
            <MdButton variant="text" onClick={() => setRemoving(null)}>
              {t('cancel')}
            </MdButton>
            <MdButton
              variant="filled"
              onClick={() => {
                if (removing) remove(removing)
                setRemoving(null)
              }}
            >
              {t('remove')}
            </MdButton>
          </>
        }
      >
        <p>{t('mcpClientDeleteConfirm', { name: removing?.config.name ?? '' })}</p>
      </MdDialog>
    </ConnectionSection>
  )
}
