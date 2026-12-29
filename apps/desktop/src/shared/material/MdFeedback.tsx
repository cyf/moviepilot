import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { type CSSProperties, type ReactNode, useEffect, useId, useRef } from 'react'
import { joinClasses } from '@/shared/form-controls'
import { MdIconButton } from './MdButton'
import './elements'
import './components.css'

export type MdCardProps = {
  variant?: 'elevated' | 'filled' | 'outlined'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  interactive?: boolean
  className?: string
  style?: CSSProperties
  onClick?: () => void
  children: ReactNode
}

export function MdCard({
  variant = 'elevated',
  padding = 'md',
  interactive = false,
  className,
  style,
  onClick,
  children,
}: MdCardProps) {
  if (onClick) {
    return (
      <button
        type="button"
        className={joinClasses('mp-card', className)}
        style={style}
        data-variant={variant}
        data-padding={padding}
        data-interactive="true"
        onClick={onClick}
      >
        {children}
      </button>
    )
  }

  return (
    <div
      className={joinClasses('mp-card', className)}
      style={style}
      data-variant={variant}
      data-padding={padding}
      data-interactive={interactive || undefined}
    >
      {children}
    </div>
  )
}

export type MdBannerTone = 'info' | 'success' | 'warning' | 'error'

const bannerIcons: Record<MdBannerTone, ReactNode> = {
  info: <Info size={18} />,
  success: <CheckCircle2 size={18} />,
  warning: <TriangleAlert size={18} />,
  error: <AlertCircle size={18} />,
}

export type MdBannerProps = {
  tone?: MdBannerTone
  title?: ReactNode
  icon?: ReactNode
  actions?: ReactNode
  onDismiss?: () => void
  dismissLabel?: string
  className?: string
  children: ReactNode
}

export function MdBanner({
  tone = 'info',
  title,
  icon,
  actions,
  onDismiss,
  dismissLabel = 'Dismiss',
  className,
  children,
}: MdBannerProps) {
  return (
    <div className={joinClasses('mp-banner', className)} data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="mp-banner-icon" aria-hidden="true">
        {icon ?? bannerIcons[tone]}
      </span>
      <div className="mp-banner-body">
        {title ? <div className="mp-banner-title">{title}</div> : null}
        <div>{children}</div>
      </div>
      {actions || onDismiss ? (
        <div className="mp-banner-actions">
          {actions}
          {onDismiss ? <MdIconButton icon={<X size={16} />} aria-label={dismissLabel} onClick={onDismiss} /> : null}
        </div>
      ) : null}
    </div>
  )
}

export type MdBadgeTone = 'primary' | 'secondary' | 'tertiary' | 'success' | 'warning' | 'error' | 'neutral'

export type MdBadgeProps = {
  tone?: MdBadgeTone
  variant?: 'tonal' | 'filled' | 'outlined'
  icon?: ReactNode
  className?: string
  children: ReactNode
}

export function MdBadge({ tone = 'primary', variant = 'tonal', icon, className, children }: MdBadgeProps) {
  return (
    <span className={joinClasses('mp-badge', className)} data-tone={tone} data-variant={variant}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      <span>{children}</span>
    </span>
  )
}

export function MdDivider({ inset = false, className }: { inset?: boolean; className?: string }) {
  return <md-divider className={className} inset={inset || undefined} />
}

export function MdProgressBar({
  value,
  max = 1,
  buffer,
  indeterminate = false,
  className,
}: {
  value?: number
  max?: number
  buffer?: number
  indeterminate?: boolean
  className?: string
}) {
  return (
    <md-linear-progress
      className={className}
      value={value}
      max={max}
      buffer={buffer}
      indeterminate={indeterminate || undefined}
    />
  )
}

export function MdSpinner({
  value,
  max = 1,
  indeterminate = true,
  className,
  'aria-label': ariaLabel,
}: {
  value?: number
  max?: number
  indeterminate?: boolean
  className?: string
  'aria-label'?: string
}) {
  return (
    <md-circular-progress
      className={className}
      value={value}
      max={max}
      indeterminate={indeterminate || undefined}
      aria-label={ariaLabel}
    />
  )
}

export type MdDialogProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  closeLabel?: string
  className?: string
  children: ReactNode
}

export function MdDialog({
  open,
  onClose,
  title,
  subtitle,
  actions,
  size = 'md',
  closeLabel = 'Close',
  className,
  children,
}: MdDialogProps) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    previousFocusRef.current = previous
    return () => {
      const target = previousFocusRef.current
      previousFocusRef.current = null
      if (target?.isConnected) target.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  useEffect(() => {
    const backdrop = backdropRef.current
    if (!open || !backdrop) return
    const handleMouseDown = (event: MouseEvent) => {
      if (event.target === backdrop) onClose()
    }
    backdrop.addEventListener('mousedown', handleMouseDown)
    return () => backdrop.removeEventListener('mousedown', handleMouseDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div ref={backdropRef} className="mp-dialog-backdrop">
      <div
        className={joinClasses('mp-dialog-surface', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        data-size={size}
      >
        <div className="mp-dialog-header">
          <div>
            <h2 id={titleId} className="mp-dialog-title">
              {title}
            </h2>
            {subtitle ? <p className="mp-dialog-subtitle">{subtitle}</p> : null}
          </div>
          <MdIconButton icon={<X size={18} />} aria-label={closeLabel} onClick={onClose} />
        </div>
        <div className="mp-dialog-body">{children}</div>
        {actions ? <div className="mp-dialog-actions">{actions}</div> : null}
      </div>
    </div>
  )
}
