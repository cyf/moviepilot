import { KeyRound, RefreshCw } from 'lucide-react'
import type { CallbackConfig, CallbackReceiptPage, CallbackStatus } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdBanner, MdButton, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import './server-connections.css'

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string

type Controls = {
  busy: boolean
  available: boolean
  healthLoading: boolean
  receiptsLoading: boolean
  dirty: boolean
  stale: boolean
  refresh: () => void
  save: () => void
  reload: () => void
}

function CallbackMessage({ children, intent }: { children: string; intent: 'warning' | 'error' | 'success' }) {
  if (!children) return null
  return (
    <MdBanner tone={intent}>
      <span role={intent === 'error' ? 'alert' : intent === 'success' ? 'status' : 'note'}>{children}</span>
    </MdBanner>
  )
}

export function CallbackSettings({
  status,
  draft,
  stateLabel,
  action,
  credentials,
  receipts,
  errors,
  notice,
  update,
  t,
}: {
  status: CallbackStatus | null
  draft: CallbackConfig | null
  stateLabel: string
  action: Controls & { discarding: boolean; keepDraft: () => void }
  credentials: {
    token: string
    changeToken: (token: string) => void
    returned: string
    hide: () => void
    confirm: boolean
    request: () => void
    cancel: () => void
    rotate: () => void
  }
  receipts: React.ReactNode
  errors: string[]
  notice: string
  update: (change: Partial<CallbackConfig>) => void
  t: Translate
}) {
  const title = t('callbacksTitle')
  const loading = action.healthLoading || action.receiptsLoading
  const locked = action.busy || !action.available
  return (
    <section className="server-connections callback-settings" aria-label={title}>
      <div className="server-connections-heading">
        <h2>{title}</h2>
        <MdButton
          variant="outlined"
          icon={loading ? <MdSpinner /> : <RefreshCw size={15} />}
          disabled={loading || locked}
          onClick={action.refresh}
        >
          {t('callbacksRefresh')}
        </MdButton>
      </div>
      {errors.map((message) => (
        <CallbackMessage key={message} intent="error">
          {message}
        </CallbackMessage>
      ))}
      {status && draft && (
        <>
          <div className="server-connection-actions">
            <MdBadge variant="tonal" tone={status.running ? 'success' : 'neutral'}>
              {stateLabel}
            </MdBadge>
            <p>{t(status.token_saved ? 'callbacksTokenSaved' : 'callbacksTokenMissing')}</p>
          </div>
          {status.endpoint && (
            <MdTextField label={t('callbacksEndpoint')} value={status.endpoint} readOnly spellCheck={false} />
          )}
          <CallbackMessage intent="success">{notice}</CallbackMessage>
          <form
            className="server-connection-editor"
            aria-label={title}
            onSubmit={(event) => {
              event.preventDefault()
              action.save()
            }}
          >
            <fieldset disabled={locked}>
              <div className="server-connection-fields">
                <div className="full-width callback-options">
                  <MdCheckbox
                    label={t('callbacksEnabled')}
                    checked={draft.enabled}
                    onChange={(enabled) => update({ enabled })}
                  />
                  <MdCheckbox
                    label={t('callbacksBodyDedup')}
                    checked={draft.body_dedup}
                    onChange={(body_dedup) => update({ body_dedup })}
                  />
                  <p>{t('callbacksBodyDedupHint')}</p>
                </div>
                <p className="full-width">{t('callbacksReachability')}</p>
                <MdTextField
                  label={t('callbacksToken')}
                  hint={t('callbacksTokenHint')}
                  containerClassName="full-width"
                  value={credentials.token}
                  type="password"
                  autoComplete="new-password"
                  maxLength={256}
                  spellCheck={false}
                  placeholder={status.token_saved ? '••••••••' : ''}
                  onValueChange={credentials.changeToken}
                />
              </div>
              {action.stale && <CallbackMessage intent="warning">{t('callbacksStale')}</CallbackMessage>}
              <div className="server-connection-actions">
                <MdButton type="submit" variant="filled" disabled={!action.dirty || locked}>
                  {t('callbacksSave')}
                </MdButton>
                <MdButton variant="outlined" disabled={action.healthLoading || locked} onClick={action.reload}>
                  {t('callbacksReload')}
                </MdButton>
              </div>
            </fieldset>
          </form>
          {action.discarding && (
            <div className="callback-confirmation">
              <p>{t('callbacksDiscardPrompt')}</p>
              <div className="server-connection-actions">
                <MdButton variant="tonal" disabled={locked} onClick={action.reload}>
                  {t('callbacksDiscard')}
                </MdButton>
                <MdButton variant="text" disabled={locked} onClick={action.keepDraft}>
                  {t('cancel')}
                </MdButton>
              </div>
            </div>
          )}
          <div className="callback-confirmation">
            <MdButton
              variant="outlined"
              icon={<KeyRound size={15} />}
              disabled={locked || action.dirty}
              onClick={credentials.request}
            >
              {t('callbacksRotate')}
            </MdButton>
            {action.dirty && <p>{t('callbacksRotateFirst')}</p>}
            {credentials.confirm && (
              <>
                <p>{t('callbacksRotatePrompt')}</p>
                <div className="server-connection-actions">
                  <MdButton variant="filled" disabled={locked || action.dirty} onClick={credentials.rotate}>
                    {t('callbacksRotateConfirm')}
                  </MdButton>
                  <MdButton variant="text" disabled={locked} onClick={credentials.cancel}>
                    {t('cancel')}
                  </MdButton>
                </div>
              </>
            )}
            {credentials.returned && (
              <>
                <MdTextField
                  label={t('callbacksReturnedToken')}
                  hint={t('callbacksOneTime')}
                  value={credentials.returned}
                  readOnly
                  autoComplete="off"
                  spellCheck={false}
                />
                <MdButton variant="text" onClick={credentials.hide}>
                  {t('callbacksDismissToken')}
                </MdButton>
              </>
            )}
          </div>
        </>
      )}
      {receipts}
    </section>
  )
}

