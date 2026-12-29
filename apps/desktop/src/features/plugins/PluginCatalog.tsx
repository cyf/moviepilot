import { Badge, Button, Checkbox, Field, Input, Link, Select, Spinner, Textarea } from '@fluentui/react-components'
import {
  AddRegular,
  AppsRegular,
  CopyRegular,
  DeleteRegular,
  DocumentRegular,
  EditRegular,
  FolderAddRegular,
  PauseRegular,
  PlayRegular,
  SettingsRegular,
} from '@fluentui/react-icons'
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
import { PluginConfirmation, PluginDialog, PluginError, type Translate } from './PluginDialog'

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
        <Field label={t('pluginPackagePath')}>
          <Input
            value={source}
            required
            placeholder={t('pluginPackagePlaceholder')}
            onChange={(_, { value }) => changeSource(value)}
          />
        </Field>
        <Button type="submit" appearance="primary" icon={<AddRegular />} disabled={!!busy || !desktop}>
          {t('pluginReviewPackage')}
        </Button>
      </form>
      <section className="plugin-folder-bar" aria-label={t('pluginFolderLabel')}>
        <div className="plugin-folder-tabs">
          <Button
            size="small"
            appearance={currentFilter === ALL_FOLDERS ? 'primary' : 'subtle'}
            onClick={() => setSelectedFolder(ALL_FOLDERS)}
          >
            {t('pluginFolderAll')} ({plugins.length})
          </Button>
          {folders.map((folder) => {
            const count = plugins.filter((plugin) => folderByPlugin.get(plugin.id) === folder.name).length
            return (
              <Button
                key={folder.name}
                size="small"
                appearance={currentFilter === folder.name ? 'primary' : 'subtle'}
                onClick={() => setSelectedFolder(folder.name)}
              >
                {folder.name} ({count})
              </Button>
            )
          })}
          <Button
            size="small"
            appearance={currentFilter === UNCATEGORIZED ? 'primary' : 'subtle'}
            onClick={() => setSelectedFolder(UNCATEGORIZED)}
          >
            {t('pluginFolderUncategorized')} ({plugins.filter((plugin) => !folderByPlugin.has(plugin.id)).length})
          </Button>
        </div>
        <div className="plugin-folder-actions">
          <Button
            size="small"
            icon={<FolderAddRegular />}
            disabled={!!busy || !desktop}
            onClick={() => {
              setFolderNameInput('')
              setFolderDialog('create')
            }}
          >
            {t('pluginFolderNew')}
          </Button>
          {isCustomFolderSelected && (
            <>
              <Button
                size="small"
                icon={<EditRegular />}
                disabled={!!busy || !desktop}
                onClick={() => {
                  setFolderNameInput(currentFilter)
                  setFolderDialog('rename')
                }}
              >
                {t('pluginFolderRename')}
              </Button>
              <Button
                size="small"
                appearance="subtle"
                icon={<DeleteRegular />}
                disabled={!!busy || !desktop}
                onClick={() => setDeletingFolder(currentFilter)}
              >
                {t('pluginFolderDelete')}
              </Button>
            </>
          )}
        </div>
      </section>
      {busy === 'preview' && <Spinner size="tiny" label={t('loading')} />}
      {error && !preview && !chosen && <PluginError text={error} />}
      {!visiblePlugins.length && <p className="plugin-secondary">{t('noPlugins')}</p>}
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
            return (
              <article key={plugin.id} className="plugin-card">
                <div className="plugin-row-heading">
                  <h3>{manifest?.name ?? plugin.id}</h3>
                  <div className="plugin-inline">
                    {instance && (
                      <Badge appearance="tint">{t('pluginInstanceBadge', { source: instance.source_plugin_id })}</Badge>
                    )}
                    <Badge appearance="outline">{t(plugin.enabled ? 'pluginEnabled' : 'pluginDisabled')}</Badge>
                  </div>
                </div>
                {manifest && (
                  <p className="plugin-secondary">
                    v{manifest.version} · {t('sdk')} {manifest.sdk_version} ·{' '}
                    {t(python ? 'pluginRuntimePython' : 'pluginRuntimeExtism')}
                  </p>
                )}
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
                      <Link href={url} target="_blank" rel="noopener noreferrer">
                        {t('pluginHomepage')}
                      </Link>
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
                  <Field label={t('pluginFolderLabel')}>
                    <Select
                      size="small"
                      value={assignedFolder}
                      disabled={!!busy || !desktop}
                      onChange={(_, data) => void assignFolder(plugin.id, data.value || null)}
                    >
                      <option value="">{t('pluginFolderUncategorized')}</option>
                      {folders.map((folder) => (
                        <option key={folder.name} value={folder.name}>
                          {folder.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('pluginLogLevelLabel')}>
                    <Select
                      size="small"
                      value={currentLevel}
                      disabled={unavailable || !desktop}
                      onChange={(_, data) => void changeLogLevel(plugin.id, data.value as PluginLogLevelChoice)}
                    >
                      {LOG_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {t(`pluginLogLevel_${level}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="plugin-inline">
                  {(!!manifest?.configuration?.length || (python && !!manifest?.contributions?.form)) && (
                    <Button
                      size="small"
                      icon={<SettingsRegular />}
                      disabled={unavailable || (python && !plugin.enabled)}
                      onClick={() => configure(plugin)}
                    >
                      {t('pluginSettings')}
                    </Button>
                  )}
                  {python && !!manifest?.contributions?.page && (
                    <Button
                      size="small"
                      icon={<DocumentRegular />}
                      disabled={unavailable || !plugin.enabled}
                      onClick={() => contribution(plugin, 'page')}
                    >
                      {t('pluginPage')}
                    </Button>
                  )}
                  {python && !!manifest?.contributions?.dashboard && (
                    <Button
                      size="small"
                      icon={<AppsRegular />}
                      disabled={unavailable || !plugin.enabled}
                      onClick={() => contribution(plugin, 'dashboard')}
                    >
                      {t('pluginDashboard')}
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<PlayRegular />}
                    disabled={unavailable || !plugin.enabled || (!manifest?.capabilities.length && !python)}
                    onClick={() => run(plugin)}
                  >
                    {t('pluginRun')}
                  </Button>
                  <Button
                    size="small"
                    icon={plugin.enabled ? <PauseRegular /> : <PlayRegular />}
                    disabled={!!busy || (!plugin.enabled && !!plugin.error_code)}
                    onClick={() => toggle(plugin)}
                  >
                    {t(plugin.enabled ? 'pluginDisable' : 'pluginEnable')}
                  </Button>
                  <Button
                    size="small"
                    icon={<CopyRegular />}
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
                  </Button>
                  {instance ? (
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      disabled={!!busy}
                      onClick={() => setDeletingInstance(instance)}
                    >
                      {t('pluginInstanceDelete')}
                    </Button>
                  ) : (
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      disabled={!!busy}
                      onClick={() => setRemoving(plugin)}
                    >
                      {t('remove')}
                    </Button>
                  )}
                </div>
              </article>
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
              <Button disabled={!!busy} onClick={closePreview}>
                {t('cancel')}
              </Button>
              <Button appearance="primary" disabled={!!busy} onClick={install}>
                {t(preview?.replacing ? 'pluginUpdate' : 'pluginInstall')}
              </Button>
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
              <Button disabled={!!busy} onClick={closeRunner}>
                {t('close')}
              </Button>
              <Button type="submit" appearance="primary" disabled={!!busy}>
                {t('pluginRun')}
              </Button>
            </>
          }
        >
          {chosen && <h3>{chosen.manifest?.name ?? chosen.id}</h3>}
          <Field label={t('workflowCapability')}>
            <Select value={method} required disabled={!!busy} onChange={(_, { value }) => changeMethod(value)}>
              {methods.length
                ? methods.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))
                : method && <option value={method}>{method}</option>}
            </Select>
          </Field>
          <Field label={t('workflowParams')}>
            <Textarea
              value={params}
              required
              rows={6}
              spellCheck={false}
              disabled={!!busy}
              onChange={(_, { value }) => changeParams(value)}
            />
          </Field>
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
              <Button disabled={!!busy} onClick={() => setFolderDialog(null)}>
                {t('cancel')}
              </Button>
              <Button type="submit" appearance="primary" disabled={!!busy || !folderNameInput.trim()}>
                {t(folderDialog === 'create' ? 'pluginFolderCreate' : 'save')}
              </Button>
            </>
          }
        >
          <Field label={t('pluginFolderName')} required>
            <Input value={folderNameInput} required onChange={(_, { value }) => setFolderNameInput(value)} />
          </Field>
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
              <Button disabled={!!busy} onClick={() => setCloning(null)}>
                {t('cancel')}
              </Button>
              <Button type="submit" appearance="primary" disabled={!!busy}>
                {t('pluginClone')}
              </Button>
            </>
          }
        >
          <div className="plugin-dialog-form">
            <p className="plugin-secondary">{cloning.manifest?.name ?? cloning.id}</p>
            <Field label={t('pluginCloneSuffix')}>
              <Input
                value={cloneSuffix}
                placeholder={t('pluginCloneSuffixPlaceholder')}
                onChange={(_, { value }) => setCloneSuffix(value)}
              />
            </Field>
            <Field label={t('pluginCloneName')}>
              <Input value={cloneName} onChange={(_, { value }) => setCloneName(value)} />
            </Field>
            <Checkbox
              label={t('pluginCloneCopyConfig')}
              checked={cloneCopyConfig}
              onChange={(_, data) => setCloneCopyConfig(data.checked === true)}
            />
            <Checkbox
              label={t('pluginCloneEnable')}
              checked={cloneEnabled}
              onChange={(_, data) => setCloneEnabled(data.checked === true)}
            />
          </div>
        </PluginDialog>
      )}
    </div>
  )
}
