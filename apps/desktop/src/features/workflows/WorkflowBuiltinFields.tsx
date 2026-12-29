import type { PluginManifest, StorageListRequest, StorageRoot, WorkflowAction } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdSelect, MdTextarea, MdTextField } from '@/shared/material'
import type { Translate } from './WorkflowList'

export const builtinFields = new Set<WorkflowAction['kind']>([
  'notify',
  'wait',
  'invoke_plugin',
  'send_event',
  'fetch_rss',
  'scan_storage',
  'scan_storage_changes',
  'organize_storage',
  'scrape_webdav',
])

export function WorkflowBuiltinFields({
  action,
  params,
  plugins,
  roots,
  rootsError,
  sources,
  source,
  targetBound,
  setAction,
  setParams,
  setSource,
  retry,
  t,
}: {
  action: WorkflowAction
  params: string
  plugins: PluginManifest[]
  roots: StorageRoot[]
  rootsError: string
  sources: { id: string; name: string }[]
  source: string
  targetBound: boolean
  setAction: (action: WorkflowAction) => void
  setParams: (value: string) => void
  setSource: (value: string) => void
  retry: () => void
  t: Translate
}) {
  switch (action.kind) {
    case 'notify':
      return (
        <MdTextarea
          containerClassName="workflow-builtin-fields"
          label={t('workflowNotifyText')}
          required
          value={action.message}
          maxLength={4000}
          rows={3}
          onValueChange={(value) => setAction({ ...action, message: value })}
        />
      )
    case 'wait':
      return (
        <div className="workflow-node-fields workflow-builtin-fields">
          <MdTextField
            label={t('workflowWaitSeconds')}
            required
            type="number"
            min={1}
            max={3600}
            value={Number.isNaN(action.seconds) ? '' : String(action.seconds)}
            onChange={(event) => setAction({ ...action, seconds: event.currentTarget.valueAsNumber })}
          />
        </div>
      )
    case 'invoke_plugin': {
      const capabilities = plugins.find((plugin) => plugin.id === action.plugin_id)?.capabilities ?? []
      return (
        <div className="workflow-node-fields workflow-builtin-fields">
          <MdSelect
            label={t('workflowPlugin')}
            required
            value={action.plugin_id}
            onValueChange={(value) => {
              const plugin = plugins.find((plugin) => plugin.id === value)
              setAction({ ...action, plugin_id: value, method: plugin?.capabilities[0] ?? '' })
            }}
          >
            <option value="" disabled>
              {t('workflowNoPlugins')}
            </option>
            {plugins.map(({ id, name }) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </MdSelect>
          <MdSelect
            label={t('workflowCapability')}
            required
            value={action.method}
            onValueChange={(value) => setAction({ ...action, method: value })}
          >
            {capabilities.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </MdSelect>
          <MdTextarea
            containerClassName="workflow-field-wide"
            label={t('workflowParams')}
            hint={t('workflowPluginHint')}
            required
            rows={4}
            spellCheck={false}
            value={params}
            onValueChange={setParams}
          />
        </div>
      )
    }
    case 'send_event':
      return (
        <div className="workflow-node-fields workflow-builtin-fields">
          <MdTextField
            label={t('workflowEventName')}
            required
            value={action.event}
            maxLength={128}
            onValueChange={(value) => setAction({ ...action, event: value })}
          />
          <MdTextarea
            containerClassName="workflow-field-wide"
            label={t('workflowEventData')}
            required
            rows={4}
            spellCheck={false}
            value={params}
            onValueChange={setParams}
          />
        </div>
      )
    case 'fetch_rss': {
      const { request } = action
      const edit = (patch: Partial<typeof request>) => setAction({ ...action, request: { ...request, ...patch } })
      return (
        <div className="workflow-builtin-fields">
          <MdCheckbox
            label={t('workflowRssMatchMedia')}
            checked={action.match_media}
            onChange={(checked) => setAction({ ...action, match_media: checked })}
          />
          <details className="workflow-data-editor">
            <summary>{t('workflowRssRequest')}</summary>
            <div className="workflow-node-fields workflow-builtin-fields">
              <MdTextField
                label={t('workflowRssTimeout')}
                type="number"
                min={1}
                max={120}
                value={request.timeout_seconds === null ? '' : String(request.timeout_seconds)}
                onChange={(event) =>
                  edit({
                    timeout_seconds: event.currentTarget.value === '' ? null : event.currentTarget.valueAsNumber,
                  })
                }
              />
              <MdTextField
                label={t('workflowRssContentType')}
                value={request.content_type ?? ''}
                maxLength={1024}
                onValueChange={(value) => edit({ content_type: value })}
              />
              <MdTextField
                label={t('workflowRssReferer')}
                value={request.referer ?? ''}
                type="url"
                maxLength={1024}
                onValueChange={(value) => edit({ referer: value })}
              />
              <MdTextField
                label={t('workflowRssUserAgent')}
                value={request.user_agent ?? ''}
                maxLength={1024}
                onValueChange={(value) => edit({ user_agent: value })}
              />
              <MdSelect
                label={t('workflowRssConnection')}
                value={request.use_proxy ? 'configured' : request.direct ? 'direct' : 'system'}
                onValueChange={(value) => {
                  const next = { ...request, direct: value === 'direct' }
                  if (value === 'configured') next.use_proxy = true
                  else delete next.use_proxy
                  setAction({ ...action, request: next })
                }}
              >
                <option value="system">{t('workflowRssSystemProxy')}</option>
                <option value="direct">{t('workflowRssDirect')}</option>
                <option value="configured">{t('workflowRssConfiguredProxy')}</option>
              </MdSelect>
            </div>
          </details>
        </div>
      )
    }
    case 'scan_storage':
    case 'scan_storage_changes':
    case 'organize_storage': {
      const organizing = action.kind === 'organize_storage'
      const directory = organizing ? action.target : action.request
      const update = (value: StorageListRequest | null) => {
        if (action.kind === 'organize_storage') setAction({ ...action, target: value })
        else setAction({ ...action, request: value })
      }
      return (
        <fieldset
          disabled={organizing && targetBound}
          className="workflow-node-fields workflow-builtin-fields workflow-control-group"
        >
          {organizing && (
            <MdSelect label={t('workflowOrganizationSource')} value={source} onValueChange={setSource}>
              <option value="">{t('workflowSelectStorageSource')}</option>
              {sources.map(({ id, name }) => (
                <option key={id} value={`outputs[${JSON.stringify(id)}].files`}>
                  {name || id}
                </option>
              ))}
            </MdSelect>
          )}
          <MdSelect
            label={t(organizing ? 'workflowOrganizationRoot' : 'storageRoot')}
            value={directory?.root_id ?? ''}
            onValueChange={(value) => update(value ? { root_id: value, path: '', show_hidden: organizing } : null)}
          >
            <option value="">{t('workflowSelectStorageRoot')}</option>
            {directory && !roots.some((root) => root.id === directory.root_id) && (
              <option value={directory.root_id}>{directory.root_id}</option>
            )}
            {roots.map(({ id, name, path, available }) => (
              <option value={id} disabled={!available} key={id}>
                {name || path}
              </option>
            ))}
          </MdSelect>
          {directory && (
            <MdTextField
              label={t(organizing ? 'workflowOrganizationDirectory' : 'storageDirectory')}
              value={directory.path}
              maxLength={2048}
              placeholder={t('storageRemotePathPlaceholder')}
              onValueChange={(value) => update({ ...directory, path: value })}
            />
          )}
          {rootsError && (
            <MdBanner
              className="workflow-field-wide"
              tone="error"
              actions={
                <MdButton variant="text" onClick={retry}>
                  {t('browseRetry')}
                </MdButton>
              }
            >
              {rootsError}
            </MdBanner>
          )}
        </fieldset>
      )
    }
    case 'scrape_webdav':
      return (
        <div className="workflow-builtin-fields">
          <MdCheckbox
            label={t('workflowWebdavArtwork')}
            checked={action.artwork}
            onChange={(checked) => setAction({ ...action, artwork: checked })}
          />
        </div>
      )
    default:
      return null
  }
}
