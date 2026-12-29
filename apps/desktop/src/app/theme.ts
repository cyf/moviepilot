import { type BrandVariants, createDarkTheme, createLightTheme } from '@fluentui/react-components'
import { Hct, hexFromArgb, MaterialDynamicColors, SchemeTonalSpot } from '@material/material-color-utilities'
import { useSyncExternalStore } from 'react'
import type { Theme } from '@/shared/appearance'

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
  const source = Hct.from(safeHue, 48, 50)
  const scheme = new SchemeTonalSpot(source, dark, 0)
  const tokens: Record<string, string> = {
    '--md-ref-typeface-brand': typeFamily,
    '--md-ref-typeface-plain': typeFamily,
  }
  for (const [cssVar, getColor] of Object.entries(tokenColorGetters)) {
    tokens[cssVar] = hexFromArgb(getColor().getArgb(scheme))
  }
  // Semantic status tokens harmonized with light/dark mode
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

// Temporary compatibility export while Stage 1 shell/views transition to Material 3.
const ramp = {
  10: [0.13, 0.025],
  20: [0.18, 0.045],
  30: [0.23, 0.065],
  40: [0.28, 0.08],
  50: [0.33, 0.1],
  60: [0.38, 0.12],
  70: [0.43, 0.145],
  80: [0.48, 0.155],
  90: [0.55, 0.16],
  100: [0.62, 0.15],
  110: [0.69, 0.13],
  120: [0.75, 0.105],
  130: [0.81, 0.075],
  140: [0.87, 0.055],
  150: [0.92, 0.035],
  160: [0.97, 0.015],
} satisfies Record<keyof BrandVariants, readonly [number, number]>

export function moviePilotTheme(hue: number, dark: boolean) {
  const brand = Object.fromEntries(
    Object.entries(ramp).map(([step, [lightness, chroma]]) => [step, `oklch(${lightness} ${chroma} ${hue})`]),
  ) as BrandVariants
  const theme = dark ? createDarkTheme(brand) : createLightTheme(brand)
  return {
    ...theme,
    fontFamilyBase: typeFamily,
    colorNeutralBackground1: dark ? `oklch(0.284 0.004 ${hue})` : theme.colorNeutralBackground1,
    colorNeutralBackground2: dark ? `oklch(0.247 0.004 ${hue})` : `oklch(0.982 0.004 ${hue})`,
  }
}
