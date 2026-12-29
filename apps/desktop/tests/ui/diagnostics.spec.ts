import { expect, type Page, test } from '@playwright/test'
import { en, zhHans } from '@/shared/i18n'
import type { CommandPayload } from './fixtures'
import { navigate } from './navigate'

function initializeDiagnostics({ language, theme }: { language: 'en' | 'zh-Hans'; theme: 'light' | 'dark' }) {
  localStorage.setItem('moviepilot.appearance.v1', JSON.stringify({ language, theme, hue: 250 }))
  Object.defineProperty(window, 'isTauri', { value: true })
  const logEntries = [
    {
      line: 3,
      timestamp: '2026-12-29T10:12:04Z',
      level: 'ERROR',
      target: 'moviepilot_core::downloads',
      message: 'Failed to reach qBittorrent RPC endpoint',
      raw: '2026-12-29T10:12:04Z ERROR moviepilot_core::downloads: Failed to reach qBittorrent RPC endpoint',
    },
    {
      line: 2,
      timestamp: '2026-12-29T10:11:30Z',
      level: 'WARN',
      target: 'moviepilot_core::sites',
      message: 'Site probe rate limited, retrying shortly',
      raw: '2026-12-29T10:11:30Z WARN moviepilot_core::sites: Site probe rate limited, retrying shortly',
    },
    {
      line: 1,
      timestamp: '2026-12-29T10:10:00Z',
      level: 'INFO',
      target: 'moviepilot_core::service',
      message: 'Daemon scheduler started',
      raw: '2026-12-29T10:10:00Z INFO moviepilot_core::service: Daemon scheduler started',
    },
  ]

  const triggeredJobs: string[] = []
  ;(window as unknown as { __triggeredJobs: string[] }).__triggeredJobs = triggeredJobs

  Object.defineProperty(window, '__TAURI_INTERNALS__', {
    value: {
      transformCallback: () => 1,
      invoke: async (command: string, payload: CommandPayload) => {
        if (command === 'get_client_appearance') {
          return { language, theme, hue: 250 }
        }
        if (command === 'set_client_appearance') {
          return null
        }
        if (command === 'server_selection') {
          const settings = {
            tmdb_url: 'https://api.themoviedb.org/3',
            prowlarr_url: 'http://localhost:9696',
            qbittorrent_url: '',
            qbittorrent_username: '',
            library_path: '',
            path_mappings: [],
            language,
            theme,
            hue: 250,
            media_server_url: '',
            media_server_kind: 'jellyfin',
          }
          return {
            target: 'local',
            endpoint: null,
            session: { target: 'local', endpoint: null, generation: 1, settings },
          }
        }
        if (command === 'plugin:event|listen') return 1
        if (command === 'plugin:event|unlisten') return
        const { type, args } = payload.command
        switch (type) {
          case 'get_settings':
            return {
              tmdb_url: 'https://api.themoviedb.org/3',
              prowlarr_url: 'http://localhost:9696',
              qbittorrent_url: '',
              qbittorrent_username: '',
              library_path: '',
              path_mappings: [],
              language,
              theme,
              hue: 250,
              media_server_url: '',
              media_server_kind: 'jellyfin',
            }
          case 'secret_status':
            return {}
          case 'dashboard':
            return { subscriptions: 0, library_items: 0, active_jobs: 1, recent_jobs: [] }
          case 'system_logs': {
            const level = args?.level ? String(args.level).toUpperCase() : null
            const query = args?.query ? String(args.query).toLowerCase() : null
            const filtered = logEntries.filter((entry) => {
              if (level && entry.level !== level) return false
              if (query && !entry.raw.toLowerCase().includes(query)) return false
              return true
            })
            return {
              files: [{ name: 'daemon.2026-12-29.log', size_bytes: 2048, modified_at: '2026-12-29T10:12:04Z' }],
              selected_file: 'daemon.2026-12-29.log',
              entries: filtered,
              total_matching: filtered.length,
              truncated: false,
            }
          }
          case 'export_system_logs':
            return {
              filename: 'daemon.2026-12-29.log',
              content: logEntries.map((entry) => entry.raw).join('\n'),
              line_count: logEntries.length,
            }
          case 'network_targets':
            return [
              { id: 'tmdb_api', name: 'TMDB API', provider: 'tmdb', address: 'https://api.themoviedb.org' },
              { id: 'prowlarr', name: 'Prowlarr', provider: 'prowlarr', address: 'http://localhost:9696' },
            ]
          case 'run_network_test': {
            const targetId = String(args?.target_id ?? '')
            if (targetId === 'tmdb_api') {
              return {
                target_id: 'tmdb_api',
                name: 'TMDB API',
                address: 'https://api.themoviedb.org',
                ok: true,
                latency_ms: 42,
                error: null,
                checked_at: '2026-12-29T10:12:10Z',
              }
            }
            return {
              target_id: 'prowlarr',
              name: 'Prowlarr',
              address: 'http://localhost:9696',
              ok: false,
              latency_ms: 15,
              error: 'Connection refused',
              checked_at: '2026-12-29T10:12:10Z',
            }
          }
          case 'diagnostic_modules':
            return [
              {
                id: 'TheMovieDbModule',
                name: 'TheMovieDb',
                category: 'mediarecognize',
                subtype: 'TMDB',
                enabled: true,
                active: true,
                can_test: true,
              },
              {
                id: 'QbittorrentModule',
                name: 'qBittorrent',
                category: 'downloader',
                subtype: 'Qbittorrent',
                enabled: true,
                active: false,
                can_test: true,
              },
            ]
          case 'test_diagnostic_module':
            return {
              id: String(args?.id ?? ''),
              ok: true,
              latency_ms: 28,
              message: null,
              checked_at: '2026-12-29T10:12:15Z',
            }
          case 'diagnostics_service_status':
            return {
              system: {
                hostname: 'media-box',
                operating_system: 'Windows 11',
                version: '0.0.1-beta.4',
                runtime_seconds: 3725,
                daemon_memory: 96 * 1024 * 1024,
                total_memory: 16 * 1024 * 1024 * 1024,
                available_memory: 8 * 1024 * 1024 * 1024,
              },
              active_jobs: 1,
              recent_jobs: [
                {
                  id: 'job-1',
                  kind: 'database_backup',
                  title: 'Database Backup',
                  state: 'completed',
                  detail: 'Saved 1.2 MB snapshot',
                  created_at: '2026-12-29T09:00:00Z',
                },
              ],
              scheduler_jobs: [
                {
                  id: 'database_backup',
                  name: 'Database Backup',
                  kind: 'service',
                  status: 'idle',
                  last_run_at: '2026-12-29T09:00:00Z',
                  next_run_at: '2026-12-30T03:00:00Z',
                  detail: null,
                  can_trigger: true,
                },
                {
                  id: 'wf-1',
                  name: 'Nightly Library Sync',
                  kind: 'workflow',
                  status: 'running',
                  last_run_at: '2026-12-29T10:00:00Z',
                  next_run_at: '2026-12-29T22:00:00Z',
                  detail: null,
                  can_trigger: true,
                },
              ],
            }
          case 'run_scheduled_job':
            triggeredJobs.push(String(args?.id ?? ''))
            return {
              id: String(args?.id ?? ''),
              triggered: true,
              job_id: 'job-2',
              message: null,
            }
          default:
            return []
        }
      },
    },
  })
}

