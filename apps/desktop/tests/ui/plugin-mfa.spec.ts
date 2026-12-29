import { expect, test } from '@playwright/test'
import { en, zhHans } from '@/shared/i18n'
import type {
  AccountMfaStatus,
  PluginFolderInfo,
  PluginInfo,
  PluginInstanceSummary,
  PluginLogLevelChoice,
} from '../../src/shared/api/generated'
import type { CommandPayload } from './fixtures'
import { navigate } from './navigate'

function initializePluginMfaFixture({ language, theme }: { language: 'en' | 'zh-Hans'; theme: 'light' | 'dark' }) {
  Object.defineProperty(window, 'isTauri', { value: true })
  const appearance = { language, theme, hue: 250 }
  localStorage.setItem('moviepilot.appearance.v1', JSON.stringify(appearance))

  const plugins: PluginInfo[] = [
    {
      id: 'echo',
      manifest: {
        id: 'echo',
        name: 'Echo plugin',
        version: '1.0.0',
        sdk_version: '1',
        executable: 'echo.wasm',
        capabilities: ['example.echo'],
        events: [],
        permissions: [],
        configuration: [],
        metadata: {
          description: 'Echoes JSON payloads.',
          author: 'MoviePilot',
          license: 'MIT',
          homepage: null,
        },
        runtime: null,
        contributions: null,
      },
      enabled: true,
      revision: 'rev-1',
      error_code: null,
    },
  ]
  const folders: PluginFolderInfo[] = []
  const instances: PluginInstanceSummary[] = []
  const logLevels: Record<string, PluginLogLevelChoice> = { echo: 'info' }
  const mfaState: AccountMfaStatus = {
    enabled: false,
    pending: false,
    recovery_codes_remaining: 0,
  }

  Object.defineProperty(window, '__TAURI_INTERNALS__', {
    value: {
      transformCallback: () => 1,
      invoke: async (command: string, payload: CommandPayload) => {
        if (command === 'get_client_appearance') return appearance
        if (command === 'set_client_appearance') {
          Object.assign(appearance, Reflect.get(payload, 'appearance'))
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
          case 'dashboard':
            return {
              counts: { subscriptions: 0, downloads: 0, library: 0, jobs: 0 },
              jobs: [],
              notifications: [],
            }
          case 'notifications':
          case 'jobs':
          case 'plugin_sidebar_entries':
            return []
          case 'secret_status':
            return {}
          case 'plugin_event_history':
            return { items: [], total: 0, page: 1, pages: 1 }
          case 'database_backup_state':
            return {
              policy: {
                enabled: false,
                on_upgrade: true,
                cron: '0 3 * * *',
                retention_days: 30,
                max_count: 30,
                directory: null,
              },
              revision: 'backup-rev-1',
              directory: 'C:\\Backups',
              next_run: null,
              last_job: null,
              last_result: null,
              error_code: null,
            }
          case 'database_backups':
            return { items: [], total: 0, page: 1, pages: 1 }
          case 'plugin_catalog':
            return plugins.map((item) => ({ ...item }))
          case 'plugin_folders':
            return folders.map((item) => ({ ...item, plugins: [...item.plugins] }))
          case 'create_plugin_folder': {
            const created: PluginFolderInfo = { name: args.name, plugins: [] }
            folders.push(created)
            folders.sort((a, b) => a.name.localeCompare(b.name))
            return created
          }
          case 'rename_plugin_folder': {
            const target = folders.find((item) => item.name === args.name)
            if (!target) throw { code: 'not_found', message: 'Folder was not found.' }
            target.name = args.new_name
            folders.sort((a, b) => a.name.localeCompare(b.name))
            return { ...target, plugins: [...target.plugins] }
          }
          case 'delete_plugin_folder': {
            const idx = folders.findIndex((item) => item.name === args.name)
            if (idx >= 0) folders.splice(idx, 1)
            return null
          }
          case 'assign_plugin_folder': {
            for (const folder of folders) {
              folder.plugins = folder.plugins.filter((id) => id !== args.plugin_id)
            }
            if (args.folder) {
              const target = folders.find((item) => item.name === args.folder)
              if (target) target.plugins.push(args.plugin_id)
            }
            return folders.map((item) => ({ ...item, plugins: [...item.plugins] }))
          }
          case 'plugin_log_level':
            return logLevels[args.plugin_id] ?? 'info'
          case 'set_plugin_log_level':
            logLevels[args.plugin_id] = args.level
            return args.level
          case 'plugin_instances':
            return instances.map((item) => ({ ...item }))
          case 'clone_plugin': {
            const suffix = args.suffix ?? '2'
            const instanceId = `${args.source_plugin_id}_${suffix}`
            const displayName = args.name ?? `Echo plugin (${suffix})`
            const source = plugins.find((item) => item.id === args.source_plugin_id)
            const summary: PluginInstanceSummary = {
              instance_id: instanceId,
              source_plugin_id: args.source_plugin_id,
              suffix,
              name: displayName,
              enabled: args.enabled ?? true,
              revision: `rev-${instanceId}`,
              created_at: '2026-12-29T11:00:00Z',
            }
            instances.push(summary)
            plugins.push({
              id: instanceId,
              manifest: source?.manifest ? { ...source.manifest, id: instanceId, name: displayName } : null,
              enabled: summary.enabled,
              revision: summary.revision,
              error_code: null,
            })
            logLevels[instanceId] = 'info'
            return summary
          }
          case 'delete_plugin_instance': {
            const idx = instances.findIndex((item) => item.instance_id === args.instance_id)
            if (idx >= 0) instances.splice(idx, 1)
            const pluginIdx = plugins.findIndex((item) => item.id === args.instance_id)
            if (pluginIdx >= 0) plugins.splice(pluginIdx, 1)
            for (const folder of folders) {
              folder.plugins = folder.plugins.filter((id) => id !== args.instance_id)
            }
            return null
          }
          case 'account_mfa_status':
            return { ...mfaState }
          case 'begin_account_mfa_setup':
            mfaState.pending = true
            return {
              secret: 'JBSWY3DPEHPK3PXP',
              otpauth_uri:
                'otpauth://totp/MoviePilot:admin?secret=JBSWY3DPEHPK3PXP&issuer=MoviePilot&algorithm=SHA1&digits=6&period=30',
            }
          case 'enable_account_mfa':
            mfaState.enabled = true
            mfaState.pending = false
            mfaState.recovery_codes_remaining = 8
            return {
              recovery_codes: [
                'ABCD-1111',
                'EFGH-2222',
                'IJKL-3333',
                'MNOP-4444',
                'QRST-5555',
                'UVWX-6666',
                'YZAB-7777',
                'CDEF-8888',
              ],
            }
          case 'regenerate_account_mfa_recovery_codes':
            mfaState.recovery_codes_remaining = 8
            return {
              recovery_codes: [
                'NEW1-1111',
                'NEW2-2222',
                'NEW3-3333',
                'NEW4-4444',
                'NEW5-5555',
                'NEW6-6666',
                'NEW7-7777',
                'NEW8-8888',
              ],
            }
          case 'disable_account_mfa':
            mfaState.enabled = false
            mfaState.pending = false
            mfaState.recovery_codes_remaining = 0
            return null
          default:
            throw new Error(`Unhandled command ${type}`)
        }
      },
    },
  })
}

