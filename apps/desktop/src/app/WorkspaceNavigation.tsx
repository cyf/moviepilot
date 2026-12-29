import { ArrowLeftRight, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react'
import type { ComponentProps, Ref } from 'react'
import { AppCenter } from '@/features/appcenter/AppCenter'
import { HuePicker } from '@/features/settings/HuePicker'
import type { Appearance } from '@/shared/appearance'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdButton, MdIconButton } from '@/shared/material'
import appIcon from '../../assets/icon.svg'
import type { ServerSession } from './Desktop'
import type { Page } from './navigation'
import { navigationLabels, Sidebar, Toolbar } from './Shell'
import { WindowControls } from './WindowControls'

export function WorkspaceToolbar({
  page,
  appearance,
  drawer,
  appsOpen,
  hueOpen,
  native,
  toolbar,
  appsPanel,
  palettePanel,
  navigate,
  toggleNavigation,
  toggleApps,
  togglePalette,
  toggleTheme,
  setHue,
  openAppearance,
}: {
  page: Page
  appearance: Appearance
  drawer: boolean
  appsOpen: boolean
  hueOpen: boolean
  native?: ComponentProps<typeof WindowControls> & { drag: (event: MouseEvent) => void }
  toolbar: Ref<HTMLElement>
  appsPanel: Ref<HTMLDivElement>
  palettePanel: Ref<HTMLElement>
  navigate: (page: Page) => void
  toggleNavigation: () => void
  toggleApps: () => void
  togglePalette: () => void
  toggleTheme: () => void
  setHue: (value: number) => void
  openAppearance: () => void
}) {
  const { t } = useTranslation()
  return (
    /* biome-ignore lint/a11y/noStaticElementInteractions: Native window dragging requires the primary pointer press. */
    <header
      ref={toolbar}
      className={native ? 'topbar m3-topbar native-titlebar' : 'topbar m3-topbar'}
      onMouseDown={native ? (event) => native.drag(event.nativeEvent) : undefined}
    >
      <Toolbar
        page={page}
        labels={navigationLabels(t)}
        theme={appearance.theme}
        hue={appearance.hue}
        themeLabel={`${t('theme')}: ${t(appearance.theme === 'system' ? 'systemTheme' : appearance.theme)}`}
        sectionsLabel={t('sections')}
        openLabel={t('openNavigation')}
        appsLabel={t('appCenter')}
        hueLabel={t('themeColor')}
        drawer={drawer}
        appsOpen={appsOpen}
        hueOpen={hueOpen}
        navigate={navigate}
        toggleNavigation={toggleNavigation}
        toggleApps={toggleApps}
        togglePalette={togglePalette}
        toggleTheme={toggleTheme}
      />
      {appsOpen && (
        <div id="app-center" ref={appsPanel} className="float-panel app-center-panel">
          <AppCenter navigate={navigate} t={t} />
        </div>
      )}
      {hueOpen && (
        <section
          id="theme-palette"
          ref={palettePanel}
          className="float-panel palette-panel"
          aria-label={t('themeColor')}
        >
          <HuePicker
            value={appearance.hue}
            onChange={setHue}
            label={t('themeColor')}
            resetLabel={t('resetThemeColor')}
            autoFocus
          />
          <MdButton variant="tonal" className="palette-settings" icon={<Settings size={16} />} onClick={openAppearance}>
            {t('openAppearanceSettings')}
          </MdButton>
        </section>
      )}
      {native && <WindowControls {...native} />}
    </header>
  )
}

export function WorkspaceSidebar({
  page,
  open,
  collapsed,
  toggleSidebar,
  subscriptions,
  sidebar,
  navigate,
  close,
  server,
  switchServer,
  onDrag,
}: {
  page: Page
  open: boolean
  collapsed: boolean
  toggleSidebar: () => void
  subscriptions: number
  sidebar: Ref<HTMLElement>
  navigate: (page: Page) => void
  close: () => void
  server?: ServerSession
  switchServer?: () => void
  onDrag?: (event: MouseEvent) => void
}) {
  const { t } = useTranslation()
  const labels = navigationLabels(t)
  const sidebarLabel = t(collapsed ? 'expandSidebar' : 'collapseSidebar')
  const serverName =
    server &&
    [t(server.target === 'local' ? 'serverLocal' : 'serverRemote'), server.endpoint && new URL(server.endpoint).host]
      .filter(Boolean)
      .join(' · ')
  const serverLabel = [t('switchServer'), serverName].join(' · ')
  return (
    <>
      <aside
        id="page-navigation"
        ref={sidebar}
        data-collapsed={collapsed}
        className={open ? 'sidebar m3-sidebar open' : 'sidebar m3-sidebar'}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: Native window dragging requires the primary pointer press. */}
        <div className="sidebar-header" onMouseDown={onDrag ? (event) => onDrag(event.nativeEvent) : undefined}>
          <a
            href="/"
            className="brand sidebar-brand"
            aria-label={`MoviePilot · ${labels.overview}`}
            onClick={(event) => {
              event.preventDefault()
              navigate('overview')
            }}
          >
            <img src={appIcon} alt="" />
            <span className="sidebar-brand-text">MoviePilot</span>
          </a>
          <MdIconButton
            className="sidebar-toggle"
            data-control="sidebar"
            icon={collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            aria-label={sidebarLabel}
            title={sidebarLabel}
            aria-controls="page-navigation"
            aria-expanded={!collapsed}
            onClick={toggleSidebar}
          />
        </div>
        <Sidebar page={page} labels={labels} groupLabel={t} subscriptions={subscriptions} navigate={navigate} />
        {server && switchServer && (
          <div className="sidebar-bottom">
            <button
              type="button"
              className="profile server-switch"
              title={serverLabel}
              aria-label={serverLabel}
              onClick={switchServer}
            >
              <ArrowLeftRight size={18} className="server-switch-icon" aria-hidden />
              <span className="server-switch-label">
                <strong>{t('switchServer')}</strong>
                <small title={server.endpoint ?? undefined}>{serverName}</small>
              </span>
            </button>
          </div>
        )}
      </aside>
      {open && <button className="sidebar-scrim" type="button" tabIndex={-1} aria-hidden onClick={close} />}
    </>
  )
}
