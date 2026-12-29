import {
  Badge,
  Button,
  Field,
  Input,
  Link,
  MessageBar,
  MessageBarBody,
  Select,
  Spinner,
} from '@fluentui/react-components'
import {
  ArrowClockwiseRegular,
  ArrowDownloadRegular,
  HistoryRegular,
  SearchRegular,
  SettingsRegular,
} from '@fluentui/react-icons'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { OnlinePluginEntry, PluginMarketplaceSettingsState } from '@/shared/api/generated'
import { PluginDialog, PluginError, type Translate } from './PluginDialog'
import PluginMarketRepoDialog from './PluginMarketRepoDialog'

const ALL_LABELS = '__all__'
const ALL_REPOS = '__all__'

function safeUrl(value?: string | null): string | null {
  if (!value) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (parsed.username || parsed.password) return null
    return value
  } catch {
    return null
  }
}

export default function PluginMarketPanel({
  desktop,
  onInstalled,
  t,
}: {
  desktop: boolean
  onInstalled: () => Promise<void>
  t: Translate
}) {
  const [settings, setSettings] = useState<PluginMarketplaceSettingsState | null>(null)
  const [plugins, setPlugins] = useState<OnlinePluginEntry[]>([])
  const [search, setSearch] = useState('')
  const [selectedLabel, setSelectedLabel] = useState(ALL_LABELS)
  const [selectedRepo, setSelectedRepo] = useState(ALL_REPOS)
  const [loading, setLoading] = useState(false)
  const [installingId, setInstallingId] = useState('')
  const [error, setError] = useState('')
  const [catalogErrors, setCatalogErrors] = useState<string[]>([])
  const [notice, setNotice] = useState<{ text: string; requirements: string[] } | null>(null)
  const [repoDialogOpen, setRepoDialogOpen] = useState(false)
  const [historyPlugin, setHistoryPlugin] = useState<OnlinePluginEntry | null>(null)

  const loadMarket = useCallback(
    async (repoFilter?: string) => {
      if (!desktop) return
      setLoading(true)
      setError('')
      try {
        const activeRepo = repoFilter ?? selectedRepo
        const [loadedSettings, catalog] = await Promise.all([
          api({ type: 'plugin_marketplace_settings' }),
          api({
            type: 'online_plugins',
            args: {
              repo_url: activeRepo === ALL_REPOS ? null : activeRepo,
              search: null,
            },
          }),
        ])
        setSettings(loadedSettings)
        setPlugins(catalog.plugins)
        setCatalogErrors(catalog.errors)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    [desktop, selectedRepo],
  )

  useEffect(() => {
    void loadMarket()
  }, [loadMarket])

  const availableLabels = useMemo(() => {
    const unique = new Set<string>()
    for (const plugin of plugins) {
      for (const label of plugin.labels) {
        const trimmed = label.trim()
        if (trimmed) unique.add(trimmed)
      }
    }
    return [...unique].sort((a, b) => a.localeCompare(b))
  }, [plugins])

  const availableRepos = useMemo(() => {
    const unique = new Set<string>(settings?.repos ?? [])
    for (const plugin of plugins) {
      if (plugin.repo_url) unique.add(plugin.repo_url)
    }
    return [...unique]
  }, [plugins, settings])

  const visiblePlugins = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return plugins.filter((plugin) => {
      if (selectedLabel !== ALL_LABELS && !plugin.labels.includes(selectedLabel)) return false
      if (selectedRepo !== ALL_REPOS && plugin.repo_url !== selectedRepo) return false
      if (!needle) return true
      return (
        plugin.name.toLowerCase().includes(needle) ||
        plugin.id.toLowerCase().includes(needle) ||
        plugin.description.toLowerCase().includes(needle) ||
        plugin.author.toLowerCase().includes(needle) ||
        plugin.labels.some((label) => label.toLowerCase().includes(needle))
      )
    })
  }, [plugins, search, selectedLabel, selectedRepo])

  async function installPlugin(entry: OnlinePluginEntry) {
    if (installingId || !desktop) return
    setInstallingId(entry.id)
    setError('')
    setNotice(null)
    try {
      const result = await api({
        type: 'install_marketplace_plugin',
        args: {
          plugin_id: entry.id,
          repo_url: entry.repo_url || null,
          force: entry.installed && !entry.has_update ? true : null,
          version: entry.version || null,
        },
      })
      const installedVersion = result.plugin.manifest?.version ?? entry.version
      const name = result.plugin.manifest?.name ?? entry.name
      setNotice({
        text: t(result.upgraded ? 'pluginMarketUpgradedNotice' : 'pluginMarketInstalledNotice', {
          name,
          version: installedVersion,
        }),
        requirements: result.requirements,
      })
      await Promise.all([loadMarket(), onInstalled()])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setInstallingId('')
    }
  }

  return (
    <div className="fluent-plugin-market">
      <section className="plugin-market-toolbar">
        <Field label={t('pluginMarketSearchLabel')}>
          <Input
            value={search}
            placeholder={t('pluginMarketSearchPlaceholder')}
            contentBefore={<SearchRegular />}
            onChange={(_, { value }) => setSearch(value)}
          />
        </Field>
        <Field label={t('pluginMarketLabelFilter')}>
          <Select value={selectedLabel} onChange={(_, { value }) => setSelectedLabel(value)}>
            <option value={ALL_LABELS}>{t('pluginMarketAllLabels')}</option>
            {availableLabels.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('pluginMarketRepoFilter')}>
          <Select value={selectedRepo} onChange={(_, { value }) => setSelectedRepo(value)}>
            <option value={ALL_REPOS}>{t('pluginMarketAllRepos')}</option>
            {availableRepos.map((repo) => (
              <option key={repo} value={repo}>
                {repo}
              </option>
            ))}
          </Select>
        </Field>
        <div className="plugin-market-actions">
          <Button
            icon={<ArrowClockwiseRegular />}
            disabled={loading || !!installingId || !desktop}
            onClick={() => void loadMarket()}
          >
            {t('refresh')}
          </Button>
          <Button
            icon={<SettingsRegular />}
            disabled={loading || !!installingId || !desktop}
            onClick={() => setRepoDialogOpen(true)}
          >
            {t('pluginMarketManageRepos')}
          </Button>
        </div>
      </section>

      {loading && <Spinner size="tiny" label={t('loading')} />}
      {error && <PluginError text={error} />}
      {catalogErrors.map((item) => (
        <PluginError key={item} text={item} />
      ))}
      {notice && (
        <MessageBar intent="success">
          <MessageBarBody>
            <div>{notice.text}</div>
            {notice.requirements.length > 0 && (
              <div className="plugin-secondary">
                {t('pluginMarketRequirementsNotice', { packages: notice.requirements.join(', ') })}
              </div>
            )}
          </MessageBarBody>
        </MessageBar>
      )}

      {!loading && !visiblePlugins.length && <p className="plugin-secondary">{t('pluginMarketEmpty')}</p>}

      {!!visiblePlugins.length && (
        <div className="plugin-market-grid">
          {visiblePlugins.map((entry) => {
            const authorUrl = safeUrl(entry.author_url)
            const historyEntries = Object.entries(entry.history)
            const isInstalling = installingId === entry.id
            const actionLabel = entry.has_update
              ? t('pluginMarketUpdate')
              : entry.installed
                ? t('pluginMarketReinstall')
                : t('pluginMarketInstall')
            return (
              <article key={`${entry.repo_url}:${entry.id}`} className="plugin-market-card">
                <div className="plugin-row-heading">
                  <div className="plugin-inline">
                    <h3>{entry.name}</h3>
                    <span className="plugin-secondary">v{entry.version}</span>
                    {entry.v2 && (
                      <Badge appearance="outline" color="informative">
                        v2
                      </Badge>
                    )}
                    {entry.has_update ? (
                      <Badge appearance="tint" color="warning">
                        {t('pluginMarketUpdateAvailable')}
                      </Badge>
                    ) : entry.installed ? (
                      <Badge appearance="tint" color="success">
                        {t('pluginMarketInstalled')}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="plugin-inline">
                    {historyEntries.length > 0 && (
                      <Button
                        size="small"
                        appearance="subtle"
                        icon={<HistoryRegular />}
                        onClick={() => setHistoryPlugin(entry)}
                      >
                        {t('pluginMarketHistory')}
                      </Button>
                    )}
                    <Button
                      size="small"
                      appearance={entry.installed && !entry.has_update ? 'secondary' : 'primary'}
                      icon={<ArrowDownloadRegular />}
                      disabled={!!installingId || !desktop}
                      onClick={() => void installPlugin(entry)}
                    >
                      {isInstalling ? t('loading') : actionLabel}
                    </Button>
                  </div>
                </div>
                {entry.description && <p className="plugin-market-description">{entry.description}</p>}
                <div className="plugin-market-meta">
                  {entry.author && (
                    <span className="plugin-secondary">
                      {authorUrl ? (
                        <Link href={authorUrl} target="_blank" rel="noreferrer">
                          {entry.author}
                        </Link>
                      ) : (
                        entry.author
                      )}
                    </span>
                  )}
                  {entry.installed_version && (
                    <span className="plugin-secondary">
                      {t('pluginMarketInstalledVersion', { version: entry.installed_version })}
                    </span>
                  )}
                  {entry.repo && <span className="plugin-secondary">{entry.repo}</span>}
                </div>
                {entry.labels.length > 0 && (
                  <div className="plugin-market-badges">
                    {entry.labels.map((label) => (
                      <Badge key={label} appearance="outline">
                        {label}
                      </Badge>
                    ))}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      <PluginMarketRepoDialog
        open={repoDialogOpen}
        settings={settings}
        onClose={() => setRepoDialogOpen(false)}
        onSaved={(saved) => {
          setSettings(saved)
          setSelectedRepo(ALL_REPOS)
          void loadMarket(ALL_REPOS)
        }}
        t={t}
      />

      <PluginDialog
        open={!!historyPlugin}
        title={historyPlugin ? t('pluginMarketHistoryTitle', { name: historyPlugin.name }) : ''}
        close={() => setHistoryPlugin(null)}
        t={t}
        actions={
          <Button appearance="primary" onClick={() => setHistoryPlugin(null)}>
            {t('close')}
          </Button>
        }
      >
        {historyPlugin && (
          <div className="plugin-market-history-list">
            {Object.entries(historyPlugin.history)
              .reverse()
              .map(([ver, notes]) => (
                <div key={ver} className="plugin-market-history-item">
                  <strong>v{ver}</strong>
                  <p className="plugin-secondary">{notes}</p>
                </div>
              ))}
          </div>
        )}
      </PluginDialog>
    </div>
  )
}
