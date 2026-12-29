import { ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage } from '@/shared/api/client'
import type { StoragePage, StorageRoot } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSelect, MdSpinner } from '@/shared/material'
import { listStorage } from './list'

export function TransferFolders({
  root,
  choose,
  t,
}: {
  root: StorageRoot
  choose: (path: string) => void
  t: (key: TranslationKey) => string
}) {
  const [path, setPath] = useState('')
  const [page, setPage] = useState<StoragePage>()
  const [failure, setFailure] = useState<unknown>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    void listStorage(root, path, false)
      .then((next) => {
        if (!active) return
        if (next.root.id !== root.id || next.root.revision !== root.revision) {
          setFailure({ code: 'storage_changed' })
          return
        }
        setPage(next)
      })
      .catch((error: unknown) => {
        if (active) setFailure(error)
      })
    return () => {
      active = false
    }
  }, [root, path, retry])

  function browse(next: string) {
    setPage(undefined)
    setFailure(null)
    setPath(next)
  }

  const folders = page?.entries.filter((entry) => entry.kind === 'directory' && !entry.hidden && entry.revision)
  return (
    <div className="storage-transfer-folders">
      <div className="storage-transfer-folder-actions">
        <MdButton
          type="button"
          variant="text"
          icon={<ArrowUp size={15} />}
          disabled={!path}
          onClick={() => browse(path.slice(0, Math.max(0, path.lastIndexOf('/'))))}
        >
          {t('storageParentFolder')}
        </MdButton>
        <span className="storage-operation-path">{page?.path || path || '/'}</span>
        <MdButton type="button" variant="tonal" disabled={!page || !!failure} onClick={() => page && choose(page.path)}>
          {t('storageUseFolder')}
        </MdButton>
      </div>
      {failure != null ? (
        <>
          <MdBanner tone="error">{errorMessage(failure)}</MdBanner>
          <MdButton
            type="button"
            variant="outlined"
            onClick={() => {
              setFailure(null)
              setRetry((value) => value + 1)
            }}
          >
            {t('browseRetry')}
          </MdButton>
        </>
      ) : page ? (
        <>
          {folders?.length ? (
            <MdSelect label={t('storageOpenFolder')} value="" onValueChange={browse}>
              <option value="" disabled>
                {t('storageChooseSubfolder')}
              </option>
              {folders.map((entry) => (
                <option key={entry.path} value={entry.path}>
                  {entry.name}
                </option>
              ))}
            </MdSelect>
          ) : (
            <span className="storage-operation-path">{t('storageNoSubfolders')}</span>
          )}
          {page.truncated && <span className="storage-operation-path">{t('storageTruncated')}</span>}
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MdSpinner aria-label={t('loading')} />
          <span>{t('loading')}</span>
        </div>
      )}
    </div>
  )
}
