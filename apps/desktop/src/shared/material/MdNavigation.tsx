import type { MdFilterChip } from '@material/web/chips/filter-chip.js'
import type { MdTabs as MdTabsElement } from '@material/web/tabs/tabs.js'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { joinClasses } from '@/shared/form-controls'
import './elements'
import './components.css'

export type MdTabsProps = {
  activeIndex: number
  onChange?: (index: number) => void
  className?: string
  children: ReactNode
  'aria-label'?: string
}

export function MdTabs({ activeIndex, onChange, className, children, 'aria-label': ariaLabel }: MdTabsProps) {
  const ref = useRef<MdTabsElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (element.activeTabIndex !== activeIndex) {
      element.activeTabIndex = activeIndex
    }
  }, [activeIndex])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const handleChange = () => onChange?.(element.activeTabIndex)
    element.addEventListener('change', handleChange)
    return () => element.removeEventListener('change', handleChange)
  }, [onChange])

  return (
    <div className={joinClasses('mp-tabs-wrap', className)}>
      <md-tabs ref={ref} role="tablist" activeTabIndex={activeIndex} aria-label={ariaLabel}>
        {children}
      </md-tabs>
    </div>
  )
}

export type MdTabProps = {
  variant?: 'primary' | 'secondary'
  active?: boolean
  icon?: ReactNode
  inlineIcon?: boolean
  className?: string
  onClick?: () => void
  children: ReactNode
}

export function MdTab({
  variant = 'primary',
  active = false,
  icon,
  inlineIcon = true,
  className,
  onClick,
  children,
}: MdTabProps) {
  if (variant === 'secondary') {
    return (
      <md-secondary-tab
        className={className}
        role="tab"
        aria-selected={String(active) as unknown as boolean}
        active={active || undefined}
        hasIcon={Boolean(icon) || undefined}
        onClick={onClick}
      >
        {icon ? (
          <span slot="icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        {children}
      </md-secondary-tab>
    )
  }

  return (
    <md-primary-tab
      className={className}
      role="tab"
      aria-selected={String(active) as unknown as boolean}
      active={active || undefined}
      hasIcon={Boolean(icon) || undefined}
      inlineIcon={inlineIcon || undefined}
      onClick={onClick}
    >
      {icon ? (
        <span slot="icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </md-primary-tab>
  )
}

export function MdChipSet({
  className,
  children,
  'aria-label': ariaLabel,
}: {
  className?: string
  children: ReactNode
  'aria-label'?: string
}) {
  return (
    <md-chip-set className={className} aria-label={ariaLabel}>
      {children}
    </md-chip-set>
  )
}

export type MdChipProps = {
  variant?: 'filter' | 'assist' | 'suggestion' | 'input'
  label: string
  selected?: boolean
  elevated?: boolean
  disabled?: boolean
  removable?: boolean
  icon?: ReactNode
  className?: string
  onClick?: () => void
  onRemove?: () => void
}

export function MdChip({
  variant = 'filter',
  label,
  selected = false,
  elevated = false,
  disabled = false,
  removable = false,
  icon,
  className,
  onClick,
  onRemove,
}: MdChipProps) {
  const filterRef = useRef<MdFilterChip>(null)

  useEffect(() => {
    const element = filterRef.current
    if (!element || !onRemove) return
    const handleRemove = () => onRemove()
    element.addEventListener('remove', handleRemove)
    return () => element.removeEventListener('remove', handleRemove)
  }, [onRemove])

  const iconSlot = icon ? (
    <span slot="icon" aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center' }}>
      {icon}
    </span>
  ) : null

  if (variant === 'assist') {
    return (
      <md-assist-chip
        className={className}
        label={label}
        elevated={elevated || undefined}
        disabled={disabled || undefined}
        hasIcon={Boolean(icon) || undefined}
        onClick={onClick}
      >
        {iconSlot}
      </md-assist-chip>
    )
  }

  if (variant === 'suggestion') {
    return (
      <md-suggestion-chip
        className={className}
        label={label}
        elevated={elevated || undefined}
        disabled={disabled || undefined}
        hasIcon={Boolean(icon) || undefined}
        onClick={onClick}
      >
        {iconSlot}
      </md-suggestion-chip>
    )
  }

  if (variant === 'input') {
    return (
      <md-input-chip
        className={className}
        label={label}
        selected={selected || undefined}
        disabled={disabled || undefined}
        hasIcon={Boolean(icon) || undefined}
        onClick={onClick}
      >
        {iconSlot}
      </md-input-chip>
    )
  }

  return (
    <md-filter-chip
      ref={filterRef}
      className={className}
      label={label}
      selected={selected || undefined}
      elevated={elevated || undefined}
      removable={removable || undefined}
      disabled={disabled || undefined}
      hasIcon={Boolean(icon) || undefined}
      onClick={onClick}
    >
      {iconSlot}
    </md-filter-chip>
  )
}

export type MdMenuItem = {
  id: string
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
  onSelect: () => void
}

export type MdMenuProps = {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode
  items: readonly MdMenuItem[]
  align?: 'start' | 'end'
  className?: string
}

export function MdMenu({ trigger, items, align = 'end', className }: MdMenuProps) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={anchorRef} className={joinClasses('mp-menu-anchor', className)}>
      {trigger({ open, toggle: () => setOpen((current) => !current) })}
      {open ? (
        <div className="mp-menu-surface" role="menu" data-align={align}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="mp-menu-item"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.icon ? <span aria-hidden="true">{item.icon}</span> : null}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
