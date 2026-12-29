import {
  ArrowUp,
  ChevronRight,
  Copy,
  Download,
  Eye,
  File,
  FileDown,
  Folder,
  FolderPlus,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import type { StorageEntry, StorageImagePreview } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBanner,
  MdButton,
  MdCheckbox,
  MdDialog,
  MdIconButton,
  MdSelect,
  MdSpinner,
  MdTextField,
} from '@/shared/material'
import './storage-browser.css'

export type TranslateStorage = (key: TranslationKey, args?: Record<string, string | number>) => string
type Row = {
  entry: StorageEntry
  kind: string
  size: string
  date: string
  mutable: boolean
  previewable: boolean
  download: boolean
  selected: boolean
}

function FileAction({
  label,
  icon,
  onClick,
  disabled,
  busy,
}: {
  label: string
  icon: ReactElement
  onClick: () => void
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <MdIconButton
      icon={icon}
      title={label}
      aria-label={label}
      aria-pressed={busy ? true : undefined}
      disabled={disabled}
      onClick={onClick}
    />
  )
}

export function StorageImage({
  preview,
  close,
  t,
}: {
  preview: StorageImagePreview
  close: () => void
  t: TranslateStorage
}) {
  const label = t('storagePreviewTitle')
  return (
    <MdDialog
      open
      onClose={close}
      title={label}
      size="lg"
      closeLabel={t('close')}
      actions={
        <MdButton variant="filled" onClick={close}>
          {t('close')}
        </MdButton>
      }
    >
      <div className="storage-image-content">
        <img
          src={`data:${preview.mime_type};base64,${preview.data}`}
          width={preview.width}
          height={preview.height}
          alt={label}
        />
        <p className="storage-operation-path">
          {preview.width} × {preview.height}
        </p>
      </div>
    </MdDialog>
  )
}

