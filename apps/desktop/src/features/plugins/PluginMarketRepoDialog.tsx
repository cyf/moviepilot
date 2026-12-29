import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { PluginMarketplaceSettingsState } from '@/shared/api/generated'
import { MdButton, MdField, MdTextField } from '@/shared/material'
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
          <MdButton
            type="button"
            variant="outlined"
            icon={<RotateCcw size={15} />}
            disabled={busy || !settings?.default_repos.length}
            onClick={resetDefaults}
          >
            {t('pluginMarketResetDefaults')}
          </MdButton>
          <MdButton type="button" variant="text" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </MdButton>
          <MdButton type="submit" variant="filled" disabled={busy}>
            {t('save')}
          </MdButton>
        </>
      }
    >
      <div className="plugin-dialog-form">
        {error && <PluginError text={error} />}
        <MdField label={t('pluginMarketRepoUrl')}>
          <div className="plugin-market-repo-add">
            <MdTextField
              value={newRepo}
              aria-label={t('pluginMarketRepoUrl')}
              placeholder={t('pluginMarketRepoPlaceholder')}
              disabled={busy}
              onValueChange={setNewRepo}
            />
            <MdButton
              type="button"
              variant="tonal"
              icon={<Plus size={16} />}
              disabled={busy || !newRepo.trim()}
              onClick={addRepo}
            >
              {t('pluginMarketRepoAdd')}
            </MdButton>
          </div>
        </MdField>
        {!repos.length ? (
          <p className="plugin-secondary">{t('pluginMarketNoRepos')}</p>
        ) : (
          <div className="plugin-market-repo-list">
            {repos.map((repo) => (
              <div key={repo} className="plugin-market-repo-row">
                <span className="plugin-market-repo-url">{repo}</span>
                <MdButton
                  type="button"
                  variant="text"
                  icon={<Trash2 size={15} />}
                  aria-label={`${t('pluginMarketRepoRemove')} ${repo}`}
                  disabled={busy}
                  onClick={() => removeRepo(repo)}
                >
                  {t('pluginMarketRepoRemove')}
                </MdButton>
              </div>
            ))}
          </div>
        )}
        <MdTextField
          label={t('pluginMarketGithubProxy')}
          value={githubProxy}
          placeholder={t('pluginMarketGithubProxyPlaceholder')}
          disabled={busy}
          onValueChange={setGithubProxy}
        />
      </div>
    </PluginDialog>
  )
}
