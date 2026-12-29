import { useState } from 'react'
import type { PluginConfiguration, PluginInfo, PluginText } from '@/shared/api/generated'
import { MdButton, MdCheckbox, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import { PluginDialog, PluginError, type Translate } from './PluginDialog'

export function PluginSettings({
  plugin,
  configuration,
  values,
  secrets,
  cleared,
  loading,
  saving,
  resetting,
  invalid,
  error,
  text,
  changeValue,
  changeSecret,
  clearSecret,
  reload,
  reset,
  close,
  save,
  t,
}: {
  plugin: PluginInfo | null
  configuration: PluginConfiguration | null
  values: PluginConfiguration['values']
  secrets: Record<string, string>
  cleared: Record<string, boolean>
  loading: boolean
  saving: boolean
  resetting: boolean
  invalid?: string
  error: string
  text: (value: PluginText) => string
  changeValue: (key: string, value: PluginConfiguration['values'][string]) => void
  changeSecret: (key: string, value: string) => void
  clearSecret: (key: string, value: boolean) => void
  reload: () => void
  reset: () => void
  close: () => void
  save: () => void
  t: Translate
}) {
  const [confirming, setConfirming] = useState(false)
  const busy = saving || resetting
  const disabled = loading || busy || !configuration
  const cancelReset = () => setConfirming(false)
  return (
    <PluginDialog
      open={!!plugin}
      title={t(confirming ? 'pluginSettingsReset' : 'pluginSettings')}
      busy={busy}
      close={confirming ? cancelReset : close}
      submit={confirming ? undefined : save}
      alert={confirming}
      t={t}
      actions={
        confirming ? (
          <>
            <MdButton variant="text" onClick={cancelReset}>
              {t('cancel')}
            </MdButton>
            <MdButton
              variant="filled"
              onClick={() => {
                cancelReset()
                reset()
              }}
            >
              {t('pluginSettingsReset')}
            </MdButton>
          </>
        ) : (
          <>
            <MdButton variant="text" disabled={busy} onClick={close}>
              {t('cancel')}
            </MdButton>
            <MdButton variant="outlined" disabled={disabled} onClick={() => setConfirming(true)}>
              {t('pluginSettingsReset')}
            </MdButton>
            <MdButton variant="filled" type="submit" disabled={disabled}>
              {t(saving ? 'saving' : 'save')}
            </MdButton>
          </>
        )
      }
    >
      {confirming ? (
        <p>{t('pluginSettingsResetConfirm')}</p>
      ) : (
        <>
          {plugin && <h3>{plugin.manifest?.name ?? plugin.id}</h3>}
          {(loading || resetting) && <MdSpinner aria-label={t('loading')} />}
          {invalid && <p>{t('pluginSettingsIncomplete', { fields: invalid })}</p>}
          {configuration && (
            <fieldset className="fluent-plugin-fields" disabled={disabled}>
              {configuration.fields.map((field) => {
                const { key, kind } = field
                const label = text(field.label)
                const description = text(field.description) || undefined
                const value = values[key]
                const hasSecret = configuration.secrets[key]
                if (kind === 'boolean')
                  return (
                    <div key={key}>
                      <MdCheckbox
                        label={label}
                        checked={value === true}
                        onChange={(checked) => changeValue(key, checked)}
                      />
                      {description && <p className="plugin-secondary">{description}</p>}
                    </div>
                  )
                if (kind === 'secret')
                  return (
                    <div key={key} className="fluent-plugin-fields">
                      <MdTextField
                        label={label}
                        hint={description ?? t(hasSecret ? 'pluginSecretKeep' : 'pluginSecretMissing')}
                        type="password"
                        value={secrets[key] ?? ''}
                        autoComplete="new-password"
                        maxLength={1024}
                        disabled={cleared[key]}
                        required={field.required && !hasSecret}
                        placeholder={hasSecret ? '••••••••' : ''}
                        onValueChange={(val) => changeSecret(key, val)}
                      />
                      {!!hasSecret && !field.required && (
                        <MdCheckbox
                          label={t('pluginSecretClear', { field: label })}
                          checked={!!cleared[key]}
                          onChange={(checked) => clearSecret(key, checked)}
                        />
                      )}
                    </div>
                  )
                if (kind === 'select')
                  return (
                    <MdSelect
                      key={key}
                      label={label}
                      hint={description}
                      value={String(value ?? '')}
                      required={field.required}
                      onValueChange={(val) => changeValue(key, val || null)}
                    >
                      <option value="">{t('pluginSettingsChoose')}</option>
                      {field.options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {text(option.label)}
                        </option>
                      ))}
                    </MdSelect>
                  )
                if (kind === 'integer')
                  return (
                    <MdTextField
                      key={key}
                      label={label}
                      hint={description}
                      type="number"
                      value={String(value ?? '')}
                      min={field.min ?? undefined}
                      max={field.max ?? undefined}
                      step={1}
                      required={field.required}
                      onValueChange={(val) => changeValue(key, val === '' ? null : Number(val))}
                    />
                  )
                return (
                  <MdTextField
                    key={key}
                    label={label}
                    hint={description}
                    value={String(value ?? '')}
                    maxLength={4096}
                    required={field.required}
                    onValueChange={(val) => changeValue(key, val)}
                  />
                )
              })}
            </fieldset>
          )}
          {error && (
            <PluginError
              text={error}
              action={
                <MdButton variant="tonal" disabled={loading || busy} onClick={reload}>
                  {t('pluginSettingsReload')}
                </MdButton>
              }
            />
          )}
        </>
      )}
    </PluginDialog>
  )
}
