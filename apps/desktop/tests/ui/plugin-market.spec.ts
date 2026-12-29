import { expect, type Page, test } from '@playwright/test'
import { en, zhHans } from '@/shared/i18n'
import type { OnlinePluginEntry, PluginInfo, PluginMarketplaceSettingsState } from '../../src/shared/api/generated'
import type { CommandArgs, CommandPayload } from './fixtures'
import { navigate } from './navigate'

async function fixture(page: Page, language: 'en' | 'zh-Hans') {
  await page.addInitScript(initializePluginMarketFixture, language)
}

for (const language of ['en', 'zh-Hans'] as const) {
  const theme = language === 'en' ? 'light' : 'dark'
  test(`browse, filter, configure repos, and install marketplace plugins in ${language} (${theme})`, async ({
    page,
  }) => {
    const c = language === 'en' ? en : zhHans
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.text().includes('[intlify]')) errors.push(message.text())
    })

    await fixture(page, language)
    await page.goto('/')
    await navigate(page, c.plugins)

    await page.getByRole('tab', { name: c.pluginTabMarket, exact: true }).click()

    const indexerCard = page
      .locator('.plugin-market-card')
      .filter({ has: page.getByRole('heading', { name: 'Indexer Helper', exact: true }) })
    const notifierCard = page
      .locator('.plugin-market-card')
      .filter({ has: page.getByRole('heading', { name: 'Media Notifier', exact: true }) })

    await expect(indexerCard).toBeVisible()
    await expect(notifierCard).toBeVisible()
    await expect(notifierCard).toContainText(c.pluginMarketUpdateAvailable)

    await page.screenshot({
      path: `test-results/ui/plugin-market-${language}.png`,
      animations: 'disabled',
    })

    // Filter by search and label.
    const searchBox = page.getByRole('textbox', { name: c.pluginMarketSearchLabel, exact: true })
    await searchBox.fill('Indexer')
    await expect(indexerCard).toBeVisible()
    await expect(notifierCard).toHaveCount(0)
    await searchBox.fill('')

    await page.getByRole('combobox', { name: c.pluginMarketLabelFilter, exact: true }).selectOption('Notification')
    await expect(notifierCard).toBeVisible()
    await expect(indexerCard).toHaveCount(0)
    await page.getByRole('combobox', { name: c.pluginMarketLabelFilter, exact: true }).selectOption('__all__')

    // View version history dialog.
    await indexerCard.getByRole('button', { name: c.pluginMarketHistory, exact: true }).click()
    const historyDialog = page.getByRole('dialog', {
      name: c.pluginMarketHistoryTitle.replace('{name}', 'Indexer Helper'),
      exact: true,
    })
    await expect(historyDialog).toContainText('v1.2.0')
    await expect(historyDialog).toContainText('Initial release')
    await historyDialog.getByRole('button', { name: c.close, exact: true }).last().click()

    // Open Manage Repositories dialog and save an additional repository + GitHub proxy.
    await page.getByRole('button', { name: c.pluginMarketManageRepos, exact: true }).click()
    const repoDialog = page.getByRole('dialog', { name: c.pluginMarketRepoTitle, exact: true })
    await expect(repoDialog).toBeVisible()
    await repoDialog
      .getByRole('textbox', { name: c.pluginMarketRepoUrl, exact: true })
      .fill('https://github.com/example/Custom-Plugins')
    await repoDialog.getByRole('button', { name: c.pluginMarketRepoAdd, exact: true }).click()
    await repoDialog
      .getByRole('textbox', { name: c.pluginMarketGithubProxy, exact: true })
      .fill('https://ghproxy.example.com')
    await page.screenshot({
      path: `test-results/ui/plugin-market-repos-${language}.png`,
      animations: 'disabled',
    })
    await repoDialog.getByRole('button', { name: c.save, exact: true }).click()

    await expect.poll(() => page.evaluate(() => window.pluginMarketFixture.savedSettings.length)).toBe(1)
    const saved = await page.evaluate(() => window.pluginMarketFixture.savedSettings[0])
    expect(saved.repos).toContain('https://github.com/example/Custom-Plugins')
    expect(saved.github_proxy).toBe('https://ghproxy.example.com')

    // Install marketplace plugin and verify requirements notice + status transition.
    await indexerCard.getByRole('button', { name: c.pluginMarketInstall, exact: true }).click()
    await expect(page.getByText('httpx, beautifulsoup4')).toBeVisible()
    await expect(indexerCard).toContainText(c.pluginMarketInstalled)

    // Verify installed plugin appears in the Installed tab ready to configure & enable.
    await page.getByRole('tab', { name: c.pluginTabInstalled, exact: true }).click()
    const installedCard = page
      .locator('.plugin-card')
      .filter({ has: page.getByRole('heading', { name: 'Indexer Helper', exact: true }) })
    await expect(installedCard).toBeVisible()
    await expect(installedCard).toContainText(c.pluginDisabled)

    expect(errors).toEqual([])
  })
}

declare global {
  interface Window {
    pluginMarketFixture: ReturnType<typeof initializePluginMarketFixture>
  }
}

