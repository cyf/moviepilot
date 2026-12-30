import { Copy, FileText, FolderPlus, LayoutGrid, Pause, Pencil, Play, Plus, Settings, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type {
  PluginFolderInfo,
  PluginInfo,
  PluginInstallPreview,
  PluginInstanceSummary,
  PluginLogLevelChoice,
  PluginManifest,
  PluginUiView,
} from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBadge,
  MdButton,
  MdCard,
  MdCheckbox,
  MdChip,
  MdChipSet,
  MdSelect,
  MdSpinner,
  MdTextarea,
  MdTextField,
  PluginArtwork,
  type PluginCategory,
} from '@/shared/material'
import { PluginConfirmation, PluginDialog, PluginError, type Translate } from './PluginDialog'

function inferPluginCategory(manifest?: PluginManifest | null): PluginCategory {
  const text = `${manifest?.id ?? ''} ${manifest?.name ?? ''} ${manifest?.capabilities.join(' ') ?? ''}`.toLowerCase()
  if (text.includes('ai') || text.includes('llm') || text.includes('assistant')) return 'ai'
  if (text.includes('notif') || text.includes('message') || text.includes('telegram')) return 'notification'
  if (text.includes('download') || text.includes('torrent')) return 'downloader'
  if (text.includes('index') || text.includes('site') || text.includes('search')) return 'indexer'
  if (text.includes('media') || text.includes('subtitle')) return 'media'
  return 'general'
}

function Hooks({ manifest, t }: { manifest: PluginManifest; t: Translate }) {
  if (!manifest.events?.length) return null
  return (
    <div className="plugin-hooks">
      <strong>{t('pluginEventHooks')}</strong>
      <ul>
        {manifest.events.map((hook) => (
          <li key={hook.event}>
            {t(`pluginEvent_${hook.event}`)} <span aria-hidden>→</span> <code>{hook.method}</code>
          </li>
        ))}
      </ul>
    </div>
  )
}

const LOG_LEVELS: readonly PluginLogLevelChoice[] = ['debug', 'info', 'warning', 'error']
const ALL_FOLDERS = '__all__'
const UNCATEGORIZED = '__uncategorized__'

