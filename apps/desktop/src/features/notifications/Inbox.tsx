import { AlertCircle, AlertTriangle, CheckCircle2, Info, Trash2 } from 'lucide-react'
import type { Notification } from '@/shared/api/generated'
import { messageText, type TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdButton, MdCard, MdTab, MdTabs } from '@/shared/material'

export type InboxView = 'notifications' | 'telegram'
type Translate = (key: TranslationKey) => string

export function NotificationTabs({
  view,
  change,
  t,
}: {
  view: InboxView
  change: (view: InboxView) => void
  t: Translate
}) {
  return (
    <MdTabs
      activeIndex={view === 'telegram' ? 1 : 0}
      aria-label={t('messagingViews')}
      onChange={(index) => change(index === 1 ? 'telegram' : 'notifications')}
    >
      <MdTab active={view === 'notifications'}>{t('messagingNotificationsTab')}</MdTab>
      <MdTab active={view === 'telegram'}>{t('messagingTitle')}</MdTab>
    </MdTabs>
  )
}

const statuses = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
} as const

export function Inbox({
  items,
  clearing,
  clear,
  date,
  status,
  t,
}: {
  items: readonly Notification[]
  clearing: boolean
  clear: () => void
  date: (date: string) => string
  status: (level: string) => string
  t: Translate
}) {
  return (
    <MdCard variant="outlined" padding="none" className="inbox-surface">
      {items.length > 0 ? (
        <>
          <ul className="inbox-list" aria-label={t('messagingNotificationsTab')}>
            {items.map((item) => {
              const Icon = statuses[item.level as keyof typeof statuses] ?? Info
              return (
                <li key={item.id} className="inbox-row">
                  <span
                    className="inbox-severity"
                    data-level={item.level}
                    role="img"
                    aria-label={status(item.level)}
                    title={status(item.level)}
                  >
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <p>{messageText(item.message, item.localized_message)}</p>
                  <time dateTime={item.created_at}>{date(item.created_at)}</time>
                </li>
              )
            })}
          </ul>
          <div className="inbox-footer">
            <MdButton variant="text" icon={<Trash2 size={16} />} disabled={clearing} onClick={clear}>
              {t('notificationClearInbox')}
            </MdButton>
          </div>
        </>
      ) : (
        <EmptyIllustration kind="notifications" title={t('noNotifications')} />
      )}
    </MdCard>
  )
}
