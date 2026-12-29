import { Button, Field, Input } from '@fluentui/react-components'
import { AddRegular, ArrowResetRegular, DeleteRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { PluginMarketplaceSettingsState } from '@/shared/api/generated'
import { PluginDialog, PluginError, type Translate } from './PluginDialog'

export default function PluginMarketRepoDialog({
  open,
  settings,
  onClose,
  onSaved,
  t,
}: {
  open: boolean
  settings: PluginMarketplaceSettingsState | null
  onClose: () => void
  onSaved: (saved: PluginMarketplaceSettingsState) => void
  t: Translate
}) {
  const [repos, setRepos] = useState<string[]>([])
  const [newRepo, setNewRepo] = useState('')
  const [githubProxy, setGithubProxy] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setRepos(settings?.repos ?? [])
    setGithubProxy(settings?.github_proxy ?? '')
    setNewRepo('')
    setError('')
  }, [open, settings])

  function addRepo() {
    const trimmed = newRepo.trim()
    if (!trimmed) return
    if (!repos.includes(trimmed)) setRepos([...repos, trimmed])
    setNewRepo('')
  }

  function removeRepo(target: string) {
    setRepos(repos.filter((repo) => repo !== target))
  }

  function resetDefaults() {
    setRepos(settings?.default_repos ?? [])
    setGithubProxy('')
    setError('')
  }

  async function save() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const pending = newRepo.trim()
      const nextRepos = pending && !repos.includes(pending) ? [...repos, pending] : repos
      const saved = await api({
        type: 'save_plugin_marketplace_settings',
        args: {
          repos: nextRepos,
          github_proxy: githubProxy.trim() || null,
          statistic_url: settings?.statistic_url ?? null,
        },
      })
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PluginDialog
      open={open}
      title={t('pluginMarketRepoTitle')}
      busy={busy}
      close={onClose}
      submit={save}
      t={t}
      actions={
        <>
          <Button
            type="button"
            icon={<ArrowResetRegular />}
            disabled={busy || !settings?.default_repos.length}
            onClick={resetDefaults}
          >
            {t('pluginMarketResetDefaults')}
          </Button>
          <Button type="button" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" appearance="primary" disabled={busy}>
            {t('save')}
          </Button>
        </>
      }
    >
      <div className="plugin-dialog-form">
        {error && <PluginError text={error} />}
        <Field label={t('pluginMarketRepoUrl')}>
          <div className="plugin-market-repo-add">
            <Input
              value={newRepo}
              placeholder={t('pluginMarketRepoPlaceholder')}
              disabled={busy}
              onChange={(_, { value }) => setNewRepo(value)}
            />
            <Button type="button" icon={<AddRegular />} disabled={busy || !newRepo.trim()} onClick={addRepo}>
              {t('pluginMarketRepoAdd')}
            </Button>
          </div>
        </Field>
        {!repos.length ? (
          <p className="plugin-secondary">{t('pluginMarketNoRepos')}</p>
        ) : (
          <div className="plugin-market-repo-list">
            {repos.map((repo) => (
              <div key={repo} className="plugin-market-repo-row">
                <span className="plugin-market-repo-url">{repo}</span>
                <Button
                  type="button"
                  size="small"
                  appearance="subtle"
                  icon={<DeleteRegular />}
                  aria-label={`${t('pluginMarketRepoRemove')} ${repo}`}
                  disabled={busy}
                  onClick={() => removeRepo(repo)}
                >
                  {t('pluginMarketRepoRemove')}
                </Button>
              </div>
            ))}
          </div>
        )}
        <Field label={t('pluginMarketGithubProxy')}>
          <Input
            value={githubProxy}
            placeholder={t('pluginMarketGithubProxyPlaceholder')}
            disabled={busy}
            onChange={(_, { value }) => setGithubProxy(value)}
          />
        </Field>
      </div>
    </PluginDialog>
  )
}
