import type { MdCheckbox as MdCheckboxElement } from '@material/web/checkbox/checkbox.js'
import type { MdRadio as MdRadioElement } from '@material/web/radio/radio.js'
import type { MdSwitch as MdSwitchElement } from '@material/web/switch/switch.js'
import { Check, ChevronDown, X } from 'lucide-react'
import {
  Children,
  type ChangeEventHandler,
  type CSSProperties,
  Fragment,
  type InputHTMLAttributes,
  isValidElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { joinClasses } from '@/shared/form-controls'
import './elements'
import './components.css'

export type MdFieldProps = {
  label?: ReactNode
  htmlFor?: string
  required?: boolean
  floatingLabel?: boolean
  hint?: ReactNode
  error?: ReactNode
  className?: string
  children: ReactNode
}

export function MdField({
  label,
  htmlFor,
  required,
  floatingLabel = false,
  hint,
  error,
  className,
  children,
}: MdFieldProps) {
  return (
    <div className={joinClasses('mp-field', className)}>
      {label ? (
        floatingLabel ? (
          <label className="mp-sr-only" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <div className="mp-field-label-row">
            <label htmlFor={htmlFor}>{label}</label>
            {required ? (
              <span className="mp-field-required" aria-hidden="true">
                *
              </span>
            ) : null}
          </div>
        )
      ) : null}
      {children}
      {error ? (
        <div className="mp-field-error">{error}</div>
      ) : hint ? (
        <div className="mp-field-hint">{hint}</div>
      ) : null}
    </div>
  )
}

export type MdTextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'> & {
  label?: string
  hint?: ReactNode
  error?: ReactNode
  leadingIcon?: ReactNode
  trailingIcon?: ReactNode
  containerClassName?: string
  onValueChange?: (value: string) => void
}

export function MdTextField({
  label,
  hint,
  error,
  leadingIcon,
  trailingIcon,
  containerClassName,
  className,
  id,
  value,
  defaultValue,
  disabled,
  required,
  onChange,
  onValueChange,
  onFocus,
  onBlur,
  ...rest
}: MdTextFieldProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const [focused, setFocused] = useState(false)
  const [uncontrolledPopulated, setUncontrolledPopulated] = useState(() =>
    defaultValue !== undefined ? String(defaultValue).length > 0 : false,
  )
  const isSearch = rest.type === 'search' || (Boolean(leadingIcon) && !label)
  const hasFloatingLabel = !isSearch && typeof label === 'string' && label.length > 0
  const hasValue = value !== undefined ? String(value).length > 0 : uncontrolledPopulated
  const populated = hasValue || Boolean(rest.placeholder) || focused

  const inputElement = (
    <input
      id={controlId}
      className={joinClasses('mp-native-control', className)}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      required={required}
      aria-invalid={Boolean(error) || undefined}
      onFocus={(event) => {
        setFocused(true)
        onFocus?.(event)
      }}
      onBlur={(event) => {
        setFocused(false)
        onBlur?.(event)
      }}
      onChange={(event) => {
        if (value === undefined) setUncontrolledPopulated(event.currentTarget.value.length > 0)
        onChange?.(event)
        onValueChange?.(event.currentTarget.value)
      }}
      {...rest}
    />
  )

  return (
    <MdField
      label={label}
      htmlFor={controlId}
      required={required}
      floatingLabel={hasFloatingLabel}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      {isSearch ? (
        <div
          className="mp-search-field"
          data-focused={focused || undefined}
          data-error={Boolean(error) || undefined}
          data-disabled={disabled || undefined}
        >
          {leadingIcon ? (
            <span className="mp-field-adornment" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          {inputElement}
          {trailingIcon ? <span className="mp-field-adornment">{trailingIcon}</span> : null}
        </div>
      ) : (
        <md-filled-field
          className="mp-filled-field"
          label={hasFloatingLabel ? label : undefined}
          focused={focused || undefined}
          populated={populated || undefined}
          error={Boolean(error) || undefined}
          disabled={disabled || undefined}
          required={required || undefined}
          hasStart={Boolean(leadingIcon) || undefined}
          hasEnd={Boolean(trailingIcon) || undefined}
        >
          {leadingIcon ? (
            <span slot="start" className="mp-field-adornment" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          {inputElement}
          {trailingIcon ? (
            <span slot="end" className="mp-field-adornment">
              {trailingIcon}
            </span>
          ) : null}
        </md-filled-field>
      )}
    </MdField>
  )
}

export type MdTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string
  hint?: ReactNode
  error?: ReactNode
  containerClassName?: string
  onValueChange?: (value: string) => void
}

export function MdTextarea({
  label,
  hint,
  error,
  containerClassName,
  className,
  id,
  value,
  defaultValue,
  disabled,
  required,
  onChange,
  onValueChange,
  onFocus,
  onBlur,
  ...rest
}: MdTextareaProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const [focused, setFocused] = useState(false)
  const [uncontrolledPopulated, setUncontrolledPopulated] = useState(() =>
    defaultValue !== undefined ? String(defaultValue).length > 0 : false,
  )
  const hasFloatingLabel = typeof label === 'string' && label.length > 0
  const hasValue = value !== undefined ? String(value).length > 0 : uncontrolledPopulated
  const populated = hasValue || Boolean(rest.placeholder) || focused

  return (
    <MdField
      label={label}
      htmlFor={controlId}
      required={required}
      floatingLabel={hasFloatingLabel}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      <md-filled-field
        className="mp-filled-field"
        label={hasFloatingLabel ? label : undefined}
        focused={focused || undefined}
        populated={populated || undefined}
        error={Boolean(error) || undefined}
        disabled={disabled || undefined}
        required={required || undefined}
        resizable
      >
        <textarea
          id={controlId}
          className={joinClasses('mp-native-control', className)}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          onChange={(event) => {
            if (value === undefined) setUncontrolledPopulated(event.currentTarget.value.length > 0)
            onChange?.(event)
            onValueChange?.(event.currentTarget.value)
          }}
          {...rest}
        />
      </md-filled-field>
    </MdField>
  )
}

export type MdSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string
  hint?: ReactNode
  error?: ReactNode
  leadingIcon?: ReactNode
  containerClassName?: string
  onValueChange?: (value: string) => void
}

type SelectOptionItem = {
  value: string
  label: string
  disabled: boolean
  group?: string
}

type MenuPosition = {
  top?: number
  bottom?: number
  left: number
  minWidth: number
  maxWidth: number
  maxHeight: number
}

function extractOptionText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractOptionText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractOptionText(node.props.children)
  }
  return ''
}

