import type { MdCheckbox as MdCheckboxElement } from '@material/web/checkbox/checkbox.js'
import type { MdRadio as MdRadioElement } from '@material/web/radio/radio.js'
import type { MdSwitch as MdSwitchElement } from '@material/web/switch/switch.js'
import { ChevronDown } from 'lucide-react'
import {
  type ChangeEventHandler,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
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
        <md-outlined-field
          className="mp-outlined-field"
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
        </md-outlined-field>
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
      <md-outlined-field
        className="mp-outlined-field"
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
      </md-outlined-field>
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
  onChange,
  onValueChange,
  onFocus,
  onBlur,
  children,
  ...rest
}: MdSelectProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const [focused, setFocused] = useState(false)

  const isMultiple = Boolean(rest.multiple)
  const hasFloatingLabel = typeof label === 'string' && label.length > 0

  const field = (
    <md-outlined-field
      className="mp-outlined-field"
      label={hasFloatingLabel ? label : undefined}
      focused={focused || undefined}
      populated
      error={Boolean(error) || undefined}
      disabled={disabled || undefined}
      required={required || undefined}
      hasStart={Boolean(leadingIcon) || undefined}
      data-multiple={isMultiple ? 'true' : undefined}
    >
      {leadingIcon ? (
        <span slot="start" className="mp-field-adornment" aria-hidden="true">
          {leadingIcon}
        </span>
      ) : null}
      <select
        id={controlId}
        className={joinClasses('mp-native-control', !isMultiple && 'mp-select-control', className)}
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
          onChange?.(event)
          onValueChange?.(event.currentTarget.value)
        }}
        {...rest}
      >
        {children}
      </select>
    </md-outlined-field>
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
      {isMultiple ? (
        field
      ) : (
        <div className="mp-select-wrap">
          {field}
          <span className="mp-select-chevron" aria-hidden="true">
            <ChevronDown size={16} />
          </span>
        </div>
      )}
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
