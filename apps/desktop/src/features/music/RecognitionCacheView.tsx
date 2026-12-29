import { RefreshCw, Trash2 } from 'lucide-react'
import type { MusicRecognitionCacheItem, MusicRecognitionCachePage } from '@/shared/api/generated'
import { CoverArtwork, EmptyIllustration, MdButton, MdIconButton } from '@/shared/material'
import { MusicFeedback, type TranslateMusic } from './DetailControls'
import { MusicDialog } from './MusicDialog'

export function RecognitionCacheView({
  page,
  loading,
  acting,
  available,
  error,
  actionError,
  refresh,
  remove,
  clear,
  retry,
  close,
  t,
}: {
  page: MusicRecognitionCachePage | null
  loading: boolean
  acting: boolean
  available: boolean
  error: string
  actionError: string
  refresh: () => void
  remove: (key: string) => void
  clear: () => void
  retry: () => void
  close: () => void
  t: TranslateMusic
}) {
  const unknown = t('musicRecognitionCacheUnrecognized')
  const cacheTitle = (item: MusicRecognitionCacheItem) => item.title || unknown
  return (
    <MusicDialog title={t('musicRecognitionCache')} closeLabel={t('close')} close={close}>
      <p className="recognition-muted">{t('musicRecognitionCacheHint')}</p>
      <div className="recognition-heading">
        <p className="recognition-muted" role="status">
          {page &&
            t('musicRecognitionCacheCounts', {
              count: page.count,
              recognized: page.recognized,
              unrecognized: page.unrecognized,
            })}
        </p>
        <div className="recognition-actions">
          <MdButton
            variant="tonal"
            icon={<RefreshCw size={16} />}
            disabled={!available || loading || acting}
            onClick={refresh}
          >
            {t('musicRecognitionCacheRefresh')}
          </MdButton>
          <MdButton
            variant="outlined"
            icon={<Trash2 size={16} />}
            disabled={!available || loading || acting || !page?.count}
            onClick={clear}
          >
            {t('musicRecognitionCacheClear')}
          </MdButton>
        </div>
      </div>
      <MusicFeedback loading={loading} error={error} disabled={loading || acting} retry={refresh} t={t} />
      <MusicFeedback loading={false} error={actionError} disabled={acting} retry={retry} t={t} />
      {!!page?.data.length && (
        <ul className="recognition-list">
          {page.data.map((item) => {
            const name = item.title || item.key
            return (
              <li key={item.key} className="recognition-row recognition-cache-row">
                <div style={{ width: 48, flexShrink: 0 }}>
                  <CoverArtwork src={item.cover_url} title={cacheTitle(item)} />
                </div>
                <div>
                  <strong>{cacheTitle(item)}</strong>
                  <p className="recognition-muted">
                    {[...item.artists, item.album, item.year].filter(Boolean).join(' · ')}
                  </p>
                  <p className="recognition-muted recognition-cache-key">{item.key}</p>
                  <p className="recognition-muted">
                    <span>{item.media_id ? t('musicRecognitionCacheRecognized') : unknown}</span>
                    {item.media_id && ` · ${item.media_id}`}
                    {' · '}
                    {t(
                      item.music_type === 'album'
                        ? 'musicRecognitionCacheTypeAlbum'
                        : 'musicRecognitionCacheTypeRecording',
                    )}
                  </p>
                </div>
                <MdIconButton
                  variant="standard"
                  icon={<Trash2 size={16} />}
                  disabled={acting || loading}
                  aria-label={t('musicRecognitionCacheDelete', { title: name })}
                  onClick={() => remove(item.key)}
                />
              </li>
            )
          })}
        </ul>
      )}
      {page && !page.data.length && <EmptyIllustration kind="music" title={t('musicRecognitionCacheEmpty')} />}
    </MusicDialog>
  )
}
