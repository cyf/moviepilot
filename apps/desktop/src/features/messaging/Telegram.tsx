import { Check, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { desktop } from '@/shared/api/client'
import type { CommandResults, TelegramConfig } from '@/shared/api/generated'
import { localizedError, type TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdDialog,
  MdIconButton,
  MdSelect,
  MdSpinner,
  MdSwitch,
  MdTextField,
} from '@/shared/material'
import { useTelegram } from './use-telegram'
import './telegram.css'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
type Activity = CommandResults['telegram_history']['items'][number]
const activityLabels = {
  pending: 'messagingActivityPending',
  running: 'messagingActivityRunning',
  completed: 'messagingActivityCompleted',
  rejected: 'messagingActivityRejected',
  failed: 'messagingActivityFailed',
  review: 'messagingActivityReview',
} satisfies Record<Activity['state'], TranslationKey>
const replyLabels = {
  pending: 'messagingReplyPending',
  sending: 'messagingReplySending',
  sent: 'messagingReplySent',
  uncertain: 'messagingReplyUncertain',
  failed: 'messagingReplyFailed',
  cancelled: 'messagingReplyCancelled',
} satisfies Record<NonNullable<Activity['reply_state']>, TranslationKey>

function validId(value: string, positive: boolean) {
  if (!(positive ? /^[1-9]\d*$/ : /^-?[1-9]\d*$/).test(value) || value.length > 20) return false
  const negative = value.startsWith('-')
  const digits = negative ? value.slice(1) : value
  const limit = negative ? '9223372036854775808' : '9223372036854775807'
  return digits.length < limit.length || (digits.length === limit.length && digits <= limit)
}

function validatePairs(pairs: TelegramConfig['allowed_pairs']) {
  const seen = new Set<string>()
  return pairs.map(({ chat_id, user_id }) => {
    if (!validId(chat_id, false) || !validId(user_id, true)) return 'messagingPairInvalid'
    const key = `${chat_id}:${user_id}`
    if (seen.has(key)) return 'messagingPairDuplicate'
    seen.add(key)
    return null
  })
}

export function Telegram({
  active,
  revision,
  manageChannels,
  date,
  t,
}: {
  active: boolean
  revision: number
  manageChannels: () => void
  date: (value: string) => string
  t: Translate
}) {
  const state = useTelegram(active, revision)
  const { status, draft, dirty, channels, history, busy, statusLoading, historyLoading, updateDraft } = state
  const [discard, setDiscard] = useState(false)
  const stale = draft && status && draft.revision !== status.config.revision
  const resaveRequired = status?.error_code === 'telegram_changed' && !stale
  const chosen = channels.find((channel) => channel.config.id === draft?.channel_id)
  const pairErrors = validatePairs(draft?.allowed_pairs ?? [])
  const needsParticipants =
    draft?.enabled && (!chosen?.credential_saved || !chosen.config.enabled || !draft.allowed_pairs.length)
  const canSave =
    draft &&
    !stale &&
    !needsParticipants &&
    draft.allowed_pairs.length <= 64 &&
    pairErrors.every((error) => !error) &&
    (dirty || resaveRequired)
  const savedState = !status?.config.enabled
    ? 'messagingDisabled'
    : !status.ready || status.error_code
      ? 'messagingNeedsSetup'
      : status.polling
        ? 'messagingPolling'
        : 'messagingReady'
  const codeError = (code: string) =>
    localizedError(
      code === 'authentication' || code === 'credentials' ? 'telegram_credentials' : code,
      t('messagingFailure'),
    )
  const operationError = (error: unknown) =>
    error && typeof error === 'object' && 'code' in error ? codeError(String(error.code)) : t('messagingFailure')

  function update<K extends keyof TelegramConfig>(key: K, value: TelegramConfig[K]) {
    updateDraft((draft) => ({ ...draft, [key]: value }))
  }

  function updatePair(index: number, key: 'chat_id' | 'user_id', value: string) {
    updateDraft((draft) => ({
      ...draft,
      allowed_pairs: draft.allowed_pairs.map((pair, position) =>
        position === index ? { ...pair, [key]: value } : pair,
      ),
    }))
  }

  function reload() {
    if (dirty) setDiscard(true)
    else state.reload()
  }

  return (
    <div className="notification-view messaging-panel">
      <section aria-labelledby="telegram-settings-heading">
        <div className="notification-section-heading">
          <h2 id="telegram-settings-heading">{t('messagingTitle')}</h2>
          <MdButton
            variant="tonal"
            icon={<RefreshCw size={16} />}
            disabled={!desktop || busy || statusLoading || historyLoading}
            onClick={state.refresh}
          >
            {t('messagingRefresh')}
          </MdButton>
        </div>
        {!desktop && <p className="notification-empty">{t('messagingDesktopRequired')}</p>}
        {!!state.statusFailure && <MdBanner tone="error">{operationError(state.statusFailure)}</MdBanner>}
        {!status && statusLoading && <MdSpinner aria-label={t('messagingLoading')} />}
        {status && draft && (
          <>
            <MdCard variant="filled" padding="sm" className="messaging-saved-state">
              <MdBadge
                variant="tonal"
                tone={status.error_code ? 'warning' : status.ready && status.config.enabled ? 'success' : 'primary'}
              >
                {t(savedState)}
              </MdBadge>
              {status.channel_name && <strong>{status.channel_name}</strong>}
              <span>
                {status.last_poll_at
                  ? t('messagingLastPoll', { time: date(status.last_poll_at) })
                  : t('messagingNeverPolled')}
              </span>
              {!!status.pending && <span>{t('messagingPending', { count: status.pending })}</span>}
              {!!status.uncertain_replies && (
                <span>{t('messagingUncertainCount', { count: status.uncertain_replies })}</span>
              )}
            </MdCard>
            {state.bot && (
              <p className="telegram-note">
                {t('messagingBot', { name: state.bot.bot_username ?? '', id: state.bot.bot_id })}
              </p>
            )}
            {status.error_code && <MdBanner tone="error">{codeError(status.error_code)}</MdBanner>}
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (canSave && !busy) state.save(draft)
              }}
            >
              <fieldset className="telegram-fields" disabled={busy}>
                <div className="telegram-settings-row">
                  <span id="telegram-enable-label">{t('messagingEnable')}</span>
                  <MdSwitch
                    aria-label={t('messagingEnable')}
                    checked={draft.enabled}
                    onChange={(checked) => update('enabled', checked)}
                  />
                </div>
                <div className="telegram-settings-row telegram-channel-setting">
                  <label htmlFor="telegram-channel-input">{t('messagingChannel')}</label>
                  <div className="telegram-channel-choice">
                    <MdSelect
                      id="telegram-channel-input"
                      containerClassName="telegram-channel-select"
                      value={draft.channel_id ?? ''}
                      onValueChange={(value) => update('channel_id', value || null)}
                    >
                      <option value="">{t('messagingChooseChannel')}</option>
                      {draft.channel_id && !chosen && (
                        <option value={draft.channel_id}>
                          {t('messagingMissingChannel', { id: draft.channel_id })}
                        </option>
                      )}
                      {channels.map((channel) => (
                        <option key={channel.config.id} value={channel.config.id}>
                          {[
                            channel.config.name,
                            t(channel.credential_saved ? 'credentialSaved' : 'credentialMissing'),
                            !channel.config.enabled && t('messagingChannelPaused'),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </option>
                      ))}
                    </MdSelect>
                    <MdButton type="button" variant="text" onClick={manageChannels}>
                      {t('messagingManageChannels')}
                    </MdButton>
                  </div>
                </div>
                {channels.length === 0 && <p className="telegram-note">{t('messagingNoChannels')}</p>}
                <div className="notification-section-heading telegram-pair-heading">
                  <h3>{t('messagingPairs')}</h3>
                  <MdButton
                    type="button"
                    variant="tonal"
                    icon={<Plus size={16} />}
                    disabled={draft.allowed_pairs.length >= 64}
                    onClick={() =>
                      updateDraft((draft) => ({
                        ...draft,
                        allowed_pairs: [...draft.allowed_pairs, { chat_id: '', user_id: '' }],
                      }))
                    }
                  >
                    {t('messagingAddPair')}
                  </MdButton>
                </div>
                <p className="telegram-note">{t('messagingPairsHint')}</p>
                {draft.allowed_pairs.map((pair, index) => {
                  const error = pairErrors[index]
                  const errorId = error ? `telegram-pair-error-${index}` : undefined
                  return (
                    <div key={index} className="messaging-participant">
                      <div className="telegram-pair-fields">
                        <MdTextField
                          label={t('messagingChatId')}
                          maxLength={20}
                          autoComplete="off"
                          spellCheck={false}
                          value={pair.chat_id}
                          aria-invalid={!!error}
                          aria-describedby={errorId}
                          onValueChange={(value) => updatePair(index, 'chat_id', value)}
                        />
                        <MdTextField
                          label={t('messagingUserId')}
                          inputMode="numeric"
                          maxLength={20}
                          autoComplete="off"
                          spellCheck={false}
                          value={pair.user_id}
                          aria-invalid={!!error}
                          aria-describedby={errorId}
                          onValueChange={(value) => updatePair(index, 'user_id', value)}
                        />
                        <MdIconButton
                          type="button"
                          variant="standard"
                          icon={<Trash2 size={16} />}
                          aria-label={t('messagingRemovePair', { number: index + 1 })}
                          onClick={() =>
                            updateDraft((draft) => ({
                              ...draft,
                              allowed_pairs: draft.allowed_pairs.filter((_, position) => position !== index),
                            }))
                          }
                        />
                      </div>
                      {error && (
                        <p id={errorId} className="telegram-note">
                          {t(error)}
                        </p>
                      )}
                    </div>
                  )
                })}
                {needsParticipants && <p className="telegram-note">{t('messagingPairsRequired')}</p>}
                {draft.allowed_pairs.length >= 64 && <p className="telegram-note">{t('messagingPairLimit')}</p>}
                {stale && (
                  <p className="telegram-note" role="status">
                    {t('messagingStale')}
                  </p>
                )}
                <div className="notification-actions telegram-form-actions">
                  <MdButton type="submit" variant="filled" icon={<Check size={16} />} disabled={!canSave || busy}>
                    {t('messagingSave')}
                  </MdButton>
                  <MdButton type="button" variant="outlined" disabled={statusLoading || busy} onClick={reload}>
                    {t('messagingReload')}
                  </MdButton>
                  <MdButton
                    type="button"
                    variant="tonal"
                    disabled={!status.config.channel_id || dirty || stale || busy}
                    onClick={() => state.test(status.config)}
                  >
                    {t('messagingTest')}
                  </MdButton>
                </div>
              </fieldset>
            </form>
          </>
        )}
        {!!state.failure && <MdBanner tone="error">{operationError(state.failure)}</MdBanner>}
        {state.notice && <MdBanner tone="info">{t(state.notice)}</MdBanner>}
      </section>
      <section aria-labelledby="telegram-history-heading">
        <div className="notification-section-heading">
          <h2 id="telegram-history-heading">{t('messagingHistory')}</h2>
          {history.total > 0 && <small>{t('messagingHistoryTotal', { count: history.total.toString() })}</small>}
        </div>
        {!!state.historyFailure && <MdBanner tone="error">{operationError(state.historyFailure)}</MdBanner>}
        {history.items.length === 0 &&
          (historyLoading ? (
            <MdSpinner aria-label={t('loading')} />
          ) : (
            <MdCard variant="outlined" padding="md">
              <EmptyIllustration kind="notifications" title={t('messagingNoHistory')} />
            </MdCard>
          ))}
        {history.items.length > 0 && (
          <ul className="notification-list">
            {history.items.map((item) => (
              <li key={item.id} className="notification-list-row messaging-activity">
                <div className="notification-row-summary">
                  <h3>{item.command}</h3>
                  <p>{t('messagingParticipant', { chat: item.chat_id, user: item.user_id })}</p>
                  <p>
                    <time dateTime={item.received_at}>{date(item.received_at)}</time>
                  </p>
                  {item.reply_state && <p>{t(replyLabels[item.reply_state])}</p>}
                  {(item.state === 'review' || item.reply_state === 'uncertain') && <p>{t('messagingReviewHint')}</p>}
                  {item.error_code && <p>{codeError(item.error_code)}</p>}
                  {item.reply_error_code && <p>{codeError(item.reply_error_code)}</p>}
                  <details>
                    <summary>{t('messagingResult')}</summary>
                    <dl>
                      <dt>{t('messagingUpdateId')}</dt>
                      <dd>{item.update_id}</dd>
                      {item.session_id && (
                        <>
                          <dt>{t('messagingSessionId')}</dt>
                          <dd>{item.session_id}</dd>
                        </>
                      )}
                      {item.job_id && (
                        <>
                          <dt>{t('messagingJobId')}</dt>
                          <dd>{item.job_id}</dd>
                        </>
                      )}
                      {item.subscription_id && (
                        <>
                          <dt>{t('messagingSubscriptionId')}</dt>
                          <dd>{item.subscription_id}</dd>
                        </>
                      )}
                      {item.finished_at && (
                        <>
                          <dt>{t('messagingFinishedAt')}</dt>
                          <dd>{date(item.finished_at)}</dd>
                        </>
                      )}
                    </dl>
                  </details>
                </div>
                <MdBadge
                  variant="tonal"
                  tone={item.state === 'completed' ? 'success' : item.state === 'review' ? 'warning' : 'primary'}
                >
                  {t(activityLabels[item.state])}
                </MdBadge>
              </li>
            ))}
          </ul>
        )}
        {history.pages > 1 && (
          <div className="notification-actions notification-pagination">
            <MdButton
              variant="outlined"
              disabled={busy || historyLoading || history.page <= 0}
              onClick={() => void state.loadHistory(history.page - 1)}
            >
              {t('messagingPrevious')}
            </MdButton>
            <small>
              {history.page + 1} / {history.pages}
            </small>
            <MdButton
              variant="outlined"
              disabled={busy || historyLoading || history.page + 1 >= history.pages}
              onClick={() => void state.loadHistory(history.page + 1)}
            >
              {t('messagingNext')}
            </MdButton>
          </div>
        )}
      </section>
      <MdDialog
        open={discard}
        onClose={() => setDiscard(false)}
        title={t('messagingDiscardPrompt')}
        size="sm"
        actions={
          <>
            <MdButton variant="text" onClick={() => setDiscard(false)}>
              {t('messagingKeepDraft')}
            </MdButton>
            <MdButton
              variant="filled"
              onClick={() => {
                setDiscard(false)
                state.reload()
              }}
            >
              {t('messagingDiscard')}
            </MdButton>
          </>
        }
      >
        <p className="telegram-note">{t('messagingDiscardPrompt')}</p>
      </MdDialog>
    </div>
  )
}
