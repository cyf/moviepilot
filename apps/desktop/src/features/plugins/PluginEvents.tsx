import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { PluginEventDelivery, PluginEventPage, PluginEventResolution } from '@/shared/api/generated'
import { EmptyIllustration, MdBadge, MdButton, MdCard, MdSelect } from '@/shared/material'
import { PluginConfirmation, PluginError, type Translate } from './PluginDialog'

export function PluginEvents({
  history,
  choices,
  filter,
  busy,
  desktop,
  error,
  processed,
  date,
  errorText,
  attemptsText,
  changeFilter,
  reload,
  processQueued,
  go,
  decide,
  t,
}: {
  history: PluginEventPage
  choices: [string, string][]
  filter: string
  busy: boolean
  desktop: boolean
  error: string
  processed: boolean
  date: (value: string) => string
  errorText: (code: string) => string
  attemptsText: (count: number) => string
  changeFilter: (filter: string) => void
  reload: () => void
  processQueued: () => void
  go: (page: number) => void
  decide: (item: PluginEventDelivery, resolution: PluginEventResolution) => void
  t: Translate
}) {
  const [confirmation, setConfirmation] = useState<{
    delivery: PluginEventDelivery
    resolution: PluginEventResolution
  } | null>(null)
  const label = confirmation
    ? t(
        {
          retry: 'pluginEventRetry',
          acknowledge: 'pluginEventAcknowledge',
          skip: 'pluginEventSkip',
        }[confirmation.resolution],
      )
    : ''
  const message = confirmation
    ? t(
        {
          retry: 'pluginEventRetryConfirm',
          acknowledge: 'pluginEventAcknowledgeConfirm',
          skip: 'pluginEventSkipConfirm',
        }[confirmation.resolution],
      )
    : ''
  return (
    <section className="fluent-plugin-events" aria-label={t('pluginEventHistory')}>
      <header className="plugin-row-heading section-heading">
        <h2>{t('pluginEventHistory')}</h2>
        <div className="plugin-inline">
          <MdSelect value={filter} aria-label={t('pluginEventAll')} onValueChange={changeFilter}>
            <option value="">{t('pluginEventAll')}</option>
            {choices.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </MdSelect>
          <MdButton variant="filled" disabled={busy || !desktop} onClick={processQueued}>
            {t('pluginEventProcessQueued')}
          </MdButton>
          <MdButton variant="tonal" icon={<RefreshCw size={15} />} disabled={busy || !desktop} onClick={reload}>
            {t('pluginEventReload')}
          </MdButton>
        </div>
      </header>
      {processed && <p role="status">{t('pluginEventProcessed')}</p>}
      {error && <PluginError text={error} />}
      {history.items.length ? (
        <div className="plugin-events-list">
          {history.items.map((delivery) => (
            <MdCard key={delivery.id} variant="outlined" padding="md" className="plugin-event-row">
              <div className="plugin-row-heading">
                <h3>
                  {delivery.plugin_name} · {t(`pluginEvent_${delivery.event.kind}`)}
                </h3>
                <MdBadge
                  variant="tonal"
                  tone={
                    delivery.state === 'review' ? 'warning' : delivery.state === 'succeeded' ? 'success' : 'primary'
                  }
                >
                  {t(`pluginDelivery_${delivery.state}`)}
                </MdBadge>
              </div>
              <p>
                {delivery.event.title} · <code>{delivery.method}</code>
              </p>
              <p className="plugin-secondary">
                {date(delivery.event.created_at)} · {attemptsText(delivery.attempts.length)}
              </p>
              {delivery.error_code && <p role="status">{errorText(delivery.error_code)}</p>}
              {(delivery.state === 'review' || delivery.state === 'queued') && (
                <div className="plugin-inline">
                  {delivery.state === 'review' && (
                    <>
                      <MdButton
                        variant="tonal"
                        disabled={busy}
                        onClick={() => setConfirmation({ delivery, resolution: 'retry' })}
                      >
                        {t('pluginEventRetry')}
                      </MdButton>
                      <MdButton
                        variant="outlined"
                        disabled={busy}
                        onClick={() => setConfirmation({ delivery, resolution: 'acknowledge' })}
                      >
                        {t('pluginEventAcknowledge')}
                      </MdButton>
                    </>
                  )}
                  <MdButton
                    variant="text"
                    disabled={busy}
                    onClick={() => setConfirmation({ delivery, resolution: 'skip' })}
                  >
                    {t('pluginEventSkip')}
                  </MdButton>
                </div>
              )}
              <details className="plugin-event-details">
                <summary>{t('pluginEventDetails')}</summary>
                <div className="plugin-event-payload">
                  <h4>{t('pluginEventPayload')}</h4>
                  <pre className="plugin-code">
                    {JSON.stringify({ delivery_id: delivery.id, event: delivery.event, data: delivery.data }, null, 2)}
                  </pre>
                  {delivery.attempts.map((attempt, index) => (
                    <div key={index}>
                      <strong>{t('pluginEventAttempt', { number: index + 1 })}</strong>
                      <p className="plugin-secondary">
                        {date(attempt.started_at)} ·{' '}
                        {attempt.finished_at ? date(attempt.finished_at) : t('pluginDelivery_running')}
                      </p>
                      {attempt.error_code && <p>{errorText(attempt.error_code)}</p>}
                    </div>
                  ))}
                  {delivery.state === 'succeeded' && (
                    <>
                      <h4>{t('pluginResult')}</h4>
                      <pre className="plugin-code">{JSON.stringify(delivery.result, null, 2)}</pre>
                    </>
                  )}
                </div>
              </details>
            </MdCard>
          ))}
        </div>
      ) : (
        <MdCard variant="outlined" padding="md">
          <EmptyIllustration kind="plugins" title={t('pluginEventEmpty')} />
        </MdCard>
      )}
      {history.pages > 1 && (
        <div className="plugin-inline">
          <MdButton variant="outlined" disabled={busy || history.page <= 1} onClick={() => go(history.page - 1)}>
            {t('previousPage')}
          </MdButton>
          <span className="plugin-secondary">{t('libraryPage', { page: history.page, pages: history.pages })}</span>
          <MdButton
            variant="outlined"
            disabled={busy || history.page >= history.pages}
            onClick={() => go(history.page + 1)}
          >
            {t('nextPage')}
          </MdButton>
        </div>
      )}
      <PluginConfirmation
        label={label}
        message={message}
        close={() => setConfirmation(null)}
        confirm={() => {
          if (confirmation) decide(confirmation.delivery, confirmation.resolution)
          setConfirmation(null)
        }}
        t={t}
      />
    </section>
  )
}