function parseSelectOptions(
  children: ReactNode,
  group?: string,
  groupDisabled = false,
): SelectOptionItem[] {
  const items: SelectOptionItem[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === Fragment) {
      const fragmentProps = child.props as { children?: ReactNode }
      items.push(...parseSelectOptions(fragmentProps.children, group, groupDisabled))
      return
    }
    if (child.type === 'optgroup') {
      const groupProps = child.props as { label?: string; disabled?: boolean; children?: ReactNode }
      items.push(
        ...parseSelectOptions(
          groupProps.children,
          groupProps.label ?? group,
          groupDisabled || Boolean(groupProps.disabled),
        ),
      )
      return
    }
    if (child.type === 'option') {
      const optionProps = child.props as {
        value?: string | number | readonly string[]
        disabled?: boolean
        children?: ReactNode
      }
      const label = extractOptionText(optionProps.children)
      const value =
        optionProps.value !== undefined ? String(optionProps.value) : label
      items.push({
        value,
        label,
        disabled: groupDisabled || Boolean(optionProps.disabled),
        group,
      })
    }
  })
  return items
}

function readSelectedValues(select: HTMLSelectElement): string[] {
  return Array.from(select.selectedOptions, (option) => option.value)
}

export function MdSelect({
  label,
  hint,
  error,
  leadingIcon,
  containerClassName,
  className,
  id,
  disabled,
  required,
  value,
  defaultValue,
  multiple,
  onChange,
  onValueChange,
  onFocus,
  onBlur,
  onMouseDown,
  onKeyDown,
  children,
  ...rest
}: MdSelectProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const listboxId = `${controlId}-listbox`
  const wrapRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const [focused, setFocused] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null)

  const isMultiple = Boolean(multiple)
  const isControlled = value !== undefined
  const hasFloatingLabel = typeof label === 'string' && label.length > 0

  const options = useMemo(() => parseSelectOptions(children), [children])

  const [uncontrolledValues, setUncontrolledValues] = useState<string[]>(() => {
    if (defaultValue !== undefined) {
      return Array.isArray(defaultValue) ? defaultValue.map(String) : [String(defaultValue)]
    }
    if (!isMultiple) {
      const firstEnabled = options.find((opt) => !opt.disabled) ?? options[0]
      return firstEnabled ? [firstEnabled.value] : []
    }
    return []
  })

  const selectedValues = useMemo(() => {
    if (isControlled) {
      if (Array.isArray(value)) return value.map(String)
      return value !== undefined ? [String(value)] : []
    }
    return uncontrolledValues
  }, [isControlled, value, uncontrolledValues])

  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues])

  const syncFromSelect = useCallback(() => {
    const select = selectRef.current
    if (!select || isControlled) return
    const next = readSelectedValues(select)
    setUncontrolledValues((prev) =>
      prev.length === next.length && prev.every((item, index) => item === next[index]) ? prev : next,
    )
  }, [isControlled])

  useEffect(() => {
    syncFromSelect()
  }, [syncFromSelect, children])

  useEffect(() => {
    const select = selectRef.current
    if (!select) return
    const handleNativeChange = () => {
      syncFromSelect()
    }
    select.addEventListener('change', handleNativeChange)
    return () => select.removeEventListener('change', handleNativeChange)
  }, [syncFromSelect])

  const updateMenuPosition = useCallback(() => {
    const anchor = wrapRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth
    const spaceBelow = viewportHeight - rect.bottom - 8
    const spaceAbove = rect.top - 8
    const estimatedHeight = Math.min(320, Math.max(56, options.length * 44 + 12))
    const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
    const maxHeight = Math.max(120, Math.min(320, openAbove ? spaceAbove : spaceBelow))
    const minWidth = Math.max(rect.width, 160)
    const maxWidth = Math.max(minWidth, viewportWidth - 16)
    const left = Math.max(8, Math.min(rect.left, viewportWidth - minWidth - 8))

    if (openAbove) {
      setMenuPosition({
        bottom: viewportHeight - rect.top + 4,
        left,
        minWidth,
        maxWidth,
        maxHeight,
      })
    } else {
      setMenuPosition({
        top: rect.bottom + 4,
        left,
        minWidth,
        maxWidth,
        maxHeight,
      })
    }
  }, [options.length])

  const findNextEnabledIndex = useCallback(
    (start: number, delta: 1 | -1) => {
      if (options.length === 0) return -1
      let idx = start
      for (let step = 0; step < options.length; step++) {
        idx = (idx + delta + options.length) % options.length
        if (!options[idx]?.disabled) return idx
      }
      return -1
    },
    [options],
  )

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return
    updateMenuPosition()
    const selectedIdx = options.findIndex((opt) => !opt.disabled && selectedSet.has(opt.value))
    const firstIdx = options.findIndex((opt) => !opt.disabled)
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstIdx)
    setOpen(true)
  }, [disabled, options, selectedSet, updateMenuPosition])

  const toggleMenu = useCallback(() => {
    if (open) {
      setOpen(false)
    } else {
      openMenu()
    }
  }, [open, openMenu])

  useEffect(() => {
    if (!open) return
    updateMenuPosition()

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && menuRef.current?.contains(target)) return
      const rect = wrapRef.current?.getBoundingClientRect()
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false)
        return
      }
      updateMenuPosition()
    }

    const handleResize = () => updateMenuPosition()

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleResize)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleResize)
    }
  }, [open, updateMenuPosition])

  useEffect(() => {
    if (!open || activeIndex < 0) return
    const activeEl = menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  const commitSingleValue = useCallback(
    (nextValue: string) => {
      const select = selectRef.current
      if (!select || disabled) return
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
      if (setter) {
        setter.call(select, nextValue)
      } else {
        select.value = nextValue
      }
      select.dispatchEvent(new Event('change', { bubbles: true }))
      setOpen(false)
      select.focus()
    },
    [disabled],
  )

  const toggleMultiValue = useCallback(
    (optionValue: string, optionIndex?: number, forceSelected?: boolean) => {
      const select = selectRef.current
      if (!select || disabled) return
      const domOptions = Array.from(select.options)
      const targetOption =
        (optionIndex !== undefined && domOptions[optionIndex]?.value === optionValue
          ? domOptions[optionIndex]
          : domOptions.find((opt) => opt.value === optionValue)) ?? null
      if (!targetOption || targetOption.disabled) return
      targetOption.selected = forceSelected !== undefined ? forceSelected : !targetOption.selected
      select.dispatchEvent(new Event('change', { bubbles: true }))
    },
    [disabled],
  )

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedSet.has(opt.value)),
    [options, selectedSet],
  )

  const selectedSingleOption = !isMultiple ? selectedOptions[0] : undefined
  const displaySingleLabel = selectedSingleOption?.label ?? ''
  const isPopulated = isMultiple
    ? selectedOptions.length > 0 || open || focused
    : true

  const menuPortal =
    open && !disabled && menuPosition && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-multiselectable={isMultiple || undefined}
            aria-label={typeof label === 'string' ? label : rest['aria-label']}
            className="mp-select-menu"
            style={{
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              minWidth: menuPosition.minWidth,
              maxWidth: menuPosition.maxWidth,
              maxHeight: menuPosition.maxHeight,
            }}
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.map((opt, index) => {
              const prevGroup = index > 0 ? options[index - 1]?.group : undefined
              const showGroupHeader = Boolean(opt.group && opt.group !== prevGroup)
              const isSelected = selectedSet.has(opt.value)
              const isActive = index === activeIndex

              return (
                <Fragment key={`${opt.value}-${index}`}>
                  {showGroupHeader ? (
                    <div className="mp-select-menu-group" role="presentation">
                      {opt.group}
                    </div>
                  ) : null}
                  <div
                    role="option"
                    data-option-index={index}
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled || undefined}
                    data-selected={isSelected ? 'true' : undefined}
                    data-active={isActive ? 'true' : undefined}
                    data-disabled={opt.disabled ? 'true' : undefined}
                    className="mp-select-option"
                    onMouseEnter={() => {
                      if (!opt.disabled) setActiveIndex(index)
                    }}
                    onClick={() => {
                      if (opt.disabled) return
                      if (isMultiple) {
                        toggleMultiValue(opt.value, index)
                      } else {
                        commitSingleValue(opt.value)
                      }
                    }}
                  >
                    {isMultiple ? (
                      <span className="mp-select-option-multi">
                        <md-checkbox
                          checked={isSelected || undefined}
                          disabled={opt.disabled || undefined}
                          touch-target="none"
                          tabIndex={-1}
                          aria-hidden="true"
                        />
                        <span className="mp-select-option-label">{opt.label}</span>
                      </span>
                    ) : (
                      <>
                        <span className="mp-select-option-label">{opt.label}</span>
                        {isSelected ? <Check size={16} className="mp-select-option-check" aria-hidden="true" /> : null}
                      </>
                    )}
                  </div>
                </Fragment>
              )
            })}
          </div>,
          document.body,
        )
      : null

  return (
    <MdField
      label={label}
      htmlFor={controlId}
      required={required}
      floatingLabel={hasFloatingLabel}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      <div
        ref={wrapRef}
        className="mp-select-wrap"
        data-open={open ? 'true' : undefined}
        data-disabled={disabled ? 'true' : undefined}
      >
        <select
          ref={selectRef}
          id={controlId}
          className={joinClasses('mp-select-native-overlay', className)}
          disabled={disabled}
          required={required}
          multiple={multiple}
          value={value}
          defaultValue={defaultValue}
          aria-invalid={Boolean(error) || undefined}
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          onMouseDown={(event) => {
            onMouseDown?.(event)
            if (event.defaultPrevented || disabled) return
            event.preventDefault()
            selectRef.current?.focus()
            toggleMenu()
          }}
          onClick={(event) => {
            if (isMultiple) event.preventDefault()
          }}
          onKeyDown={(event) => {
            onKeyDown?.(event)
            if (event.defaultPrevented || disabled) return
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
              return
            }
            if (event.key === 'Tab' && open) {
              setOpen(false)
              return
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const delta = event.key === 'ArrowDown' ? 1 : -1
              if (!open) {
                openMenu()
              } else {
                setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev, delta))
              }
              return
            }
            if (event.key === 'Home' && open) {
              event.preventDefault()
              const firstIdx = options.findIndex((opt) => !opt.disabled)
              if (firstIdx >= 0) setActiveIndex(firstIdx)
              return
            }
            if (event.key === 'End' && open) {
              event.preventDefault()
              for (let i = options.length - 1; i >= 0; i--) {
                if (!options[i]?.disabled) {
                  setActiveIndex(i)
                  break
                }
              }
              return
            }
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              if (!open) {
                openMenu()
              } else if (activeIndex >= 0 && options[activeIndex] && !options[activeIndex].disabled) {
                const activeOpt = options[activeIndex]
                if (isMultiple) {
                  toggleMultiValue(activeOpt.value, activeIndex)
                } else {
                  commitSingleValue(activeOpt.value)
                }
              }
            }
          }}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          onChange={(event) => {
            syncFromSelect()
            onChange?.(event)
            onValueChange?.(event.currentTarget.value)
          }}
          {...rest}
        >
          {children}
        </select>

        <md-filled-field
          className={joinClasses(
            'mp-filled-field',
            'mp-select-field',
            isMultiple && 'mp-multiselect-field',
          )}
          label={hasFloatingLabel ? label : undefined}
          focused={focused || open || undefined}
          populated={isPopulated || undefined}
          error={Boolean(error) || undefined}
          disabled={disabled || undefined}
          required={required || undefined}
          hasStart={Boolean(leadingIcon) || undefined}
          hasEnd
          data-multiple={isMultiple ? 'true' : undefined}
        >
          {leadingIcon ? (
            <span slot="start" className="mp-field-adornment" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}

          {isMultiple ? (
            <div className="mp-multiselect-chips">
              {selectedOptions.length > 0 ? (
                selectedOptions.map((opt) => (
                  <span key={opt.value} className="mp-multiselect-chip">
                    <span className="mp-multiselect-chip-label">{opt.label}</span>
                    <button
                      type="button"
                      className="mp-multiselect-chip-remove"
                      aria-label={`Remove ${opt.label}`}
                      disabled={disabled}
                      onMouseDown={(event) => {
                        event.stopPropagation()
                        event.preventDefault()
                      }}
                      onClick={(event) => {
                        event.stopPropagation()
                        event.preventDefault()
                        toggleMultiValue(opt.value, undefined, false)
                      }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))
              ) : (
                <span className="mp-select-value mp-select-placeholder">{'\u00A0'}</span>
              )}
            </div>
          ) : (
            <span
              className="mp-select-value"
              data-placeholder={!displaySingleLabel ? 'true' : undefined}
            >
              {displaySingleLabel || '\u00A0'}
            </span>
          )}

          <span
            slot="end"
            className="mp-select-chevron"
            data-open={open ? 'true' : undefined}
            aria-hidden="true"
          >
            <ChevronDown size={16} />
          </span>
        </md-filled-field>
      </div>
      {menuPortal}
    </MdField>
  )
}

