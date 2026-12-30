import { Bell, Clapperboard, FolderOpen, LayoutGrid, Menu, Monitor, Moon, Palette, Settings, Sun, Workflow, X } from 'lucide-react'
import { Fragment, type ReactNode, useEffect } from 'react'
import type { Appearance } from '@/shared/appearance'
import type { TranslationKey } from '@/shared/i18n'
import { MdIconButton } from '@/shared/material'
import appIcon from '../../assets/icon.svg'
import { pageIcons } from './icons'
import { manageGroups, type Page, type Section, sectionFor, sections } from './navigation'
import { applyMaterialTheme, useDarkMode } from './theme'
import './shell.css'

type Labels = Record<Page | Section, string>

const sectionIcons: Record<Section, typeof Clapperboard> = {
  media: Clapperboard,
  automation: Workflow,
  organize: FolderOpen,
  manage: Settings,
}

const groupLabels = new Map<Page, TranslationKey>(manageGroups.map(({ label, pages }) => [pages[0], label]))

export function ShellTheme({ appearance, children }: { appearance: Appearance; children: ReactNode }) {
  const dark = useDarkMode(appearance.theme)
  useEffect(() => {
    applyMaterialTheme(appearance.hue, dark)
  }, [appearance.hue, dark])

  return <div className="shell-theme">{children}</div>
}

type ToolbarProps = {
  page: Page
  labels: Labels
  theme: Appearance['theme']
  hue: number
  themeLabel: string
  sectionsLabel: string
  openLabel: string
  appsLabel: string
  hueLabel: string
  drawer: boolean
  appsOpen: boolean
  hueOpen: boolean
  navigate: (page: Page) => void
  toggleNavigation: () => void
  toggleApps: () => void
  togglePalette: () => void
  toggleTheme: () => void
}

export function Toolbar({
  page,
  labels,
  theme,
  hue,
  themeLabel,
  sectionsLabel,
  openLabel,
  appsLabel,
  hueLabel,
  drawer,
  appsOpen,
  hueOpen,
  navigate,
  toggleNavigation,
  toggleApps,
  togglePalette,
  toggleTheme,
}: ToolbarProps) {
  const activeSection = sectionFor(page)
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <>
      <MdIconButton
        type="button"
        className="mobile-menu-button"
        data-control="drawer"
        icon={drawer ? <X size={20} /> : <Menu size={20} />}
        aria-label={openLabel}
        aria-controls="page-navigation"
        aria-expanded={drawer}
        onClick={toggleNavigation}
      />
      <a
        href="/"
        className="brand topbar-brand"
        aria-label={`MoviePilot · ${labels.overview}`}
        onClick={(event) => {
          event.preventDefault()
          navigate('overview')
        }}
      >
        <img src={appIcon} alt="" />
        <span>MoviePilot</span>
      </a>
      <nav className="section-nav" aria-label={sectionsLabel}>
        {sections.map(({ id, pages }) => {
          const SectionIcon = sectionIcons[id]
          return (
            <button
              key={id}
              type="button"
              data-section={id}
              className={`section-tab${activeSection === id ? ' active' : ''}`}
              aria-current={activeSection === id ? 'page' : undefined}
              aria-label={labels[id]}
              onClick={() => navigate(pages[0])}
            >
              <SectionIcon size={16} aria-hidden />
              <span>{labels[id]}</span>
            </button>
          )
        })}
      </nav>
      <div className="topbar-right">
        <div className="topbar-tools">
          <MdIconButton
            type="button"
            data-control="apps"
            selected={appsOpen}
            icon={<LayoutGrid size={19} />}
            aria-label={appsLabel}
            title={appsLabel}
            aria-controls="app-center"
            aria-expanded={appsOpen}
            onClick={toggleApps}
          />
          <MdIconButton
            type="button"
            data-control="hue"
            selected={hueOpen}
            icon={
              <span className="hue-dot-icon">
                <Palette size={19} />
                <span className="hue-dot-swatch" style={{ backgroundColor: `oklch(0.65 0.17 ${hue})` }} />
              </span>
            }
            aria-label={hueLabel}
            title={hueLabel}
            aria-controls="theme-palette"
            aria-expanded={hueOpen}
            onClick={togglePalette}
          />
          <MdIconButton
            type="button"
            icon={<ThemeIcon size={19} />}
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
          />
          <MdIconButton
            type="button"
            selected={page === 'notifications'}
            icon={<Bell size={19} />}
            aria-label={labels.notifications}
            title={labels.notifications}
            onClick={() => navigate('notifications')}
          />
        </div>
      </div>
    </>
  )
}

export function Sidebar({
  page,
  labels,
  subscriptions,
  groupLabel,
  navigate,
}: {
  page: Page
  labels: Labels
  subscriptions: number
  groupLabel: (key: TranslationKey) => string
  navigate: (page: Page) => void
}) {
  const activeSection = sectionFor(page)
  return (
    <nav aria-label={labels[activeSection]}>
      {sections.map(({ id, pages }) => (
        <div className="nav-group" key={id} hidden={id !== activeSection}>
          {pages.map((item) => {
            const Icon = pageIcons[item]
            const group = groupLabels.get(item)
            return (
              <Fragment key={item}>
                {group && (
                  <div className="sidebar-group-label">
                    <span>{groupLabel(group)}</span>
                  </div>
                )}
                <button
                  title={labels[item]}
                  type="button"
                  className={`nav-item${page === item ? ' active' : ''}`}
                  data-page={item}
                  data-section={id}
                  aria-label={labels[item]}
                  aria-current={page === item ? 'page' : undefined}
                  onClick={() => navigate(item)}
                >
                  <span className="nav-item-indicator" aria-hidden="true">
                    <Icon size={20} className="nav-item-icon" aria-hidden />
                  </span>
                  <span className="nav-item-label">{labels[item]}</span>
                  {item === 'subscriptions' && subscriptions > 0 && <span className="nav-count">{subscriptions}</span>}
                </button>
              </Fragment>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

export function navigationLabels(translate: (key: TranslationKey) => string): Labels {
  return Object.fromEntries(
    sections.flatMap(({ id, pages }) => [id, ...pages].map((key) => [key, translate(key)])),
  ) as Labels
}