export function PluginCatalog({
  plugins,
  folders,
  instances,
  logLevels,
  source,
  busy,
  desktop,
  error,
  preview,
  chosen,
  method,
  params,
  result,
  homepage,
  localizeError,
  size,
  changeSource,
  changeMethod,
  changeParams,
  contribution,
  configure,
  review,
  closePreview,
  install,
  run,
  closeRunner,
  invoke,
  toggle,
  remove,
  createFolder,
  renameFolder,
  deleteFolder,
  assignFolder,
  changeLogLevel,
  clonePlugin,
  deleteInstance,
  t,
}: {
  plugins: PluginInfo[]
  folders: PluginFolderInfo[]
  instances: PluginInstanceSummary[]
  logLevels: Record<string, PluginLogLevelChoice>
  source: string
  busy: string
  desktop: boolean
  error: string
  preview: PluginInstallPreview | null
  chosen: PluginInfo | null
  method: string
  params: string
  result: string | null
  homepage: (value?: string) => string | null
  localizeError: (code: string) => string
  size: (bytes: number) => string
  changeSource: (value: string) => void
  changeMethod: (value: string) => void
  changeParams: (value: string) => void
  contribution: (plugin: PluginInfo, view: PluginUiView) => void
  configure: (plugin: PluginInfo) => void
  review: () => void
  closePreview: () => void
  install: () => void
  run: (plugin: PluginInfo) => void
  closeRunner: () => void
  invoke: () => void
  toggle: (plugin: PluginInfo) => void
  remove: (plugin: PluginInfo) => void
  createFolder: (name: string) => Promise<void>
  renameFolder: (name: string, newName: string) => Promise<void>
  deleteFolder: (name: string) => Promise<void>
  assignFolder: (pluginId: string, folder: string | null) => Promise<void>
  changeLogLevel: (pluginId: string, level: PluginLogLevelChoice) => Promise<void>
  clonePlugin: (options: {
    source_plugin_id: string
    suffix: string | null
    name: string | null
    copy_config: boolean
    enabled: boolean
  }) => Promise<void>
  deleteInstance: (instanceId: string) => Promise<void>
  t: Translate
}) {
  const [removing, setRemoving] = useState<PluginInfo | null>(null)
  const [deletingInstance, setDeletingInstance] = useState<PluginInstanceSummary | null>(null)
  const [selectedFolder, setSelectedFolder] = useState<string>(ALL_FOLDERS)
  const [folderDialog, setFolderDialog] = useState<'create' | 'rename' | null>(null)
  const [folderNameInput, setFolderNameInput] = useState('')
  const [deletingFolder, setDeletingFolder] = useState<string | null>(null)
  const [cloning, setCloning] = useState<PluginInfo | null>(null)
  const [cloneSuffix, setCloneSuffix] = useState('')
  const [cloneName, setCloneName] = useState('')
  const [cloneCopyConfig, setCloneCopyConfig] = useState(true)
  const [cloneEnabled, setCloneEnabled] = useState(true)

  const methods = chosen?.manifest?.capabilities ?? []
  const instanceById = new Map(instances.map((item) => [item.instance_id, item]))
  const folderByPlugin = new Map<string, string>()
  for (const folder of folders) {
    for (const id of folder.plugins) folderByPlugin.set(id, folder.name)
  }
  const activeFolderExists =
    selectedFolder === ALL_FOLDERS ||
    selectedFolder === UNCATEGORIZED ||
    folders.some((folder) => folder.name === selectedFolder)
  const currentFilter = activeFolderExists ? selectedFolder : ALL_FOLDERS
  const visiblePlugins = plugins.filter((plugin) => {
    const assigned = folderByPlugin.get(plugin.id)
    if (currentFilter === ALL_FOLDERS) return true
    if (currentFilter === UNCATEGORIZED) return !assigned
    return assigned === currentFilter
  })
  const isCustomFolderSelected = currentFilter !== ALL_FOLDERS && currentFilter !== UNCATEGORIZED

  return (
    <div className="fluent-plugin-catalog">
      <form
        className="plugin-import"
        onSubmit={(event) => {
          event.preventDefault()
          review()
        }}
      >
        <MdTextField
          label={t('pluginPackagePath')}
          value={source}
          required
          placeholder={t('pluginPackagePlaceholder')}
          onValueChange={changeSource}
        />
        <MdButton type="submit" variant="filled" icon={<Plus size={16} />} disabled={!!busy || !desktop}>
          {t('pluginReviewPackage')}
        </MdButton>
      </form>
      <section className="plugin-folder-bar" aria-label={t('pluginFolderLabel')}>
        <MdChipSet className="plugin-folder-tabs" aria-label={t('pluginFolderLabel')}>
          <MdChip
            variant="filter"
            label={`${t('pluginFolderAll')} (${plugins.length})`}
            selected={currentFilter === ALL_FOLDERS}
            onClick={() => setSelectedFolder(ALL_FOLDERS)}
          />
          {folders.map((folder) => {
            const count = plugins.filter((plugin) => folderByPlugin.get(plugin.id) === folder.name).length
            return (
              <MdChip
                key={folder.name}
                variant="filter"
                label={`${folder.name} (${count})`}
                selected={currentFilter === folder.name}
                onClick={() => setSelectedFolder(folder.name)}
              />
            )
          })}
          <MdChip
            variant="filter"
            label={`${t('pluginFolderUncategorized')} (${plugins.filter((plugin) => !folderByPlugin.has(plugin.id)).length})`}
            selected={currentFilter === UNCATEGORIZED}
            onClick={() => setSelectedFolder(UNCATEGORIZED)}
          />
        </MdChipSet>
        <div className="plugin-folder-actions">
          <MdButton
            variant="tonal"
            icon={<FolderPlus size={16} />}
            disabled={!!busy || !desktop}
            onClick={() => {
              setFolderNameInput('')
              setFolderDialog('create')
            }}
          >
            {t('pluginFolderNew')}
          </MdButton>
          {isCustomFolderSelected && (
            <>
              <MdButton
                variant="outlined"
                icon={<Pencil size={15} />}
                disabled={!!busy || !desktop}
                onClick={() => {
                  setFolderNameInput(currentFilter)
                  setFolderDialog('rename')
                }}
              >
                {t('pluginFolderRename')}
              </MdButton>
              <MdButton
                variant="text"
                icon={<Trash2 size={15} />}
                disabled={!!busy || !desktop}
                onClick={() => setDeletingFolder(currentFilter)}
              >
                {t('pluginFolderDelete')}
              </MdButton>
            </>
          )}
        </div>
      </section>
      {busy === 'preview' && <MdSpinner aria-label={t('loading')} />}
      {error && !preview && !chosen && <PluginError text={error} />}
      {!visiblePlugins.length && (
        <MdCard variant="outlined" padding="md">
          <EmptyIllustration kind="plugins" title={t('noPlugins')} />
        </MdCard>
      )}
      {!!visiblePlugins.length && (
        <div className="plugin-list">
          {visiblePlugins.map((plugin) => {
            const { manifest } = plugin
            const python = manifest?.runtime?.kind === 'python'
            const metadata = manifest?.metadata
            const url = homepage(metadata?.homepage)
            const unavailable = !!busy || !!plugin.error_code
            const instance = instanceById.get(plugin.id)
            const assignedFolder = folderByPlugin.get(plugin.id) ?? ''
            const currentLevel = logLevels[plugin.id] ?? 'info'
            const pluginName = manifest?.name ?? plugin.id
            return (
              <MdCard key={plugin.id} variant="outlined" padding="md" className="plugin-card">
                <div className="plugin-row-heading">
                  <div className="plugin-card-identity">
                    <PluginArtwork name={pluginName} category={inferPluginCategory(manifest)} size={48} />
                    <div className="plugin-card-title-group">
                      <h3>{pluginName}</h3>
                      {manifest && (
                        <div className="plugin-inline plugin-secondary">
                          <MdBadge variant="tonal" tone="primary">
                            v{manifest.version}
                          </MdBadge>
                          <MdBadge variant="outlined" tone="neutral">
                            {t(python ? 'pluginRuntimePython' : 'pluginRuntimeExtism')}
                          </MdBadge>
                          <span>
                            {t('sdk')} {manifest.sdk_version}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="plugin-inline">
                    {instance && (
                      <MdBadge variant="tonal" tone="secondary">
                        {t('pluginInstanceBadge', { source: instance.source_plugin_id })}
                      </MdBadge>
                    )}
                    <MdBadge variant="tonal" tone={plugin.enabled ? 'success' : 'neutral'}>
                      {t(plugin.enabled ? 'pluginEnabled' : 'pluginDisabled')}
                    </MdBadge>
                  </div>
                </div>
                {metadata?.description && <p>{metadata.description}</p>}
                {(metadata?.author || metadata?.license || url) && (
                  <div className="plugin-inline plugin-secondary">
                    {metadata?.author && (
                      <span>
                        {t('pluginAuthor')} · {metadata.author}
                      </span>
                    )}
                    {metadata?.license && (
                      <span>
                        {t('pluginLicense')} · {metadata.license}
                      </span>
                    )}
                    {url && (
                      <a className="plugin-link" href={url} target="_blank" rel="noopener noreferrer">
                        {t('pluginHomepage')}
                      </a>
                    )}
                  </div>
                )}
                {manifest && (
                  <p className="plugin-secondary">
                    <code>{plugin.id}</code>
                  </p>
                )}
                {plugin.error_code && <p role="status">{localizeError(plugin.error_code)}</p>}
                {!!manifest?.capabilities.length && (
                  <div className="plugin-inline">
                    {manifest.capabilities.map((capability) => (
                      <code key={capability}>{capability}</code>
                    ))}
                  </div>
                )}
                {manifest && <Hooks manifest={manifest} t={t} />}
                <div className="plugin-ecosystem-controls">
                  <MdSelect
                    label={t('pluginFolderLabel')}
                    value={assignedFolder}
                    disabled={!!busy || !desktop}
                    onValueChange={(value) => void assignFolder(plugin.id, value || null)}
                  >
                    <option value="">{t('pluginFolderUncategorized')}</option>
                    {folders.map((folder) => (
                      <option key={folder.name} value={folder.name}>
                        {folder.name}
                      </option>
                    ))}
                  </MdSelect>
                  <MdSelect
                    label={t('pluginLogLevelLabel')}
                    value={currentLevel}
                    disabled={unavailable || !desktop}
                    onValueChange={(value) => void changeLogLevel(plugin.id, value as PluginLogLevelChoice)}
                  >
                    {LOG_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {t(`pluginLogLevel_${level}`)}
                      </option>
                    ))}
                  </MdSelect>
                </div>
                <div className="plugin-inline">
                  {(!!manifest?.configuration?.length || (python && !!manifest?.contributions?.form)) && (
                    <MdButton
                      variant="tonal"
                      icon={<Settings size={15} />}
                      disabled={unavailable || (python && !plugin.enabled)}
                      onClick={() => configure(plugin)}
                    >
                      {t('pluginSettings')}
                    </MdButton>
                  )}
                  {python && !!manifest?.contributions?.page && (
                    <MdButton
                      variant="outlined"
                      icon={<FileText size={15} />}
                      disabled={unavailable || !plugin.enabled}
                      onClick={() => contribution(plugin, 'page')}
                    >
                      {t('pluginPage')}
                    </MdButton>
                  )}
                  {python && !!manifest?.contributions?.dashboard && (
                    <MdButton
                      variant="outlined"
                      icon={<LayoutGrid size={15} />}
                      disabled={unavailable || !plugin.enabled}
                      onClick={() => contribution(plugin, 'dashboard')}
                    >
                      {t('pluginDashboard')}
                    </MdButton>
                  )}
                  <MdButton
                    variant="outlined"
                    icon={<Play size={15} />}
                    disabled={unavailable || !plugin.enabled || (!manifest?.capabilities.length && !python)}
                    onClick={() => run(plugin)}
                  >
                    {t('pluginRun')}
                  </MdButton>
                  <MdButton
                    variant="outlined"
                    icon={plugin.enabled ? <Pause size={15} /> : <Play size={15} />}
                    disabled={!!busy || (!plugin.enabled && !!plugin.error_code)}
                    onClick={() => toggle(plugin)}
                  >
                    {t(plugin.enabled ? 'pluginDisable' : 'pluginEnable')}
                  </MdButton>
                  <MdButton
                    variant="outlined"
                    icon={<Copy size={15} />}
                    disabled={unavailable || !desktop}
                    onClick={() => {
                      setCloneSuffix('')
                      setCloneName('')
                      setCloneCopyConfig(true)
                      setCloneEnabled(plugin.enabled)
                      setCloning(plugin)
                    }}
                  >
                    {t('pluginClone')}
                  </MdButton>
                  {instance ? (
                    <MdButton
                      variant="text"
                      icon={<Trash2 size={15} />}
                      disabled={!!busy}
                      onClick={() => setDeletingInstance(instance)}
                    >
                      {t('pluginInstanceDelete')}
                    </MdButton>
                  ) : (
                    <MdButton
                      variant="text"
                      icon={<Trash2 size={15} />}
                      disabled={!!busy}
                      onClick={() => setRemoving(plugin)}
                    >
                      {t('remove')}
                    </MdButton>
                  )}
                </div>
              </MdCard>
            )
          })}
        </div>
      )}
      {preview && (
        <PluginDialog
          open
          title={t('pluginReviewTitle')}
          busy={!!busy}
          close={closePreview}
          t={t}
          actions={
            <>
              <MdButton variant="text" disabled={!!busy} onClick={closePreview}>
                {t('cancel')}
              </MdButton>
              <MdButton variant="filled" disabled={!!busy} onClick={install}>
                {t(preview?.replacing ? 'pluginUpdate' : 'pluginInstall')}
              </MdButton>
            </>
          }
        >
          {preview && (
            <>
              <h3>
                {preview.manifest.name} · v{preview.manifest.version}
              </h3>
              <p className="plugin-secondary">
                {preview.manifest.id} · {t('sdk')} {preview.manifest.sdk_version}
              </p>
              <p>
                {preview.replacing
                  ? t('pluginUpdateHint', { version: preview.installed_version ?? t('emptyValue') })
                  : t('pluginNewHint')}
              </p>
              <p>{t('pluginPackageSize', { files: preview.files, size: size(preview.bytes) })}</p>
              <p className="plugin-secondary">
                SHA-256: <code>{preview.sha256}</code>
              </p>
              {!!preview.manifest.capabilities.length && (
                <>
                  <h3>{t('capabilities')}</h3>
                  <div className="plugin-inline">
                    {preview.manifest.capabilities.map((capability) => (
                      <code key={capability}>{capability}</code>
                    ))}
                  </div>
                </>
              )}
              <Hooks manifest={preview.manifest} t={t} />
              <p className="plugin-secondary">{t('pluginReviewHint')}</p>
              {error && <PluginError text={error} />}
            </>
          )}
        </PluginDialog>
      )}
      {chosen && (
        <PluginDialog
          open
          title={t('pluginRun')}
          busy={!!busy}
          close={closeRunner}
          submit={invoke}
          t={t}
          actions={
            <>
              <MdButton variant="text" disabled={!!busy} onClick={closeRunner}>
                {t('close')}
              </MdButton>
              <MdButton type="submit" variant="filled" disabled={!!busy}>
                {t('pluginRun')}
              </MdButton>
            </>
          }
        >
          {chosen && <h3>{chosen.manifest?.name ?? chosen.id}</h3>}
          <MdSelect
            label={t('workflowCapability')}
            value={method}
            required
            disabled={!!busy}
            onValueChange={changeMethod}
          >
            {methods.length
              ? methods.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))
              : method && <option value={method}>{method}</option>}
          </MdSelect>
          <MdTextarea
            label={t('workflowParams')}
            value={params}
            required
            rows={6}
            spellCheck={false}
            disabled={!!busy}
            onValueChange={changeParams}
          />
          {error && <PluginError text={error} />}
          {result !== null && (
            <>
              <h3>{t('pluginResult')}</h3>
              <pre className="plugin-code">{result}</pre>
            </>
          )}
        </PluginDialog>
      )}
      <PluginConfirmation
        label={t('remove')}
        message={removing ? t('pluginRemoveConfirm', { name: removing.manifest?.name ?? removing.id }) : ''}
        close={() => setRemoving(null)}
        confirm={() => {
          if (removing) remove(removing)
          setRemoving(null)
        }}
        t={t}
      />
      <PluginConfirmation
        label={t('pluginInstanceDelete')}
        message={deletingInstance ? t('pluginInstanceDeleteConfirm', { name: deletingInstance.name }) : ''}
        close={() => setDeletingInstance(null)}
        confirm={() => {
          if (deletingInstance) void deleteInstance(deletingInstance.instance_id)
          setDeletingInstance(null)
        }}
        t={t}
      />
      <PluginConfirmation
        label={t('pluginFolderDelete')}
        message={deletingFolder ? t('pluginFolderDeleteConfirm', { name: deletingFolder }) : ''}
        close={() => setDeletingFolder(null)}
        confirm={() => {
          if (deletingFolder) {
            const target = deletingFolder
            setDeletingFolder(null)
            void deleteFolder(target).then(() => {
              if (selectedFolder === target) setSelectedFolder(ALL_FOLDERS)
            })
          }
        }}
        t={t}
      />
      {folderDialog && (
        <PluginDialog
          open
          title={t(folderDialog === 'create' ? 'pluginFolderNew' : 'pluginFolderRename')}
          busy={!!busy}
          close={() => setFolderDialog(null)}
          submit={() => {
            const trimmed = folderNameInput.trim()
            if (!trimmed) return
            const mode = folderDialog
            const prev = currentFilter
            setFolderDialog(null)
            if (mode === 'create') {
              void createFolder(trimmed).then(() => setSelectedFolder(trimmed))
            } else {
              void renameFolder(prev, trimmed).then(() => setSelectedFolder(trimmed))
            }
          }}
          t={t}
          actions={
            <>
              <MdButton variant="text" disabled={!!busy} onClick={() => setFolderDialog(null)}>
                {t('cancel')}
              </MdButton>
              <MdButton type="submit" variant="filled" disabled={!!busy || !folderNameInput.trim()}>
                {t(folderDialog === 'create' ? 'pluginFolderCreate' : 'save')}
              </MdButton>
            </>
          }
        >
          <MdTextField
            label={t('pluginFolderName')}
            value={folderNameInput}
            required
            onValueChange={setFolderNameInput}
          />
        </PluginDialog>
      )}
      {cloning && (
        <PluginDialog
          open
          title={t('pluginCloneTitle')}
          busy={!!busy}
          close={() => setCloning(null)}
          submit={() => {
            const target = cloning
            setCloning(null)
            void clonePlugin({
              source_plugin_id: target.id,
              suffix: cloneSuffix.trim() || null,
              name: cloneName.trim() || null,
              copy_config: cloneCopyConfig,
              enabled: cloneEnabled,
            })
          }}
          t={t}
          actions={
            <>
              <MdButton variant="text" disabled={!!busy} onClick={() => setCloning(null)}>
                {t('cancel')}
              </MdButton>
              <MdButton type="submit" variant="filled" disabled={!!busy}>
                {t('pluginClone')}
              </MdButton>
            </>
          }
        >
          <div className="plugin-dialog-form">
            <p className="plugin-secondary">{cloning.manifest?.name ?? cloning.id}</p>
            <MdTextField
              label={t('pluginCloneSuffix')}
              value={cloneSuffix}
              placeholder={t('pluginCloneSuffixPlaceholder')}
              onValueChange={setCloneSuffix}
            />
            <MdTextField label={t('pluginCloneName')} value={cloneName} onValueChange={setCloneName} />
            <MdCheckbox
              label={t('pluginCloneCopyConfig')}
              checked={cloneCopyConfig}
              onChange={(checked) => setCloneCopyConfig(checked)}
            />
            <MdCheckbox
              label={t('pluginCloneEnable')}
              checked={cloneEnabled}
              onChange={(checked) => setCloneEnabled(checked)}
            />
          </div>
        </PluginDialog>
      )}
    </div>
  )
}
