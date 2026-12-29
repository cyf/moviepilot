import { invoke, isTauri } from '@tauri-apps/api/core'

export const supportedLocales = ['en', 'zh-Hans'] as const
export const supportedThemes = ['system', 'light', 'dark'] as const
export type Locale = (typeof supportedLocales)[number]
export type Theme = (typeof supportedThemes)[number]
export type Appearance = { language: Locale; theme: Theme; hue: number }

export const defaultHue = 250
export const minHue = 0
export const maxHue = 360

const cacheKey = 'moviepilot.appearance.v1'

export function normalizeHue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultHue
  return Math.min(maxHue, Math.max(minHue, Math.round(value)))
}

export function normalizeAppearance(value: { language?: unknown; theme?: unknown; hue?: unknown }): Appearance {
  return {
    language: value.language === 'zh-Hans' || value.language === 'zh' ? 'zh-Hans' : 'en',
    theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system',
    hue: normalizeHue(value.hue),
  }
}

export function readAppearance(): Appearance {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null')
    if (value && typeof value === 'object') return normalizeAppearance(value)
  } catch {
    /* Storage can be unavailable; startup must still work. */
  }
  return normalizeAppearance({})
}

export function rememberAppearance(value: Appearance): void {
  try {
    localStorage.setItem(cacheKey, JSON.stringify(normalizeAppearance(value)))
  } catch {
    /* Storage can be unavailable; in-memory appearance still applies. */
  }
}

export async function syncClientAppearance(value: Appearance): Promise<void> {
  const normalized = normalizeAppearance(value)
  rememberAppearance(normalized)
  if (!isTauri()) return
  try {
    await invoke('set_client_appearance', { appearance: normalized })
  } catch {
    /* Native sync is optional; client-local storage remains authoritative. */
  }
}

export async function loadClientAppearance(): Promise<Appearance> {
  const local = readAppearance()
  if (!isTauri()) return local
  try {
    const remote = await invoke<{ language?: unknown; theme?: unknown; hue?: unknown } | null>('get_client_appearance')
    if (remote && typeof remote === 'object') {
      const normalized = normalizeAppearance(remote)
      rememberAppearance(normalized)
      return normalized
    }
  } catch {
    /* Native sync is optional; client-local storage remains authoritative. */
  }
  return local
}

let transitionTimer: number | undefined

export function animateThemeChange<T>(apply: () => T): T {
  const root = document.documentElement
  window.clearTimeout(transitionTimer)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.classList.remove('theme-transition')
    return apply()
  }
  root.classList.add('theme-transition')
  try {
    return apply()
  } finally {
    transitionTimer = window.setTimeout(() => root.classList.remove('theme-transition'), 220)
  }
}