function initializePluginMarketFixture(language: 'en' | 'zh-Hans') {
  Object.defineProperty(window, 'isTauri', { value: true })
  const appearance = { language, theme: language === 'en' ? 'light' : 'dark', hue: 250 }
  localStorage.setItem('moviepilot.appearance.v1', JSON.stringify(appearance))
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
  const defaultRepos = ['https://github.com/jxxghp/MoviePilot-Plugins']

  const state = {
    settings: {
      repos: [...defaultRepos],
      statistic_url: null,
      github_proxy: null,
      default_repos: [...defaultRepos],
    } as PluginMarketplaceSettingsState,
    savedSettings: [] as CommandArgs<'save_plugin_marketplace_settings'>[],
    installed: [
      {
        id: 'MediaNotifier',
        manifest: {
          id: 'MediaNotifier',
          name: 'Media Notifier',
          version: '1.0.0',
          sdk_version: 2,
          runtime: { kind: 'python', python: '>=3.10', entrypoint: 'MediaNotifier' },
          metadata: {
            author: 'Alice',
            description: 'Sends media notifications.',
          },
          wasm: '',
          executable: '',
          capabilities: [],
          configuration: [],
          events: [],
        },
        enabled: true,
        revision: 'rev-notifier-1',
        size_bytes: 2048,
      },
    ] as PluginInfo[],
    catalog: [
      {
        id: 'IndexerHelper',
        name: 'Indexer Helper',
        version: '1.2.0',
        description: 'Improves indexer matching and filtering.',
        author: 'Bob',
        icon: '',
        labels: ['Indexer', 'Search'],
        repo: 'jxxghp/MoviePilot-Plugins',
        repo_url: 'https://github.com/jxxghp/MoviePilot-Plugins',
        download_count: 420,
        rating: 4.8,
        rating_count: 15,
        installed: false,
        installed_version: null,
        has_update: false,
        level: 1,
        v2: true,
        release: true,
        history: {
          '1.0.0': 'Initial release',
          '1.2.0': 'Added custom filter support',
        },
        author_url: 'https://github.com/example',
        package_url: null,
      },
      {
        id: 'MediaNotifier',
        name: 'Media Notifier',
        version: '1.1.0',
        description: 'Sends media notifications.',
        author: 'Alice',
        icon: '',
        labels: ['Notification'],
        repo: 'jxxghp/MoviePilot-Plugins',
        repo_url: 'https://github.com/jxxghp/MoviePilot-Plugins',
        download_count: 900,
        rating: 4.9,
        rating_count: 32,
        installed: true,
        installed_version: '1.0.0',
        has_update: true,
        level: 1,
        v2: true,
        release: true,
        history: {
          '1.0.0': 'Initial release',
          '1.1.0': 'Added batch delivery',
        },
        author_url: null,
        package_url: null,
      },
    ] as OnlinePluginEntry[],
  }

  Object.assign(window, { pluginMarketFixture: state })
  Object.defineProperty(window, '__TAURI_INTERNALS__', {
    value: {
      transformCallback: () => 1,
      invoke: async (command: string, payload: CommandPayload) => {
        if (command === 'get_client_appearance') return appearance
        if (command === 'set_client_appearance') return null
        if (command === 'server_selection') {
          const bridge = Reflect.get(window, '__TAURI_INTERNALS__')
          const settings = await bridge.invoke('execute', { command: { type: 'get_settings' } })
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
              prowlarr_url: '',
              qbittorrent_url: '',
              qbittorrent_username: '',
              library_path: '',
              path_mappings: [],
              language,
              theme: language === 'en' ? 'light' : 'dark',
              media_server_url: '',
              media_server_kind: 'jellyfin',
            }
          case 'secret_status':
            return {}
          case 'dashboard':
            return { subscriptions: 0, library_items: 0, active_jobs: 0, recent_jobs: [] }
          case 'plugin_event_history':
            return { items: [], page: 1, pages: 1, total: 0 }
          case 'plugin_catalog':
            return copy(state.installed)
          case 'plugin_folders':
            return []
          case 'plugin_instances':
            return []
          case 'plugin_log_level':
            return 'info'
          case 'plugin_marketplace_settings':
            return copy(state.settings)
          case 'save_plugin_marketplace_settings': {
            state.savedSettings.push(copy(args))
            state.settings = {
              ...state.settings,
              repos: [...args.repos],
              github_proxy: args.github_proxy ?? null,
              statistic_url: args.statistic_url ?? null,
            }
            return copy(state.settings)
          }
          case 'online_plugins': {
            const repoFilter = args.repo_url?.trim() || ''
            const plugins = state.catalog.filter((entry) => !repoFilter || entry.repo_url === repoFilter)
            return { plugins: copy(plugins), errors: [] }
          }
          case 'install_marketplace_plugin': {
            const entry = state.catalog.find((item) => item.id === args.plugin_id)
            if (!entry) throw new Error('Plugin not found')
            const plugin: PluginInfo = {
              id: entry.id,
              manifest: {
                id: entry.id,
                name: entry.name,
                version: entry.version,
                sdk_version: 2,
                runtime: { kind: 'python', python: '>=3.10', entrypoint: entry.id },
                metadata: {
                  author: entry.author,
                  description: entry.description,
                },
                wasm: '',
                executable: '',
                capabilities: [],
                configuration: [],
                events: [],
                contributions: { form: true },
              },
              enabled: false,
              revision: `rev-${entry.id}-${entry.version}`,
              size_bytes: 4096,
            }
            const existingIdx = state.installed.findIndex((p) => p.id === entry.id)
            if (existingIdx >= 0) state.installed[existingIdx] = plugin
            else state.installed.push(plugin)
            entry.installed = true
            entry.installed_version = entry.version
            entry.has_update = false
            return {
              plugin: copy(plugin),
              repo_url: entry.repo_url,
              synthesized_manifest: true,
              requirements: entry.id === 'IndexerHelper' ? ['httpx', 'beautifulsoup4'] : [],
              upgraded: existingIdx >= 0,
            }
          }
          default:
            return []
        }
      },
    },
  })
}
