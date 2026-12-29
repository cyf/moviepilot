import { Check, Play, Plus, RefreshCw, X } from 'lucide-react'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdButton, MdIconButton, MdProgressBar, MdTab, MdTabs } from '@/shared/material'
import './subscription-toolbar.css'

const views = {
  titles: 'subscriptions',
  calendar: 'subscriptionCalendar',
  feeds: 'rssFeeds',
  history: 'acquisitionHistory',
  completed: 'subscriptionCompletionHistory',
} as const satisfies Record<string, TranslationKey>

const viewKeys = Object.keys(views) as SubscriptionView[]

export type SubscriptionView = keyof typeof views
export type SearchBatchView = {
  title: string
  label: string
  progress: number
  detail: string
  canCancel: boolean
  canDismiss: boolean
}

export function SubscriptionToolbar({
  view,
  count,
  uncertain,
  busy,
  refreshing,
  batch,
  t,
  changeView,
  selecting,
  toggleSelecting,
  browse,
  run,
  refresh,
  reconcile,
  cancelBatch,
  dismissBatch,
}: {
  view: SubscriptionView
  count: number
  uncertain: number
  busy: boolean
  refreshing: boolean
  batch: SearchBatchView | null
  t: (key: TranslationKey) => string
  changeView: (view: SubscriptionView) => void
  selecting: boolean
  toggleSelecting: () => void
  browse: () => void
  run: () => void
  refresh: () => void
  reconcile: () => void
  cancelBatch: () => void
  dismissBatch: () => void
}) {
  return (
    <div className="subscription-toolbar">
      <MdTabs
        aria-label={t('subscriptions')}
        activeIndex={Math.max(0, viewKeys.indexOf(view))}
        onChange={(index) => {
          const next = viewKeys[index]
          if (next) changeView(next)
        }}
      >
        {Object.entries(views).map(([id, label]) => (
          <MdTab key={id} active={view === id}>
            {t(label)}
            {id === 'history' && uncertain > 0 ? <MdBadge tone="warning">{uncertain}</MdBadge> : null}
          </MdTab>
        ))}
      </MdTabs>
      {view === 'titles' && (
        <div className="subscription-commands">
          <MdButton variant="filled" icon={<Plus size={16} />} onClick={browse}>
            {t('addSubscription')}
          </MdButton>
          <MdButton variant="tonal" icon={<Play size={16} />} disabled={busy || !count} onClick={run}>
            {t('runNow')}
          </MdButton>
          <MdButton
            variant="tonal"
            className="refresh-resources"
            icon={<RefreshCw size={16} />}
            disabled={busy || refreshing}
            onClick={refresh}
          >
            {t('subscriptionRefreshResources')}
          </MdButton>
          <MdButton variant="tonal" icon={<Check size={16} />} disabled={busy || !count} onClick={reconcile}>
            {t('subscriptionReconcile')}
          </MdButton>
          <MdButton variant="outlined" disabled={busy || !count} onClick={toggleSelecting}>
            {t(selecting ? 'cancel' : 'subscriptionSelect')}
          </MdButton>
        </div>
      )}
      {view === 'titles' && batch && (
        <div className="search-batch" role="status">
          <div className="search-batch-copy">
            <div className="search-batch-heading">
              <strong>{batch.title}</strong>
              <span>{batch.label}</span>
            </div>
            <MdProgressBar value={batch.progress} max={100} aria-label={batch.label} />
            {batch.detail && <p className="helper">{batch.detail}</p>}
          </div>
          {batch.canCancel && (
            <MdButton variant="outlined" icon={<X size={16} />} onClick={cancelBatch}>
              {t('subscriptionSearchBatchCancel')}
            </MdButton>
          )}
          {!batch.canCancel && batch.canDismiss && (
            <MdIconButton icon={<X size={16} />} aria-label={t('close')} onClick={dismissBatch} />
          )}
        </div>
      )}
    </div>
  )
}