export function CallbackReceipts({
  receipts,
  loading,
  error,
  page,
  load,
  date,
  reason,
  t,
}: {
  receipts: CallbackReceiptPage
  loading: boolean
  error: string
  page: number
  load: (page: number) => void
  date: (value: string) => string
  reason: (code: string) => string
  t: Translate
}) {
  const title = t('callbacksReceipts')
  return (
    <section className="callback-receipts" aria-label={title} aria-busy={loading}>
      <h3>{title}</h3>
      <p>{t('callbacksAcknowledgement')}</p>
      <CallbackMessage intent="error">{error}</CallbackMessage>
      {!receipts.items.length && !loading && !error && <p>{t('callbacksEmpty')}</p>}
      <div>
        {receipts.items.map((receipt) => (
          <article key={receipt.id} className="callback-receipt" data-receipt-id={receipt.id}>
            <div className="server-connections-heading">
              <h4>{receipt.source || t('callbacksUnknownSource')}</h4>
              <MdBadge
                variant="tonal"
                tone={receipt.state === 'processed' ? 'success' : receipt.state === 'rejected' ? 'error' : 'neutral'}
              >
                {t(`callbacksState_${receipt.state}`)}
              </MdBadge>
            </div>
            <p>
              {t('callbacksReceived', { time: date(receipt.received_at) })}
              {receipt.finished_at && ` · ${t('callbacksFinished', { time: date(receipt.finished_at) })}`}
            </p>
            {receipt.error_code && <p className="callback-receipt-error">{reason(receipt.error_code)}</p>}
            {!!receipt.events.length && (
              <details>
                <summary>{t('callbacksEvents', { count: receipt.events.length })}</summary>
                <ul>
                  {receipt.events.map((event, index) => (
                    <li key={index}>
                      <strong>{event.event}</strong>
                      <p>{t('callbacksEventChannel', { channel: event.channel })}</p>
                      {event.server_name && <p>{t('callbacksEventServer', { server: event.server_name })}</p>}
                      {event.item_name && <p>{t('callbacksEventItem', { item: event.item_name })}</p>}
                      {event.media_source && event.media_id && (
                        <p>{t('callbacksEventIdentity', { source: event.media_source, id: event.media_id })}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </article>
        ))}
      </div>
      {!!receipts.total && (
        <nav className="server-connection-actions" aria-label={title}>
          {receipts.pages > 1 && (
            <MdButton variant="outlined" disabled={loading || page <= 1} onClick={() => load(page - 1)}>
              {t('callbacksPrevious')}
            </MdButton>
          )}
          <p>{t('callbacksPage', { page: receipts.page, pages: receipts.pages, total: receipts.total })}</p>
          {receipts.pages > 1 && (
            <MdButton variant="outlined" disabled={loading || page >= receipts.pages} onClick={() => load(page + 1)}>
              {t('callbacksNext')}
            </MdButton>
          )}
        </nav>
      )}
    </section>
  )
}
