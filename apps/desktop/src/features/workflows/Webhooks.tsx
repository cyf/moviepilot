import type { WebhookConfig, WebhookReceiptPage } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import './webhooks.css'

export function Webhooks({
  workflows,
  selected,
  draft,
  endpoint,
  token,
  tokenSaved,
  showToken,
  receipts,
  date,
  busy,
  error,
  status,
  actions,
  t,
}: {
  workflows: { id: string; name: string }[]
  selected: string
  draft: WebhookConfig | null
  endpoint?: string | null
  token: string
  tokenSaved?: boolean
  showToken: boolean
  receipts: WebhookReceiptPage
  date: (value: string) => string
  busy: boolean
  error: string
  status: string
  actions: {
    toggle: (opened: boolean) => void
    select: (id: string) => void
    rename: (name: string) => void
    setToken: (token: string) => void
    generate: () => void
    toggleToken: () => void
    enable: (value: boolean) => void
    save: () => void
    reload: () => void
    rotate?: () => void
    remove?: () => void
    page: (page: number) => void
  }
  t: (key: TranslationKey, params?: Record<string, string>) => string
}) {
  return (
    <details
      className="workflow-webhooks"
      onToggle={(event) => {
        if (event.target === event.currentTarget) actions.toggle(event.currentTarget.open)
      }}
    >
      <summary>{t('webhookTitle')}</summary>
      <div className="workflow-webhook-content">
        {!workflows.length ? (
          <p className="webhook-muted">{t('webhookNoWorkflows')}</p>
        ) : (
          <MdSelect label={t('webhookChoose')} disabled={busy} value={selected} onValueChange={actions.select}>
            <option value="">{t('webhookSelect')}</option>
            {workflows.map((workflow) => (
              <option key={workflow.id} value={workflow.id}>
                {workflow.name}
              </option>
            ))}
          </MdSelect>
        )}
        {error && <MdBanner tone="error">{error}</MdBanner>}
        {status && <MdBanner tone="success">{status}</MdBanner>}
        {draft && (
          <>
            <form
              className="workflow-webhook-form"
              onSubmit={(event) => {
                event.preventDefault()
                actions.save()
              }}
            >
              <MdTextField
                label={t('webhookName')}
                value={draft.name}
                required
                maxLength={120}
                disabled={busy}
                onValueChange={actions.rename}
              />
              <div>
                <MdTextField
                  label={t('webhookToken')}
                  hint={t('webhookTokenHint')}
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  autoComplete="new-password"
                  minLength={16}
                  maxLength={256}
                  required={!tokenSaved}
                  placeholder={tokenSaved ? '••••••••' : ''}
                  disabled={busy}
                  onValueChange={actions.setToken}
                />
                <div className="workflow-webhook-actions">
                  <MdButton type="button" variant="text" disabled={busy} onClick={actions.generate}>
                    {t('webhookGenerate')}
                  </MdButton>
                  <MdButton type="button" variant="text" disabled={!token} onClick={actions.toggleToken}>
                    {t(showToken ? 'webhookHide' : 'webhookShow')}
                  </MdButton>
                </div>
              </div>
              <MdCheckbox
                label={t('webhookEnabled')}
                checked={draft.enabled}
                disabled={busy}
                onChange={(checked) => actions.enable(checked)}
              />
              {endpoint ? (
                <MdTextField label={t('webhookEndpoint')} hint={t('webhookRequestHint')} readOnly value={endpoint} />
              ) : (
                tokenSaved && <p className="webhook-muted">{t('webhookOffline')}</p>
              )}
              <div className="workflow-webhook-actions">
                <MdButton type="submit" variant="filled" disabled={busy}>
                  {t('webhookSave')}
                </MdButton>
                <MdButton type="button" variant="text" disabled={busy} onClick={actions.reload}>
                  {t('webhookRefresh')}
                </MdButton>
                {actions.rotate && (
                  <MdButton type="button" variant="text" disabled={busy} onClick={actions.rotate}>
                    {t('webhookRotate')}
                  </MdButton>
                )}
                {actions.remove && (
                  <MdButton type="button" variant="text" disabled={busy} onClick={actions.remove}>
                    {t('webhookDelete')}
                  </MdButton>
                )}
              </div>
            </form>
            <section className="workflow-webhook-receipts" aria-label={t('webhookReceipts')}>
              <h3>{t('webhookReceipts')}</h3>
              {!receipts.items.length && <p className="webhook-muted">{t('webhookNoReceipts')}</p>}
              {receipts.items.map((receipt) => (
                <article key={receipt.id} className="webhook-receipt">
                  <p>{t('webhookReceiptId', { id: receipt.request_id })}</p>
                  <small>{date(receipt.received_at)}</small>
                  <details>
                    <summary>{t('webhookPayload')}</summary>
                    <pre>{JSON.stringify(receipt.payload, null, 2)}</pre>
                  </details>
                </article>
              ))}
              {receipts.pages > 1 && (
                <div className="workflow-webhook-actions">
                  <MdButton
                    variant="outlined"
                    disabled={busy || receipts.page <= 1}
                    onClick={() => actions.page(receipts.page - 1)}
                  >
                    {t('previousPage')}
                  </MdButton>
                  <span>{t('libraryPage', { page: String(receipts.page), pages: String(receipts.pages) })}</span>
                  <MdButton
                    variant="outlined"
                    disabled={busy || receipts.page >= receipts.pages}
                    onClick={() => actions.page(receipts.page + 1)}
                  >
                    {t('nextPage')}
                  </MdButton>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </details>
  )
}
