import { Archive, FolderSearch, RefreshCw, Square, Tag } from 'lucide-react'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdCheckbox, MdTextField } from '@/shared/material'
import { displayPath } from '@/shared/path'
import './music-controls.css'

export function LibraryControls({
  directory,
  savedDirectory,
  scanning,
  disabled,
  working,
  loading,
  cancelRequested,
  watching,
  recognize,
  organize,
  setDirectory,
  setWatching,
  scan,
  cancel,
  refresh,
  tags,
  cache,
  t,
}: {
  directory: string
  savedDirectory: string
  scanning: boolean
  disabled: boolean
  working: boolean
  loading: boolean
  cancelRequested: boolean
  watching: boolean
  recognize: boolean
  organize: boolean
  setDirectory: (value: string) => void
  setWatching: (watching: boolean, recognize?: boolean, organize?: boolean) => void
  scan: () => void
  cancel: () => void
  refresh: () => void
  tags: () => void
  cache: () => void
  t: (key: TranslationKey, params?: Record<string, string>) => string
}) {
  const directoryBusy = disabled || working || scanning
  return (
    <div className="music-library-controls">
      <div className="music-library-toolbar">
        <MdButton
          variant="text"
          icon={<RefreshCw size={16} />}
          onClick={refresh}
          disabled={disabled || loading || working}
        >
          {t('musicLibraryRefresh')}
        </MdButton>
        <MdButton variant="text" icon={<Tag size={16} />} onClick={tags} disabled={disabled}>
          {t('musicTagging')}
        </MdButton>
        <MdButton variant="text" icon={<Archive size={16} />} onClick={cache} disabled={disabled}>
          {t('musicRecognitionCache')}
        </MdButton>
      </div>
      <form
        className="music-library-scan"
        onSubmit={(event) => {
          event.preventDefault()
          scan()
        }}
      >
        <div className="music-library-directory-row">
          <MdTextField
            label={t('musicLibraryRoot')}
            containerClassName="music-library-path"
            value={displayPath(directory)}
            maxLength={4096}
            autoComplete="off"
            spellCheck={false}
            onValueChange={setDirectory}
          />
          <MdButton variant="filled" type="submit" icon={<FolderSearch size={16} />} disabled={directoryBusy}>
            {t('musicLibraryScan')}
          </MdButton>
          {scanning && (
            <MdButton
              variant="outlined"
              icon={<Square size={16} />}
              onClick={cancel}
              disabled={working || cancelRequested}
            >
              {t('musicLibraryCancel')}
            </MdButton>
          )}
        </div>
        {savedDirectory && (
          <p className="music-library-path-note">{t('musicLibrarySavedRoot', { root: savedDirectory })}</p>
        )}
      </form>
      <section className="music-library-watch" aria-label={t('musicLibraryWatch')}>
        <MdCheckbox
          label={t('musicLibraryWatch')}
          checked={watching}
          disabled={directoryBusy || !savedDirectory}
          onChange={(checked) => setWatching(checked)}
        />
        {savedDirectory ? null : (
          <p id="music-library-watch-hint" className="music-library-path-note">
            {t('musicLibraryWatchNeedsScan')}
          </p>
        )}
        {watching && (
          <div className="music-library-watch-options">
            <MdCheckbox
              label={t('musicLibraryWatchRecognition')}
              checked={recognize}
              disabled={directoryBusy}
              onChange={(checked) => setWatching(true, checked)}
            />
            {recognize && (
              <MdCheckbox
                label={t('musicLibraryWatchOrganization')}
                checked={organize}
                disabled={directoryBusy}
                onChange={(checked) => setWatching(true, undefined, checked)}
              />
            )}
          </div>
        )}
      </section>
    </div>
  )
}