export type MdCheckboxProps = {
  checked?: boolean
  indeterminate?: boolean
  disabled?: boolean
  label?: ReactNode
  id?: string
  name?: string
  value?: string
  className?: string
  onChange?: (checked: boolean) => void
  'aria-label'?: string
}

export function MdCheckbox({
  checked = false,
  indeterminate = false,
  disabled = false,
  label,
  id,
  name,
  value,
  className,
  onChange,
  'aria-label': ariaLabel,
}: MdCheckboxProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const ref = useRef<MdCheckboxElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)
  const checkedRef = useRef(checked)
  const indeterminateRef = useRef(indeterminate)
  checkedRef.current = checked
  indeterminateRef.current = indeterminate

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.checked = Boolean(checked)
    element.indeterminate = Boolean(indeterminate)
  }, [checked, indeterminate])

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
    if (!element) return
    if (!ariaLabel && typeof label !== 'string' && typeof label !== 'number') {
      const text = labelRef.current?.textContent?.trim()
      if (text) element.ariaLabel = text
    }
  }, [ariaLabel, label])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const handleChange = () => {
      onChange?.(Boolean(element.checked))
      // A controlled checkbox must reflect the prop even when the handler declines the change.
      requestAnimationFrame(() => {
        if (ref.current) {
          ref.current.checked = checkedRef.current
          ref.current.indeterminate = indeterminateRef.current
        }
      })
    }
    element.addEventListener('change', handleChange)
    return () => element.removeEventListener('change', handleChange)
  }, [onChange])

  const resolvedAriaLabel =
    ariaLabel ?? (typeof label === 'string' || typeof label === 'number' ? String(label) : undefined)

  return (
    <label
      className={joinClasses('mp-choice-row', className)}
      htmlFor={controlId}
      data-disabled={disabled || undefined}
    >
      <md-checkbox
        ref={ref}
        id={controlId}
        touch-target="none"
        checked={checked || undefined}
        indeterminate={indeterminate || undefined}
        disabled={disabled || undefined}
        name={name}
        value={value}
        aria-label={resolvedAriaLabel}
      />
      {label ? <span ref={labelRef}>{label}</span> : null}
    </label>
  )
}

