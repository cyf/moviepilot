import type { CSSProperties } from 'react'
import type { PluginDashboardMeta } from '@/shared/api/generated'
import { MdButton, MdField, MdRadio, MdSpinner } from '@/shared/material'
import { PluginDialog, PluginError, type Translate } from './PluginDialog'

export function PluginContribution({
  open,
  title,
  name,
  isForm,
  loading,
  saving,
  acting,
  ready,
  error,
  unsupported,
  dashboards,
  dashboardKey,
  style,
  host,
  choose,
  close,
  save,
  reload,
  t,
}: {
  open: boolean
  title: string
  name: string
  isForm: boolean
  loading: boolean
  saving: boolean
  acting: boolean
  ready: boolean
  error: string
  unsupported: string[]
  dashboards: PluginDashboardMeta[]
  dashboardKey: string
  style?: CSSProperties
  host: (node: HTMLDivElement | null) => void
  choose: (value: string) => void
  close: () => void
  save: () => void
  reload: () => void
  t: Translate
}) {
  const busy = saving || acting
  return (
    <PluginDialog
      open={open}
      title={title}
      busy={busy}
      close={close}
      submit={isForm ? save : undefined}
      className="plugin-contribution-dialog"
      style={style}
      t={t}
      actions={
        <>
          <MdButton variant="text" disabled={busy} onClick={close}>
            {t('close')}
          </MdButton>
          {isForm && (
            <MdButton type="submit" variant="filled" disabled={loading || busy || !ready}>
              {t(saving ? 'saving' : 'save')}
            </MdButton>
          )}
        </>
      }
    >
      {name && <h3>{name}</h3>}
      {loading && <MdSpinner aria-label={t('loading')} />}
      {dashboards.length > 1 && (
        <MdField label={t('pluginDashboardKeys')}>
          <div className="mp-radio-group" data-orientation="horizontal" role="radiogroup">
            {dashboards.map((item) => (
              <MdRadio
                key={item.key}
                name="plugin-dashboard-key"
                value={item.key}
                label={item.name}
                checked={dashboardKey === item.key}
                disabled={loading || busy}
                onSelect={choose}
              />
            ))}
          </div>
        </MdField>
      )}
      {!!unsupported.length && <p role="status">{t('pluginUiUnsupported', { elements: unsupported.join(', ') })}</p>}
      <div ref={host} />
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
    </PluginDialog>
  )
}
