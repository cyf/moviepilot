import { History, Pause, Play, RefreshCw, Settings, Trash2, X } from 'lucide-react'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdIconButton, MdSpinner } from '@/shared/material'
import { MusicFeedback, type TranslateMusic } from './DetailControls'
import './music-subscriptions.css'

export function SubscriptionToolbar({
  title,
  runLabel,
  refreshLabel,
  busy,
  loading,
  disabled,
  canRun,
  error,
  mutationError,
  saved,
  runNotice,
  onRun,
  onRefresh,
  t,
}: {
  title: TranslationKey
  runLabel: TranslationKey
  refreshLabel: TranslationKey
  busy: boolean
  loading: boolean
  disabled: boolean
  canRun: boolean
  error: string
  mutationError: string
  saved: string
  runNotice: string
  onRun: () => void
  onRefresh: () => void
  t: TranslateMusic
}) {
  return (
    <div className="music-subscription-tools">
      <div className="subscription-batch-toolbar">
        <h2>{t(title)}</h2>
        <div className="music-subscription-actions">
          <MdButton
            variant="filled"
            icon={busy ? <MdSpinner /> : <Play size={16} />}
            disabled={disabled || !canRun}
            onClick={onRun}
          >
            {t(runLabel)}
          </MdButton>
          <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={disabled} onClick={onRefresh}>
            {t(refreshLabel)}
          </MdButton>
        </div>
      </div>
      <MusicFeedback loading={loading} error={error} retry={onRefresh} disabled={disabled} t={t} />
      {mutationError && <MdBanner tone="error">{mutationError}</MdBanner>}
      {saved && <p role="status">{saved}</p>}
      {runNotice && <p role="status">{runNotice}</p>}
    </div>
  )
}

export type SubscriptionAction = 'toggle' | 'remove' | 'search' | 'cancel' | 'edit' | 'history'

export function SubscriptionRowActions({
  enabled,
  activeJob,
  disabled,
  searchDisabled,
  historyDisabled,
  labels,
  action,
}: {
  enabled: boolean
  activeJob: boolean
  disabled: boolean
  searchDisabled: boolean
  historyDisabled: boolean
  labels: Record<'search' | 'cancel' | 'toggle' | 'edit' | 'remove' | 'history', string>
  action: (action: SubscriptionAction) => void
}) {
  const tools = [
    { key: 'toggle', icon: enabled ? <Pause size={16} /> : <Play size={16} />, disabled },
    { key: 'edit', icon: <Settings size={16} />, disabled },
    { key: 'history', icon: <History size={16} />, disabled: historyDisabled },
    { key: 'remove', icon: <Trash2 size={16} />, disabled },
  ] as const
  return (
    <div className="music-subscription-actions">
      <MdButton
        variant="tonal"
        icon={activeJob ? <X size={16} /> : <Play size={16} />}
        disabled={disabled || (!activeJob && searchDisabled)}
        onClick={() => action(activeJob ? 'cancel' : 'search')}
      >
        {activeJob ? labels.cancel : labels.search}
      </MdButton>
      {tools.map(({ key, icon, disabled }) => (
        <MdIconButton
          key={key}
          variant="standard"
          icon={icon}
          title={labels[key]}
          disabled={disabled}
          aria-label={labels[key]}
          onClick={() => action(key)}
        />
      ))}
    </div>
  )
}