export type MdSwitchProps = {
  checked?: boolean
  disabled?: boolean
  label?: ReactNode
  id?: string
  name?: string
  value?: string
  icons?: boolean
  className?: string
  onChange?: (checked: boolean) => void
  'aria-label'?: string
}

export function MdSwitch({
  checked = false,
  disabled = false,
  label,
  id,
  name,
  value,
  icons = false,
  className,
  onChange,
  'aria-label': ariaLabel,
}: MdSwitchProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const ref = useRef<MdSwitchElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.selected = Boolean(checked)
    const input = element.shadowRoot?.querySelector('input')
    if (input) input.checked = Boolean(checked)
  }, [checked])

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
    if (!element) return
    if (!ariaLabel && typeof label !== 'string' && typeof label !== 'number') {
      const text = labelRef.current?.textContent?.trim()
      if (text) element.ariaLabel = text
    }
  }, [ariaLabel, label])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const handleChange = () => onChange?.(Boolean(element.selected))
    element.addEventListener('change', handleChange)
    return () => element.removeEventListener('change', handleChange)
  }, [onChange])

  const resolvedAriaLabel =
    ariaLabel ?? (typeof label === 'string' || typeof label === 'number' ? String(label) : undefined)

  return (
    <label
      className={joinClasses('mp-switch-row', className)}
      htmlFor={controlId}
      data-disabled={disabled || undefined}
    >
      {label ? <span ref={labelRef}>{label}</span> : null}
      <md-switch
        ref={ref}
        id={controlId}
        selected={checked || undefined}
        disabled={disabled || undefined}
        icons={icons || undefined}
        name={name}
        value={value}
        aria-label={resolvedAriaLabel}
      />
    </label>
  )
}