async function openDiagnostics(page: Page, language: 'en' | 'zh-Hans', theme: 'light' | 'dark') {
  await page.addInitScript(initializeDiagnostics, { language, theme })
  await page.goto('/')
  const c = language === 'en' ? en : zhHans
  await navigate(page, c.diagnostics)
  await expect(page.getByRole('heading', { name: c.diagnostics, exact: true })).toBeVisible()
  return c
}

for (const { language, theme } of [
  { language: 'en', theme: 'light' },
  { language: 'zh-Hans', theme: 'dark' },
] as const) {
  test(`diagnostics views work across all tabs in ${language} (${theme})`, async ({ page }) => {
    const c = await openDiagnostics(page, language, theme)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)

    // 1. System Logs tab
    const logsSection = page.getByTestId('diagnostics-logs')
    await expect(logsSection).toBeVisible()
    await expect(logsSection.getByText('Daemon scheduler started')).toBeVisible()
    await page.screenshot({
      path: `test-results/ui/diagnostics-logs-${language}-${theme}.png`,
      animations: 'disabled',
    })

    await logsSection.getByRole('searchbox', { name: c.diagnosticsLogSearch }).fill('qBittorrent')
    await expect(logsSection.getByText('Failed to reach qBittorrent RPC endpoint')).toBeVisible()
    await expect(logsSection.getByText('Daemon scheduler started')).toHaveCount(0)

    const downloadPromise = page.waitForEvent('download')
    await logsSection.getByRole('button', { name: c.diagnosticsLogExport }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('daemon.2026-12-29.log')

    // 2. Network Test tab
    await page.getByRole('tab', { name: c.diagnosticsTabNetTest }).click()
    const netSection = page.getByTestId('diagnostics-nettest')
    await expect(netSection.getByText('TMDB API')).toBeVisible()
    await netSection.getByRole('button', { name: c.diagnosticsNetTestRunAll }).click()
    await expect(netSection.getByText(c.diagnosticsNetTestOk, { exact: true })).toBeVisible()
    await expect(netSection.getByText(c.diagnosticsNetTestFail, { exact: true })).toBeVisible()
    await page.screenshot({
      path: `test-results/ui/diagnostics-nettest-${language}-${theme}.png`,
      animations: 'disabled',
    })

    // 3. Module Health tab
    await page.getByRole('tab', { name: c.diagnosticsTabModules }).click()
    const modulesSection = page.getByTestId('diagnostics-modules')
    await expect(modulesSection.getByText('TheMovieDb')).toBeVisible()
    await modulesSection.getByRole('button', { name: c.diagnosticsModuleTestAll }).click()
    await expect(modulesSection.getByText(c.diagnosticsModuleHealthy)).toBeVisible()

    // 4. Service & Scheduler tab
    await page.getByRole('tab', { name: c.diagnosticsTabService }).click()
    const serviceSection = page.getByTestId('diagnostics-service')
    await expect(serviceSection.getByText('media-box')).toBeVisible()
    await expect(serviceSection.getByText('Nightly Library Sync')).toBeVisible()
    await serviceSection.getByRole('button', { name: c.diagnosticsSchedulerTrigger }).first().click()
    await expect(serviceSection.getByRole('status')).toBeVisible()
    await page.screenshot({
      path: `test-results/ui/diagnostics-service-${language}-${theme}.png`,
      animations: 'disabled',
    })
  })
}
