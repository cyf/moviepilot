import { Download, History, RefreshCw, Search, Settings } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { OnlinePluginEntry, PluginMarketplaceSettingsState } from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdSelect,
  MdSpinner,
  MdTextField,
  PluginArtwork,
} from '@/shared/material'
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
        <MdTextField
          label={t('pluginMarketSearchLabel')}
          value={search}
          placeholder={t('pluginMarketSearchPlaceholder')}
          leadingIcon={<Search size={16} />}
          onValueChange={setSearch}
        />
        <MdSelect label={t('pluginMarketLabelFilter')} value={selectedLabel} onValueChange={setSelectedLabel}>
          <option value={ALL_LABELS}>{t('pluginMarketAllLabels')}</option>
          {availableLabels.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </MdSelect>
        <MdSelect label={t('pluginMarketRepoFilter')} value={selectedRepo} onValueChange={setSelectedRepo}>
          <option value={ALL_REPOS}>{t('pluginMarketAllRepos')}</option>
          {availableRepos.map((repo) => (
            <option key={repo} value={repo}>
              {repo}
            </option>
          ))}
        </MdSelect>
        <div className="plugin-market-actions">
          <MdButton
            variant="tonal"
            icon={<RefreshCw size={16} />}
            disabled={loading || !!installingId || !desktop}
            onClick={() => void loadMarket()}
          >
            {t('refresh')}
          </MdButton>
          <MdButton
            variant="outlined"
            icon={<Settings size={16} />}
            disabled={loading || !!installingId || !desktop}
            onClick={() => setRepoDialogOpen(true)}
          >
            {t('pluginMarketManageRepos')}
          </MdButton>
        </div>
      </section>

      {loading && <MdSpinner aria-label={t('loading')} />}
      {error && <PluginError text={error} />}
      {catalogErrors.map((item) => (
        <PluginError key={item} text={item} />
      ))}
      {notice && (
        <MdBanner tone="success">
          <div>{notice.text}</div>
          {notice.requirements.length > 0 && (
            <div className="plugin-secondary">
              {t('pluginMarketRequirementsNotice', { packages: notice.requirements.join(', ') })}
            </div>
          )}
        </MdBanner>
      )}

      {!loading && !visiblePlugins.length && (
        <MdCard variant="outlined" padding="md">
          <EmptyIllustration kind="plugins" title={t('pluginMarketEmpty')} />
        </MdCard>
      )}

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
              <MdCard
                key={`${entry.repo_url}:${entry.id}`}
                variant="outlined"
                padding="md"
                className="plugin-market-card"
              >
                <div className="plugin-row-heading">
                  <div className="plugin-inline">
                    <PluginArtwork src={safeUrl(entry.icon)} name={entry.name} size={48} />
                    <div>
                      <h3>{entry.name}</h3>
                      <div className="plugin-inline">
                        <MdBadge variant="outlined" tone="neutral">
                          v{entry.version}
                        </MdBadge>
                        {entry.v2 && (
                          <MdBadge variant="outlined" tone="primary">
                            v2
                          </MdBadge>
                        )}
                        {entry.has_update ? (
                          <MdBadge variant="tonal" tone="warning">
                            {t('pluginMarketUpdateAvailable')}
                          </MdBadge>
                        ) : entry.installed ? (
                          <MdBadge variant="tonal" tone="success">
                            {t('pluginMarketInstalled')}
                          </MdBadge>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="plugin-inline">
                    {historyEntries.length > 0 && (
                      <MdButton variant="text" icon={<History size={15} />} onClick={() => setHistoryPlugin(entry)}>
                        {t('pluginMarketHistory')}
                      </MdButton>
                    )}
                    <MdButton
                      variant={entry.installed && !entry.has_update ? 'tonal' : 'filled'}
                      icon={<Download size={15} />}
                      disabled={!!installingId || !desktop}
                      onClick={() => void installPlugin(entry)}
                    >
                      {isInstalling ? t('loading') : actionLabel}
                    </MdButton>
                  </div>
                </div>
                {entry.description && <p className="plugin-market-description">{entry.description}</p>}
                <div className="plugin-market-meta">
                  {entry.author && (
                    <span className="plugin-secondary">
                      {authorUrl ? (
                        <a className="plugin-link" href={authorUrl} target="_blank" rel="noreferrer">
                          {entry.author}
                        </a>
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
                      <MdBadge key={label} variant="outlined" tone="neutral">
                        {label}
                      </MdBadge>
                    ))}
                  </div>
                )}
              </MdCard>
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
          <MdButton variant="filled" onClick={() => setHistoryPlugin(null)}>
            {t('close')}
          </MdButton>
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
