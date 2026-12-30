import { type CSSProperties, type MouseEventHandler, type ReactNode, useEffect, useRef } from 'react'
import './elements'

export type MdButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated'

export type MdButtonProps = {
  variant?: MdButtonVariant
  icon?: ReactNode
  trailingIcon?: boolean
  disabled?: boolean
  type?: 'button' | 'submit' | 'reset'
  as?: 'button' | 'a'
  href?: string
  target?: string
  rel?: string
  download?: string
  className?: string
  style?: CSSProperties
  title?: string
  onClick?: MouseEventHandler<HTMLElement>
  children?: ReactNode
  'aria-label'?: string
  'aria-expanded'?: boolean
  'aria-controls'?: string
  'aria-pressed'?: boolean
  'data-testid'?: string
  'data-control'?: string
  'data-action'?: string
}

const buttonTagByVariant: Record<MdButtonVariant, keyof React.JSX.IntrinsicElements> = {
  filled: 'md-filled-button',
  tonal: 'md-filled-tonal-button',
  outlined: 'md-filled-tonal-button',
  text: 'md-text-button',
  elevated: 'md-elevated-button',
}

export function MdButton({
  variant = 'filled',
  icon,
  trailingIcon = false,
  disabled = false,
  type = 'button',
  as = 'button',
  href,
  target,
  rel,
  download,
  className,
  style,
  title,
  onClick,
  children,
  'aria-expanded': ariaExpanded,
  'aria-pressed': ariaPressed,
  ...rest
}: MdButtonProps) {
  const Tag = buttonTagByVariant[variant] as 'md-filled-button'
  const isLink = as === 'a' || Boolean(href)
  const ref = useRef<HTMLElement & { disabled?: boolean }>(null)
  const effectiveRel = rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const syncDisabled = () => {
      element.disabled = Boolean(disabled) || Boolean(element.closest('fieldset:disabled'))
    }
    syncDisabled()
    const observer = new MutationObserver(syncDisabled)
    let fieldset = element.closest('fieldset')
    while (fieldset) {
      observer.observe(fieldset, { attributes: true, attributeFilter: ['disabled'] })
      fieldset = fieldset.parentElement?.closest('fieldset') ?? null
    }
    return () => observer.disconnect()
  }, [disabled])

  useEffect(() => {
    const element = ref.current
    if (!element || !isLink || !effectiveRel) return
    const applyRel = () => {
      const link = element.shadowRoot?.querySelector('a')
      if (link) link.setAttribute('rel', effectiveRel)
    }
    applyRel()
    const id = requestAnimationFrame(applyRel)
    return () => cancelAnimationFrame(id)
  }, [isLink, effectiveRel, href])

  return (
    <Tag
      ref={ref as never}
      className={className}
      style={style}
      title={title}
      data-mp-variant={variant}
      disabled={disabled || undefined}
      type={isLink ? undefined : type}
      href={isLink ? (href ?? '#') : undefined}
      target={isLink ? target : undefined}
      rel={isLink ? effectiveRel : undefined}
      download={isLink ? download : undefined}
      hasIcon={Boolean(icon) || undefined}
      trailingIcon={trailingIcon && icon ? true : undefined}
      aria-expanded={ariaExpanded === undefined ? undefined : (String(ariaExpanded) as unknown as boolean)}
      aria-pressed={ariaPressed === undefined ? undefined : (String(ariaPressed) as unknown as boolean)}
      onClick={onClick}
      {...rest}
    >
      {!isLink && type === 'submit' ? (
        <button type="submit" disabled={disabled} hidden tabIndex={-1} aria-hidden="true" />
      ) : null}
      {icon ? (
        <span slot="icon" aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center' }}>
          {icon}
        </span>
      ) : null}
      {children}
    </Tag>
  )
}

export type MdIconButtonVariant = 'standard' | 'tonal' | 'filled' | 'outlined'

export type MdIconButtonProps = {
  variant?: MdIconButtonVariant
  icon?: ReactNode
  selected?: boolean
  toggle?: boolean
  disabled?: boolean
  type?: 'button' | 'submit' | 'reset'
  className?: string
  style?: CSSProperties
  title?: string
  onClick?: MouseEventHandler<HTMLElement>
  children?: ReactNode
  'aria-label'?: string
  'aria-expanded'?: boolean
  'aria-controls'?: string
  'aria-pressed'?: boolean
  'data-testid'?: string
  'data-control'?: string
}

const iconButtonTagByVariant: Record<MdIconButtonVariant, keyof React.JSX.IntrinsicElements> = {
  standard: 'md-icon-button',
  tonal: 'md-filled-tonal-icon-button',
  filled: 'md-filled-icon-button',
  outlined: 'md-outlined-icon-button',
}

export function MdIconButton({
  variant = 'standard',
  icon,
  selected,
  toggle,
  disabled = false,
  type = 'button',
  className,
  style,
  title,
  onClick,
  children,
  'aria-expanded': ariaExpanded,
  'aria-pressed': ariaPressed,
  ...rest
}: MdIconButtonProps) {
  const Tag = iconButtonTagByVariant[variant] as 'md-icon-button'
  const ref = useRef<HTMLElement & { disabled?: boolean }>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const syncDisabled = () => {
      element.disabled = Boolean(disabled) || Boolean(element.closest('fieldset:disabled'))
    }
    syncDisabled()
    const observer = new MutationObserver(syncDisabled)
    let fieldset = element.closest('fieldset')
    while (fieldset) {
      observer.observe(fieldset, { attributes: true, attributeFilter: ['disabled'] })
      fieldset = fieldset.parentElement?.closest('fieldset') ?? null
    }
    return () => observer.disconnect()
  }, [disabled])

  return (
    <Tag
      ref={ref as never}
      className={className}
      style={style}
      title={title}
      data-mp-variant={variant}
      disabled={disabled || undefined}
      selected={selected || undefined}
      toggle={toggle || undefined}
      type={type}
      aria-expanded={ariaExpanded === undefined ? undefined : (String(ariaExpanded) as unknown as boolean)}
      aria-pressed={ariaPressed === undefined ? undefined : (String(ariaPressed) as unknown as boolean)}
      onClick={onClick}
      {...rest}
    >
      {icon ?? children}
    </Tag>
  )
}
