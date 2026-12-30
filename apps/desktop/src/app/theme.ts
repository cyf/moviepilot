import { Hct, hexFromArgb, MaterialDynamicColors, SchemeTonalSpot } from '@material/material-color-utilities'
import { useSyncExternalStore } from 'react'
import { type Appearance, defaultHue, normalizeAppearance, normalizeHue, type Theme } from '@/shared/appearance'

const darkPreference = '(prefers-color-scheme: dark)'

function watchSystemTheme(notify: () => void) {
  const query = matchMedia(darkPreference)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function systemDark() {
  return typeof matchMedia === 'function' ? matchMedia(darkPreference).matches : false
}

export function isDarkMode(theme: Theme): boolean {
  return theme === 'dark' || (theme === 'system' && systemDark())
}

export function useDarkMode(theme: Theme) {
  const prefersDark = useSyncExternalStore(watchSystemTheme, systemDark)
  return theme === 'dark' || (theme === 'system' && prefersDark)
}

const dynamicColors = new MaterialDynamicColors()

const tokenColorGetters = {
  '--md-sys-color-primary': () => dynamicColors.primary(),
  '--md-sys-color-on-primary': () => dynamicColors.onPrimary(),
  '--md-sys-color-primary-container': () => dynamicColors.primaryContainer(),
  '--md-sys-color-on-primary-container': () => dynamicColors.onPrimaryContainer(),
  '--md-sys-color-secondary': () => dynamicColors.secondary(),
  '--md-sys-color-on-secondary': () => dynamicColors.onSecondary(),
  '--md-sys-color-secondary-container': () => dynamicColors.secondaryContainer(),
  '--md-sys-color-on-secondary-container': () => dynamicColors.onSecondaryContainer(),
  '--md-sys-color-tertiary': () => dynamicColors.tertiary(),
  '--md-sys-color-on-tertiary': () => dynamicColors.onTertiary(),
  '--md-sys-color-tertiary-container': () => dynamicColors.tertiaryContainer(),
  '--md-sys-color-on-tertiary-container': () => dynamicColors.onTertiaryContainer(),
  '--md-sys-color-surface': () => dynamicColors.surface(),
  '--md-sys-color-surface-dim': () => dynamicColors.surfaceDim(),
  '--md-sys-color-surface-bright': () => dynamicColors.surfaceBright(),
  '--md-sys-color-surface-container-lowest': () => dynamicColors.surfaceContainerLowest(),
  '--md-sys-color-surface-container-low': () => dynamicColors.surfaceContainerLow(),
  '--md-sys-color-surface-container': () => dynamicColors.surfaceContainer(),
  '--md-sys-color-surface-container-high': () => dynamicColors.surfaceContainerHigh(),
  '--md-sys-color-surface-container-highest': () => dynamicColors.surfaceContainerHighest(),
  '--md-sys-color-on-surface': () => dynamicColors.onSurface(),
  '--md-sys-color-on-surface-variant': () => dynamicColors.onSurfaceVariant(),
  '--md-sys-color-outline': () => dynamicColors.outline(),
  '--md-sys-color-outline-variant': () => dynamicColors.outlineVariant(),
  '--md-sys-color-error': () => dynamicColors.error(),
  '--md-sys-color-on-error': () => dynamicColors.onError(),
  '--md-sys-color-error-container': () => dynamicColors.errorContainer(),
  '--md-sys-color-on-error-container': () => dynamicColors.onErrorContainer(),
  '--md-sys-color-inverse-surface': () => dynamicColors.inverseSurface(),
  '--md-sys-color-inverse-on-surface': () => dynamicColors.inverseOnSurface(),
  '--md-sys-color-inverse-primary': () => dynamicColors.inversePrimary(),
  '--md-sys-color-scrim': () => dynamicColors.scrim(),
  '--md-sys-color-shadow': () => dynamicColors.shadow(),
} as const

export type MaterialTokenName = keyof typeof tokenColorGetters

const typeFamily = 'Roboto, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'

export function generateMaterialTokens(hue: number, dark: boolean): Record<string, string> {
  const safeHue = Number.isFinite(hue) ? ((hue % 360) + 360) % 360 : 250
  const source = Hct.from(safeHue, 64, 50)
  const scheme = new SchemeTonalSpot(source, dark, 0)
  const tokens: Record<string, string> = {
    '--md-ref-typeface-brand': typeFamily,
    '--md-ref-typeface-plain': typeFamily,
  }
  for (const [cssVar, getColor] of Object.entries(tokenColorGetters)) {
    tokens[cssVar] = hexFromArgb(getColor().getArgb(scheme))
  }
  if (dark) {
    tokens['--mp-success'] = '#86d991'
    tokens['--mp-on-success'] = '#003913'
    tokens['--mp-success-container'] = '#00531f'
    tokens['--mp-on-success-container'] = '#a2f6ab'
    tokens['--mp-warning'] = '#f5be48'
    tokens['--mp-on-warning'] = '#422c00'
    tokens['--mp-warning-container'] = '#5f4100'
    tokens['--mp-on-warning-container'] = '#ffdea3'
    tokens['--mp-info'] = tokens['--md-sys-color-primary']
    tokens['--mp-on-info'] = tokens['--md-sys-color-on-primary']
    tokens['--mp-info-container'] = tokens['--md-sys-color-primary-container']
    tokens['--mp-on-info-container'] = tokens['--md-sys-color-on-primary-container']
  } else {
    tokens['--mp-success'] = '#1b6d32'
    tokens['--mp-on-success'] = '#ffffff'
    tokens['--mp-success-container'] = '#a2f6ab'
    tokens['--mp-on-success-container'] = '#002109'
    tokens['--mp-warning'] = '#7d5700'
    tokens['--mp-on-warning'] = '#ffffff'
    tokens['--mp-warning-container'] = '#ffdea3'
    tokens['--mp-on-warning-container'] = '#271900'
    tokens['--mp-info'] = tokens['--md-sys-color-primary']
    tokens['--mp-on-info'] = tokens['--md-sys-color-on-primary']
    tokens['--mp-info-container'] = tokens['--md-sys-color-primary-container']
    tokens['--mp-on-info-container'] = tokens['--md-sys-color-on-primary-container']
  }
  return tokens
}

export function applyMaterialTheme(hue: number, dark: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const tokens = generateMaterialTokens(hue, dark)
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(name, value)
  }
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.dataset.resolvedTheme = dark ? 'dark' : 'light'
}

let activeTheme: Theme = 'system'
let activeHue: number = defaultHue
let systemListenerAttached = false

function attachSystemThemeListener() {
  if (systemListenerAttached || typeof window === 'undefined' || typeof matchMedia !== 'function') return
  systemListenerAttached = true
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (activeTheme === 'system') {
      applyMaterialTheme(activeHue, isDarkMode('system'))
    }
  })
}

export function applyAppearance(value: Appearance): void {
  const normalized = normalizeAppearance(value)
  activeTheme = normalized.theme
  activeHue = normalized.hue
  attachSystemThemeListener()
  document.documentElement.dataset.theme = normalized.theme
  document.documentElement.lang = normalized.language
  document.documentElement.style.setProperty('--hue', String(normalized.hue))
  applyMaterialTheme(normalized.hue, isDarkMode(normalized.theme))
}

export function applyHue(hue: number): void {
  const normalized = normalizeHue(hue)
  activeHue = normalized
  document.documentElement.style.setProperty('--hue', String(normalized))
  applyMaterialTheme(normalized, isDarkMode(activeTheme))
}