export function StorageBrowser({
  roots,
  root,
  currentPath,
  breadcrumbs,
  busy,
  loading,
  noRoot,
  hasPage,
  readOnly,
  showHidden,
  query,
  selecting,
  count,
  canTransfer,
  rows,
  page,
  pages,
  total,
  truncated,
  trash,
  previewing,
  error,
  job,
  commands,
  t,
}: {
  roots: { id: string; label: string; available: boolean }[]
  root: string
  currentPath: string | null
  breadcrumbs: { path: string; label: string }[]
  busy: boolean
  loading: boolean
  noRoot: boolean
  hasPage: boolean
  readOnly: boolean
  showHidden: boolean
  query: string
  selecting: boolean
  count: number
  canTransfer: boolean
  rows: Row[]
  page: number
  pages: number
  total: number
  truncated: boolean
  trash: boolean
  previewing: string | null
  error: string
  job: ReactNode
  commands: {
    changeRoot: (id: string) => void
    browse: (path: string) => void
    refresh: () => void
    parent: () => void
    showHidden: (checked: boolean) => void
    filter: (query: string) => void
    toggleSelection: () => void
    select: (path: string, checked: boolean) => void
    organize: () => void
    create: () => void
    rename: (entry: StorageEntry) => void
    remove: (entry: StorageEntry) => void
    transfer: (entry: StorageEntry) => void
    preview: (entry: StorageEntry) => void
    download: (entry: StorageEntry) => void
    export: (entry: StorageEntry) => void
    page: (page: number) => void
  }
  t: TranslateStorage
}) {
  return (
    <div className="storage-browser">
      <div className="storage-browser-actions storage-toolbar">
        <MdSelect value={root} aria-label={t('storageRoot')} disabled={busy} onValueChange={commands.changeRoot}>
          {roots.map((item) => (
            <option key={item.id} value={item.id} disabled={!item.available}>
              {item.label}
              {item.available ? '' : ` · ${t('storageUnavailable')}`}
            </option>
          ))}
        </MdSelect>
        <MdButton
          variant="tonal"
          disabled={busy || readOnly || !hasPage}
          icon={<FolderPlus size={16} />}
          onClick={commands.create}
        >
          {t('storageNewFolder')}
        </MdButton>
        <MdButton variant="text" disabled={busy} icon={<RefreshCw size={16} />} onClick={commands.refresh}>
          {t('refresh')}
        </MdButton>
      </div>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {job}
      <section className="storage-panel" aria-busy={loading}>
        <div className="storage-pathbar">
          <div className="storage-browser-actions">
            <MdButton
              variant="text"
              icon={<ArrowUp size={15} />}
              disabled={!breadcrumbs.at(-1)?.path || busy}
              onClick={commands.parent}
            >
              {t('storageParent')}
            </MdButton>
            {breadcrumbs.map((crumb, index) => (
              <span key={crumb.path} className="storage-crumb">
                {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
                {crumb.path === currentPath ? (
                  <strong className="storage-current-path" aria-current="location">
                    {crumb.label}
                  </strong>
                ) : (
                  <MdButton variant="text" disabled={busy} onClick={() => commands.browse(crumb.path)}>
                    {crumb.label}
                  </MdButton>
                )}
              </span>
            ))}
          </div>
          <MdCheckbox
            label={t('storageShowHidden')}
            checked={showHidden}
            disabled={busy}
            onChange={commands.showHidden}
          />
        </div>
        <div className="storage-browser-actions storage-filter">
          <MdTextField
            leadingIcon={<Search size={16} />}
            value={query}
            aria-label={t('storageFilter')}
            placeholder={t('storageFilter')}
            disabled={!hasPage}
            onValueChange={commands.filter}
          />
          {hasPage && canTransfer && (!!rows.length || selecting) && (
            <>
              <MdButton
                variant={selecting ? 'tonal' : 'outlined'}
                disabled={busy}
                aria-pressed={selecting}
                onClick={commands.toggleSelection}
              >
                {t('storageSelectEntries')}
              </MdButton>
              {selecting && (
                <MdButton variant="filled" disabled={busy || !count} onClick={commands.organize}>
                  {t('storageOrganizeSelected', { count })}
                </MdButton>
              )}
            </>
          )}
          {hasPage && <p className="storage-preview-hint">{t('storagePreviewHint')}</p>}
        </div>
        {loading ? (
          <div className="storage-state">
            <MdSpinner aria-label={t('loading')} />
            <span>{t('loading')}</span>
          </div>
        ) : noRoot ? (
          <EmptyIllustration kind="library" title={t('storageNotConfigured')} description={t('storageConfigureHint')} />
        ) : hasPage && !rows.length ? (
          <EmptyIllustration
            kind={query ? 'search' : 'library'}
            title={t(query ? 'storageNoResults' : 'storageEmpty')}
          />
        ) : (
          hasPage && (
            <div className="storage-table-scroll">
              <table className="storage-table">
                <thead>
                  <tr>
                    <th>{t('name')}</th>
                    <th>{t('type')}</th>
                    <th>{t('size')}</th>
                    <th>{t('modified')}</th>
                    <th>{t('storageActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ entry, kind, size, date, mutable, previewable, download, selected }) => {
                    const folder = entry.kind === 'directory'
                    const file = entry.kind === 'file'
                    const previewPending = previewing === entry.path
                    const canOpen = folder && !!entry.revision
                    return (
                      <tr key={entry.path}>
                        <td>
                          <div className="storage-file-name">
                            {selecting && mutable && (
                              <MdCheckbox
                                aria-label={t('storageSelectEntry', { name: entry.name })}
                                checked={selected}
                                disabled={busy || (!selected && count >= 100)}
                                onChange={(checked) => commands.select(entry.path, checked)}
                              />
                            )}
                            {canOpen ? (
                              <MdButton
                                className="storage-name"
                                variant="text"
                                disabled={busy}
                                icon={<Folder size={16} />}
                                onClick={() => commands.browse(entry.path)}
                              >
                                {entry.name}
                              </MdButton>
                            ) : (
                              <span className="storage-static-name">
                                {folder ? <Folder size={16} /> : <File size={16} />}
                                {entry.name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>{kind}</td>
                        <td>{size}</td>
                        <td>{date}</td>
                        <td className="storage-actions">
                          <div>
                            <FileAction
                              label={t('storagePreview')}
                              icon={previewPending ? <MdSpinner aria-label={t('storagePreview')} /> : <Eye size={16} />}
                              disabled={busy || previewPending || !previewable}
                              busy={previewPending}
                              onClick={() => commands.preview(entry)}
                            />
                            {file && download && (
                              <FileAction
                                label={t('storageDownload')}
                                icon={<Download size={16} />}
                                disabled={busy || !entry.revision}
                                onClick={() => commands.download(entry)}
                              />
                            )}
                            {canTransfer && (file || folder) && (
                              <FileAction
                                label={t(folder ? 'storageTransferFolder' : 'storageTransfer')}
                                icon={<Copy size={16} />}
                                disabled={busy || !entry.revision}
                                onClick={() => commands.transfer(entry)}
                              />
                            )}
                            <FileAction
                              label={t('storageExportFile', { name: entry.name })}
                              icon={<FileDown size={16} />}
                              disabled={busy || !file || !entry.revision}
                              onClick={() => commands.export(entry)}
                            />
                            <FileAction
                              label={t('storageRename')}
                              icon={<Pencil size={16} />}
                              disabled={busy || readOnly || !mutable}
                              onClick={() => commands.rename(entry)}
                            />
                            <FileAction
                              label={t(trash ? 'storageTrash' : 'storageDelete')}
                              icon={<Trash2 size={16} />}
                              disabled={busy || readOnly || !mutable}
                              onClick={() => commands.remove(entry)}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
        {!!total && (
          <div className="storage-pagination">
            <span>{t('storageRange', { start: (page - 1) * 50 + 1, end: Math.min(page * 50, total), total })}</span>
            <MdButton variant="outlined" disabled={page <= 1 || busy} onClick={() => commands.page(page - 1)}>
              {t('storagePrevious')}
            </MdButton>
            <MdButton variant="outlined" disabled={page >= pages || busy} onClick={() => commands.page(page + 1)}>
              {t('storageNext')}
            </MdButton>
          </div>
        )}
        {truncated && <MdBanner tone="warning">{t('storageTruncated')}</MdBanner>}
      </section>
    </div>
  )
}
