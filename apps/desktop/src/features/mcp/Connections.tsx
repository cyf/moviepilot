import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { McpConfig, McpState, ServiceTool, ServiceToolCall } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCard, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import './connections.css'

export type Translate = (key: string, params?: Record<string, number | string>) => string

export function ConnectionSection({
  label,
  open,
  toggle,
  children,
}: {
  label: string
  open: boolean
  toggle: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <MdCard variant="outlined" padding="none" className="connection-section">
      <section aria-label={label}>
        <button type="button" className="connection-section-header" aria-expanded={open} onClick={() => toggle(!open)}>
          <span>{label}</span>
          {open ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
        </button>
        {open ? <div className="connection-content">{children}</div> : null}
      </section>
    </MdCard>
  )
}

export function ConnectionError({ children }: { children: ReactNode }) {
  return <MdBanner tone="error">{children}</MdBanner>
}

export function McpConnection({
  desktop,
  open,
  toggle,
  busy,
  error,
  stateError,
  state,
  draft,
  dirty,
  query,
  selected,
  tools,
  toolCount,
  testCount,
  calls,
  callLabel,
  callError,
  toolLabel,
  date,
  change,
  changeQuery,
  changeSelected,
  changeTool,
  save,
  reload,
  test,
  t,
}: {
  desktop: boolean
  open: boolean
  toggle: (open: boolean) => void
  busy: string
  error: string
  stateError: string
  state: McpState | null
  draft: McpConfig | null
  dirty: boolean
  query: string
  selected: boolean
  tools: ServiceTool[]
  toolCount: number
  testCount: number | null
  calls: ServiceToolCall[]
  callLabel: (call: ServiceToolCall) => string
  callError: (code: string) => string
  toolLabel: (name: string) => string
  date: (value: string) => string
  change: (value: Partial<McpConfig>) => void
  changeQuery: (value: string) => void
  changeSelected: (value: boolean) => void
  changeTool: (name: string, selected: boolean) => void
  save: () => void
  reload: () => void
  test: () => void
  t: Translate
}) {
  return (
    <ConnectionSection label={t('mcpTitle')} open={open} toggle={toggle}>
      {!desktop && <p>{t('mcpDesktop')}</p>}
      {error && <ConnectionError>{error}</ConnectionError>}
      {busy === 'load' && <MdSpinner aria-label={t('mcpLoading')} />}
      {desktop && (
        <div className="connection-heading">
          {state && <p role="status">{t(state.running ? 'mcpRunning' : 'mcpStopped')}</p>}
          <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={!!busy} onClick={reload}>
            {t('mcpReload')}
          </MdButton>
        </div>
      )}
      {state && draft && (
        <>
          {stateError && <ConnectionError>{stateError}</ConnectionError>}
          {(state.endpoint || state.api_endpoint) && (
            <dl className="connection-addresses">
              {state.api_endpoint && (
                <>
                  <dt>{t('mcpApiEndpoint')}</dt>
                  <dd>
                    <code>{state.api_endpoint}</code>
                  </dd>
                </>
              )}
              {state.endpoint && (
                <>
                  <dt>{t('mcpMcpEndpoint')}</dt>
                  <dd>
                    <code>{state.endpoint}</code>
                  </dd>
                </>
              )}
            </dl>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              save()
            }}
          >
            <fieldset className="connection-form" disabled={!!busy}>
              <MdCheckbox
                label={t('mcpEnable')}
                checked={draft.enabled}
                onChange={(checked) => change({ enabled: checked })}
              />
              <div className="connection-network">
                <MdTextField
                  label={t('mcpBindAddress')}
                  hint={t('mcpBindHint')}
                  value={draft.bind_address}
                  autoComplete="off"
                  spellCheck={false}
                  required
                  onValueChange={(value) => change({ bind_address: value })}
                />
                <MdTextField
                  label={t('mcpPort')}
                  value={Number.isFinite(draft.port) ? String(draft.port) : ''}
                  type="number"
                  min={1024}
                  max={65535}
                  step={1}
                  required
                  onValueChange={(value) => change({ port: value ? Number(value) : Number.NaN })}
                />
              </div>
              <fieldset className="connection-tools">
                <legend>{t('mcpTools')}</legend>
                <p className="connection-secondary">{t('mcpToolHint')}</p>
                <div className="connection-filters">
                  <MdTextField label={t('mcpFindTools')} value={query} type="search" onValueChange={changeQuery} />
                  <MdCheckbox
                    label={t('mcpSelectedOnly')}
                    checked={selected}
                    onChange={(checked) => changeSelected(checked)}
                  />
                </div>
                <p role="status" className="connection-secondary">
                  {t('mcpToolCount', { selected: draft.tools.length, total: toolCount })}
                </p>
                {tools.length > 0 ? (
                  <ul className="connection-tool-list">
                    {tools.map((tool) => (
                      <li key={tool.name} title={tool.description}>
                        <MdCheckbox
                          label={toolLabel(tool.name)}
                          checked={draft.tools.includes(tool.name)}
                          onChange={(checked) => changeTool(tool.name, checked)}
                        />
                        <small>
                          <code>{tool.name}</code> · {t(tool.read_only ? 'mcpReadOnly' : 'mcpAction')}
                        </small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('mcpNoMatchingTools')}</p>
                )}
              </fieldset>
              <MdButton variant="filled" type="submit" disabled={!dirty || !!busy}>
                {t('mcpSave')}
              </MdButton>
            </fieldset>
          </form>
          <div className="connection-group">
            <div className="connection-actions">
              <MdButton variant="tonal" disabled={!!busy || dirty || !state.running} onClick={test}>
                {t('test')}
              </MdButton>
            </div>
            {testCount !== null && <p role="status">{t('mcpTestSuccess', { count: testCount })}</p>}
          </div>
          <div className="connection-group">
            <h3>{t('mcpHistory')}</h3>
            {!calls.length ? (
              <p className="connection-secondary">{t('mcpNoCalls')}</p>
            ) : (
              <ol className="mcp-history">
                {calls.map((call) => (
                  <li key={call.id}>
                    <div className="connection-heading">
                      <strong>{callLabel(call)}</strong>
                      <span>{t(`serviceToolState_${call.state}`)}</span>
                    </div>
                    <small>{date(call.started_at)}</small>
                    {call.error_code && <p className="connection-secondary">{callError(call.error_code)}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </ConnectionSection>
  )
}