for (const { language, theme } of [
  { language: 'en', theme: 'light' },
  { language: 'zh-Hans', theme: 'dark' },
] as const) {
  test(`plugin ecosystem and account TOTP MFA in ${language} ${theme}`, async ({ page }) => {
    const c = language === 'en' ? en : zhHans
    const errors: string[] = []
    page.on('pageerror', (error) => {
      console.error('PAGEERROR:', error.message)
      errors.push(error.message)
    })
    page.on('console', (message) => {
      if (message.text().includes('[intlify]')) errors.push(message.text())
    })

    await page.addInitScript(initializePluginMfaFixture, { language, theme })
    await page.goto('/')

    // 1. Plugin ecosystem: folders, per-plugin log level, clone & delete instance
    await navigate(page, c.plugins)
    await page.getByRole('button', { name: c.pluginFolderNew, exact: true }).click()
    const folderDialog = page.getByRole('dialog', { name: c.pluginFolderNew, exact: true })
    await folderDialog.getByRole('textbox', { name: c.pluginFolderName, exact: true }).fill('Media')
    await folderDialog.getByRole('button', { name: c.pluginFolderCreate, exact: true }).click()

    await page.getByRole('button', { name: `${c.pluginFolderAll} (1)`, exact: true }).click()
    const echoCard = page
      .locator('.plugin-card')
      .filter({ has: page.getByRole('heading', { name: 'Echo plugin', exact: true }) })
    await echoCard.getByRole('combobox', { name: c.pluginFolderLabel, exact: true }).selectOption('Media')
    await echoCard.getByRole('combobox', { name: c.pluginLogLevelLabel, exact: true }).selectOption('warning')
    await expect(echoCard.getByRole('combobox', { name: c.pluginLogLevelLabel, exact: true })).toHaveValue('warning')

    await page.getByRole('button', { name: 'Media (1)', exact: true }).click()
    await page.getByRole('button', { name: c.pluginFolderRename, exact: true }).click()
    const renameDialog = page.getByRole('dialog', { name: c.pluginFolderRename, exact: true })
    await renameDialog.getByRole('textbox', { name: c.pluginFolderName, exact: true }).fill('Automation')
    await renameDialog.getByRole('button', { name: c.save, exact: true }).click()
    await expect(page.getByRole('button', { name: 'Automation (1)', exact: true })).toBeVisible()

    await echoCard.getByRole('button', { name: c.pluginClone, exact: true }).click()
    const cloneDialog = page.getByRole('dialog', { name: c.pluginCloneTitle, exact: true })
    await cloneDialog.getByRole('textbox', { name: c.pluginCloneSuffix, exact: true }).fill('alt')
    await cloneDialog.getByRole('textbox', { name: c.pluginCloneName, exact: true }).fill('Echo Alt')
    await cloneDialog.getByRole('button', { name: c.pluginClone, exact: true }).click()

    await page.getByRole('button', { name: `${c.pluginFolderAll} (2)`, exact: true }).click()
    const clonedCard = page
      .locator('.plugin-card')
      .filter({ has: page.getByRole('heading', { name: 'Echo Alt', exact: true }) })
    await expect(clonedCard).toContainText(c.pluginInstanceBadge.replace('{source}', 'echo'))

    await page.screenshot({
      path: `test-results/ui/plugin-ecosystem-${language}-${theme}.png`,
      animations: 'disabled',
    })

    await clonedCard.getByRole('button', { name: c.pluginInstanceDelete, exact: true }).click()
    const deleteInstanceDialog = page.getByRole('alertdialog', { name: c.pluginInstanceDelete, exact: true })
    await deleteInstanceDialog.getByRole('button', { name: c.pluginInstanceDelete, exact: true }).click()
    await expect(clonedCard).toHaveCount(0)

    await page.getByRole('button', { name: 'Automation (1)', exact: true }).click()
    await page.getByRole('button', { name: c.pluginFolderDelete, exact: true }).click()
    const deleteFolderDialog = page.getByRole('alertdialog', { name: c.pluginFolderDelete, exact: true })
    await deleteFolderDialog.getByRole('button', { name: c.pluginFolderDelete, exact: true }).click()
    await expect(page.getByRole('button', { name: 'Automation (1)', exact: true })).toHaveCount(0)

    // 2. Account TOTP MFA in Maintenance / System settings
    await navigate(page, c.settingsSystem)
    const mfaSection = page.getByRole('region', { name: c.mfaTitle, exact: true })
    await expect(mfaSection).toContainText(c.mfaDisabled)

    await mfaSection.getByRole('button', { name: c.mfaEnable, exact: true }).click()
    const setupDialog = page.getByRole('dialog', { name: c.mfaSetupTitle, exact: true })
    await expect(setupDialog.getByRole('textbox', { name: c.mfaProvisioningUri, exact: true })).toHaveValue(
      /otpauth:\/\/totp\/MoviePilot:admin/,
    )
    await expect(setupDialog.getByRole('textbox', { name: c.mfaManualSecret, exact: true })).toHaveValue(
      'JBSWY3DPEHPK3PXP',
    )
    await setupDialog.getByRole('textbox', { name: c.mfaVerificationCode, exact: true }).fill('123456')
    await setupDialog.getByRole('button', { name: c.mfaVerifyEnable, exact: true }).click()

    const recoveryDialog = page.getByRole('dialog', { name: c.mfaRecoveryTitle, exact: true })
    await expect(recoveryDialog).toContainText('ABCD-1111')
    await page.screenshot({
      path: `test-results/ui/mfa-recovery-${language}-${theme}.png`,
      animations: 'disabled',
    })
    await recoveryDialog.getByRole('button', { name: c.mfaDone, exact: true }).click()

    await expect(mfaSection).toContainText(c.mfaEnabled)
    await expect(mfaSection).toContainText(c.mfaRecoveryRemaining.replace('{count}', '8'))
    await page.screenshot({
      path: `test-results/ui/mfa-enabled-${language}-${theme}.png`,
      animations: 'disabled',
    })

    await mfaSection.getByRole('button', { name: c.mfaRegenerate, exact: true }).click()
    const regenDialog = page.getByRole('dialog', { name: c.mfaRegenerateTitle, exact: true })
    await regenDialog.getByRole('textbox', { name: c.mfaVerificationCode, exact: true }).fill('654321')
    await regenDialog.getByRole('button', { name: c.mfaRegenerate, exact: true }).click()
    await expect(page.getByRole('dialog', { name: c.mfaRecoveryTitle, exact: true })).toContainText('NEW1-1111')
    await page.getByRole('button', { name: c.mfaDone, exact: true }).click()

    await mfaSection.getByRole('button', { name: c.mfaDisable, exact: true }).click()
    const disableDialog = page.getByRole('dialog', { name: c.mfaDisableTitle, exact: true })
    await disableDialog.getByRole('textbox', { name: c.mfaVerificationCode, exact: true }).fill('111222')
    await disableDialog.getByRole('button', { name: c.mfaDisable, exact: true }).click()
    await expect(mfaSection).toContainText(c.mfaDisabled)

    expect(errors).toEqual([])
  })
}
