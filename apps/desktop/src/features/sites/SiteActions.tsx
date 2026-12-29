import { Pause, Play, Settings, Trash2 } from 'lucide-react'
import { createElement, Fragment } from 'react'
import type { Site } from '@/shared/api/generated'
import { component, desktopStrings } from '@/shared/controller'
import { MdButton, MdIconButton, MdSpinner } from '@/shared/material'

const SiteActions = component<
  { site: Site; busy: string; loginAvailable: boolean; signingIn: boolean } & { onLogin?: (...args: []) => unknown } & {
    onSaveLogin?: (...args: []) => unknown
  } & { onStatistics?: (...args: []) => unknown } & { onTest?: (...args: []) => unknown } & {
    onEdit?: (...args: []) => unknown
  } & { onToggle?: (...args: []) => unknown } & { onRemove?: (...args: []) => unknown }
>((_scope, props) => {
  const { t } = desktopStrings()

  const renderContent = () => {
    const { config } = props.site
    const disabled = !!props.busy
    return createElement(
      Fragment,
      null,
      props.loginAvailable &&
        createElement(
          MdButton,
          { variant: 'outlined', disabled, onClick: () => props.onLogin?.() },
          t('siteOpenLogin'),
        ),
      props.loginAvailable &&
        props.signingIn &&
        createElement(
          MdButton,
          { variant: 'tonal', disabled, onClick: () => props.onSaveLogin?.() },
          t('siteSaveLogin'),
        ),
      createElement(MdButton, { variant: 'tonal', disabled, onClick: () => props.onStatistics?.() }, t('siteStats')),
      createElement(
        MdButton,
        {
          variant: 'outlined',
          disabled,
          icon: props.busy === config.id ? createElement(MdSpinner) : undefined,
          onClick: () => props.onTest?.(),
        },
        t('test'),
      ),
      createElement(MdIconButton, {
        disabled,
        'aria-label': t('siteEdit', { name: config.name }),
        title: t('siteEdit', { name: config.name }),
        icon: createElement(Settings, { size: 16 }),
        onClick: () => props.onEdit?.(),
      }),
      createElement(MdIconButton, {
        disabled,
        'aria-label': t(config.enabled ? 'pause' : 'resume'),
        title: t(config.enabled ? 'pause' : 'resume'),
        icon: createElement(config.enabled ? Pause : Play, { size: 16 }),
        onClick: () => props.onToggle?.(),
      }),
      createElement(MdIconButton, {
        disabled,
        'aria-label': t('siteRemove', { name: config.name }),
        title: t('siteRemove', { name: config.name }),
        icon: createElement(Trash2, { size: 16 }),
        onClick: () => props.onRemove?.(),
      }),
    )
  }
  return () => {
    return <div className={'shell-component'}>{renderContent()}</div>
  }
})
export default SiteActions
