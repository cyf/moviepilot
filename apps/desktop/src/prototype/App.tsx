import { Bell, LayoutGrid, Menu as MenuIcon, Monitor, Moon, Palette, Search, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { materialPageIcons } from '@/app/icons'
import { allPages, isSettingsPage, type Page, sectionFor, sections } from '@/app/navigation'
import { HuePicker } from '@/features/settings/HuePicker'
import { type Appearance, normalizeHue } from '@/shared/appearance'
import { MdButton, MdCard, MdIconButton, MdTextField } from '@/shared/material'
import moviePilotIcon from '../../assets/icon.svg'
import { sampleDownloads } from './fixtures'
import { useLabels } from './messages'
import { Discovery, Downloads } from './pages'
import { modes, Settings, type SettingsDraft, type SettingsGroup } from './Settings'

const narrowScreen = '(max-width: 820px)'
const themeIcons = { light: Sun, dark: Moon, system: Monitor }
const previewPages: readonly Page[] = allPages.filter((page) => !isSettingsPage(page) || page === 'settingsAppearance')

type Props = {
  appearance: Appearance
  setAppearance: (appearance: Appearance) => void
  initialDraft: SettingsDraft
  save: (draft: SettingsDraft) => void
}

export function App({ appearance, setAppearance, initialDraft, save }: Props) {
  const { t, locale } = useLabels()
  const pageLabel = (page: Page) => t(page === 'settingsAppearance' ? 'settings' : page)
  const [page, setPage] = useState<Page>('overview')
  const [drawer, setDrawer] = useState(false)
  const [popover, setPopover] = useState<'apps' | 'hue' | null>(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<SettingsGroup>('appearance')
  const [draft, setDraft] = useState(initialDraft)
  const [saved, setSaved] = useState(false)
  const [rows, setRows] = useState(sampleDownloads)
  const [focusHue, setFocusHue] = useState(false)
  const sidebar = useRef<HTMLElement>(null)
  const drawerTrigger = useRef<HTMLButtonElement>(null)
  const content = useRef<HTMLElement>(null)
  const toolsRef = useRef<HTMLDivElement>(null)
  const appsAnchor = useRef<HTMLDivElement>(null)
  const hueAnchor = useRef<HTMLDivElement>(null)
  const lastNavFocus = useRef<HTMLElement | null>(null)
  const section = sections.find((entry) => entry.id === sectionFor(page)) ?? sections[0]
  const themeLabel = `${t('theme')} · ${t(modes.find((mode) => mode.value === appearance.theme)?.label ?? 'systemMode')}`
  const ThemeIcon = themeIcons[appearance.theme]
  const filteredPages = previewPages.filter((id) =>
    pageLabel(id).toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)),
  )

  function closeDrawer(restoreFocus: boolean) {
    setDrawer(false)
    if (restoreFocus) drawerTrigger.current?.focus()
  }

  useEffect(() => {
    if (!drawer) return
    requestAnimationFrame(() => {
      sidebar.current?.querySelector<HTMLElement>('[aria-current="page"], .side-link')?.focus()
    })
  }, [drawer])

  useEffect(() => {
    if (!popover) return
    const handlePointerDown = (event: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) {
        setPopover(null)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const anchor = popover === 'apps' ? appsAnchor.current : hueAnchor.current
        setPopover(null)
        requestAnimationFrame(() => {
          anchor?.querySelector<HTMLElement>('md-icon-button, button')?.focus()
        })
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [popover])

  useEffect(() => {
    const layout = matchMedia(narrowScreen)
    function rememberFocus(event: FocusEvent) {
      if (event.target instanceof HTMLElement && event.target !== document.body) lastNavFocus.current = event.target
    }
    function resize(event: MediaQueryListEvent) {
      const focused = document.activeElement === document.body ? lastNavFocus.current : document.activeElement
      setDrawer(false)
      if (event.matches && sidebar.current?.contains(focused)) drawerTrigger.current?.focus()
      if (!event.matches && focused === drawerTrigger.current) {
        sidebar.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
      }
    }
    document.addEventListener('focusin', rememberFocus)
    layout.addEventListener('change', resize)
    return () => {
      document.removeEventListener('focusin', rememberFocus)
      layout.removeEventListener('change', resize)
    }
  }, [])

  function go(target: Page, appearanceShortcut = false) {
    setPage(target)
    setDrawer(false)
    setPopover(null)
    setFocusHue(appearanceShortcut)
    if (appearanceShortcut) setGroup('appearance')
    if (page !== target) content.current?.scrollTo({ top: 0 })
    if (!appearanceShortcut)
      requestAnimationFrame(() => content.current?.querySelector('h1')?.focus({ preventScroll: true }))
  }

  function changeAppearance(value: Appearance) {
    setSaved(false)
    setAppearance(value)
  }

  function setHue(hue: number) {
    changeAppearance({ ...appearance, hue: normalizeHue(hue) })
  }

  function cycleTheme() {
    const order = ['light', 'dark', 'system'] as const
    const theme = order[(order.indexOf(appearance.theme) + 1) % order.length]
    changeAppearance({ ...appearance, theme })
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand-row">
          <button
            ref={drawerTrigger}
            type="button"
            className="drawer-trigger proto-icon-btn"
            aria-label={t('openNav')}
            aria-controls="preview-navigation"
            aria-expanded={drawer}
            onClick={() => {
              setPopover(null)
              if (drawer) closeDrawer(true)
              else setDrawer(true)
            }}
          >
            <MenuIcon size={18} />
          </button>
          <MdButton
            className="product"
            variant="text"
            icon={<img src={moviePilotIcon} alt="" />}
            aria-label={`MoviePilot · ${t('overview')}`}
            onClick={() => go('overview')}
          >
            MoviePilot
          </MdButton>
        </div>
        <nav className="top-sections" aria-label={t('navigation')}>
          {sections.map(({ id, pages }) => (
            <MdButton
              key={id}
              className="top-section"
              variant={section.id === id ? 'tonal' : 'text'}
              aria-current={section.id === id ? 'true' : undefined}
              onClick={() => go(pages[0])}
            >
              {t(id)}
            </MdButton>
          ))}
        </nav>
        <div className="top-tools" ref={toolsRef}>
          <div className="proto-popover-anchor" ref={appsAnchor}>
            <MdIconButton
              icon={<LayoutGrid size={18} />}
              aria-label={t('appLauncher')}
              aria-expanded={popover === 'apps'}
              title={t('appLauncher')}
              onClick={() => {
                const next = popover === 'apps' ? null : 'apps'
                setPopover(next)
                if (next) {
                  setQuery('')
                  setDrawer(false)
                }
              }}
            />
            {popover === 'apps' && (
              <MdCard variant="elevated" padding="sm" className="launcher proto-popover" aria-label={t('appLauncher')}>
                <MdTextField
                  type="search"
                  aria-label={t('findPage')}
                  placeholder={t('findPage')}
                  leadingIcon={<Search size={16} />}
                  value={query}
                  onValueChange={setQuery}
                />
                <div className="launcher-list">
                  {filteredPages.map((id) => {
                    const Icon = materialPageIcons[id]
                    return (
                      <MdButton key={id} variant="text" icon={<Icon size={16} />} onClick={() => go(id)}>
                        {pageLabel(id)}
                      </MdButton>
                    )
                  })}
                  {filteredPages.length === 0 && <p role="status">{t('noPages')}</p>}
                </div>
              </MdCard>
            )}
          </div>
          <div className="proto-popover-anchor" ref={hueAnchor}>
            <MdIconButton
              icon={<Palette size={18} />}
              aria-label={t('themeColorLabel')}
              aria-expanded={popover === 'hue'}
              title={t('themeColorLabel')}
              onClick={() => {
                const next = popover === 'hue' ? null : 'hue'
                setPopover(next)
                if (next) setDrawer(false)
              }}
            />
            {popover === 'hue' && (
              <MdCard
                variant="elevated"
                padding="sm"
                className="palette proto-popover"
                aria-label={t('themeColorLabel')}
              >
                <HuePicker
                  label={t('themeColorLabel')}
                  resetLabel={t('resetHue')}
                  value={appearance.hue}
                  onChange={setHue}
                />
                <MdButton variant="text" onClick={() => go('settingsAppearance', true)}>
                  {t('appearance')}
                </MdButton>
              </MdCard>
            )}
          </div>
          <MdIconButton
            icon={<ThemeIcon size={18} />}
            title={themeLabel}
            aria-label={themeLabel}
            onClick={cycleTheme}
          />
          <MdIconButton
            icon={<Bell size={18} />}
            title={t('notifications')}
            aria-label={t('notifications')}
            onClick={() => go('notifications')}
          />
        </div>
      </header>
      <div className="body">
        <aside
          ref={sidebar}
          className="sidebar"
          data-open={drawer}
          id="preview-navigation"
          onKeyDown={(event) => {
            if (drawer && event.key === 'Escape') closeDrawer(true)
          }}
          onBlur={(event) => {
            if (
              drawer &&
              !event.currentTarget.contains(event.relatedTarget) &&
              event.relatedTarget !== drawerTrigger.current
            )
              closeDrawer(false)
          }}
        >
          <nav aria-label={t(section.id)}>
            {section.pages
              .filter((id) => previewPages.includes(id))
              .map((id) => {
                const Icon = materialPageIcons[id]
                return (
                  <MdButton
                    key={id}
                    className="side-link"
                    variant={page === id ? 'tonal' : 'text'}
                    aria-current={page === id ? 'page' : undefined}
                    icon={<Icon size={16} />}
                    onClick={() => go(id)}
                  >
                    {pageLabel(id)}
                  </MdButton>
                )
              })}
          </nav>
          <span className="scope">{t('previewLabel')}</span>
        </aside>
        {drawer && <div className="scrim" aria-hidden="true" onPointerDown={() => closeDrawer(true)} />}
        <main ref={content} className="content">
          <div className="page" key={page}>
            {(page === 'overview' || page === 'discover') && (
              <Discovery
                overview={page === 'overview'}
                downloads={rows.filter((row) => row.state !== 'complete').length}
                onBrowse={() => go('discover')}
              />
            )}
            {page === 'downloads' && <Downloads rows={rows} setRows={setRows} />}
            {page === 'settingsAppearance' && (
              <Settings
                appearance={appearance}
                setAppearance={changeAppearance}
                draft={draft}
                setDraft={(value) => {
                  setDraft(value)
                  setSaved(false)
                }}
                group={group}
                setGroup={(value) => {
                  setFocusHue(false)
                  setGroup(value)
                }}
                focusHue={focusHue}
                saved={saved}
                save={() => {
                  save(draft)
                  setSaved(true)
                }}
              />
            )}
            {page !== 'overview' && page !== 'discover' && page !== 'downloads' && page !== 'settingsAppearance' && (
              <>
                <div className="page-heading">
                  <h1 tabIndex={-1}>{pageLabel(page)}</h1>
                </div>
                <p className="surface empty" role="status">
                  {t('sampleScope')}
                </p>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
