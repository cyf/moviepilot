import type { CSSProperties, MouseEventHandler, ReactNode } from 'react'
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
  outlined: 'md-outlined-button',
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
  download,
  className,
  style,
  title,
  onClick,
  children,
  ...rest
}: MdButtonProps) {
  const Tag = buttonTagByVariant[variant] as 'md-filled-button'
  const isLink = as === 'a' || Boolean(href)

  return (
    <Tag
      className={className}
      style={style}
      title={title}
      disabled={disabled || undefined}
      type={isLink ? undefined : type}
      href={isLink ? (href ?? '#') : undefined}
      target={isLink ? target : undefined}
      download={isLink ? download : undefined}
      hasIcon={Boolean(icon) || undefined}
      trailingIcon={trailingIcon && icon ? true : undefined}
      onClick={onClick}
      {...rest}
    >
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
  ...rest
}: MdIconButtonProps) {
  const Tag = iconButtonTagByVariant[variant] as 'md-icon-button'
  return (
    <Tag
      className={className}
      style={style}
      title={title}
      disabled={disabled || undefined}
      selected={selected || undefined}
      toggle={toggle || undefined}
      type={type}
      onClick={onClick}
      {...rest}
    >
      {icon ?? children}
    </Tag>
  )
}
