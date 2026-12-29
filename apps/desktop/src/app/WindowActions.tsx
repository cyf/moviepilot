import { Copy, Minus, Square, X } from 'lucide-react'
import type { TranslationKey } from '@/shared/i18n'
import { MdIconButton } from '@/shared/material'

type Props = {
  maximized: boolean
  busy: boolean
  failed: boolean
  t: (key: TranslationKey) => string
  minimize: () => void
  maximize: () => void
  close: () => void
  closeToTray?: boolean
  dismiss: () => void
}

export function WindowActions({
  maximized,
  busy,
  failed,
  t,
  minimize,
  maximize,
  close,
  closeToTray = true,
  dismiss,
}: Props) {
  const maximizeLabel = t(maximized ? 'restoreWindow' : 'maximizeWindow')
  return (
    <>
      <fieldset className="window-controls" aria-label={t('windowControls')} aria-busy={busy}>
        <MdIconButton
          type="button"
          className="window-control"
          disabled={busy}
          aria-label={t('minimizeWindow')}
          title={t('minimizeWindow')}
          icon={<Minus size={15} />}
          onClick={minimize}
        />
        <MdIconButton
          type="button"
          className="window-control"
          disabled={busy}
          aria-label={maximizeLabel}
          title={maximizeLabel}
          icon={maximized ? <Copy size={13} /> : <Square size={13} />}
          onClick={maximize}
        />
        <MdIconButton
          type="button"
          className="window-control window-close"
          disabled={busy}
          aria-label={t('closeWindow')}
          title={t(closeToTray ? 'closeWindowToTray' : 'startupQuit')}
          icon={<X size={15} />}
          onClick={close}
        />
      </fieldset>
      {failed && (
        <div className="window-control-error" role="alert">
          <span>{t('windowControlError')}</span>
          <MdIconButton
            type="button"
            icon={<X size={14} />}
            aria-label={t('dismissWindowError')}
            className="window-controls-error-dismiss"
            onClick={dismiss}
          />
        </div>
      )}
    </>
  )
}