export type MdSliderProps = {
  value: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  id?: string
  name?: string
  className?: string
  style?: CSSProperties
  onChange?: ChangeEventHandler<HTMLInputElement>
  onValueChange?: (value: number) => void
  'aria-label'?: string
  'aria-labelledby'?: string
}

export function MdSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  id,
  name,
  className,
  style,
  onChange,
  onValueChange,
  ...rest
}: MdSliderProps) {
  return (
    <div className={joinClasses('mp-slider-wrap', className)} style={style}>
      <input
        id={id}
        name={name}
        type="range"
        className="mp-slider-input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange?.(event)
          onValueChange?.(Number(event.currentTarget.value))
        }}
        {...rest}
      />
    </div>
  )
}

export type MdRadioProps = {
  checked?: boolean
  disabled?: boolean
  label?: ReactNode
  id?: string
  name?: string
  value: string
  className?: string
  onSelect?: (value: string) => void
  'aria-label'?: string
  'aria-describedby'?: string
}

export function MdRadio({
  checked = false,
  disabled = false,
  label,
  id,
  name,
  value,
  className,
  onSelect,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedby,
}: MdRadioProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const ref = useRef<MdRadioElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const handleChange = () => {
      if (element.checked) onSelect?.(value)
    }
    element.addEventListener('change', handleChange)
    return () => element.removeEventListener('change', handleChange)
  }, [onSelect, value])

  return (
    <label
      className={joinClasses('mp-choice-row', className)}
      htmlFor={controlId}
      data-disabled={disabled || undefined}
    >
      <md-radio
        ref={ref}
        id={controlId}
        name={name}
        value={value}
        role="radio"
        aria-checked={String(checked) as unknown as boolean}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedby}
        checked={checked || undefined}
        disabled={disabled || undefined}
        onClick={(event) => {
          if (disabled) return
          event.currentTarget.setAttribute('aria-checked', 'true')
          if (!checked) onSelect?.(value)
        }}
      />
      {label ? <span>{label}</span> : null}
    </label>
  )
}
