import { RefreshCw } from 'lucide-react'
import type { MusicLibraryGroup, MusicLibraryGroupPage } from '@/shared/api/generated'
import { CoverArtwork, MdBadge, MdBanner, MdButton, MdCard } from '@/shared/material'
import { displayPath } from '@/shared/path'
import { MusicFeedback, MusicPagination, type TranslateMusic } from './DetailControls'
import './music-status.css'

export function LibraryGroupView({
  page,
  busy,
  stale,
  error,
  available,
  load,
  retry,
  select,
  identify,
  t,
}: {
  page: MusicLibraryGroupPage | null
  busy: boolean
  stale: boolean
  error: string
  available: boolean
  load: (page: number) => void
  retry: () => void
  select: (group: MusicLibraryGroup) => void
  identify: (group: MusicLibraryGroup) => void
  t: TranslateMusic
}) {
  if (!page?.total && !error) return null
  const title = t('musicLibraryGroupsHeading')
  return (
    <section className="music-status-section" aria-label={title} aria-busy={busy}>
      <div className="music-status-header">
        <h3>{title}</h3>
        <MdButton
          variant="tonal"
          icon={<RefreshCw size={16} />}
          disabled={busy || !available}
          onClick={() => load(page?.page ?? 1)}
        >
          {t('musicLibraryGroupsRefresh')}
        </MdButton>
      </div>
      <MusicFeedback loading={busy} error={error} disabled={busy} retry={retry} t={t} />
      {stale && <MdBanner tone="warning">{t('musicLibraryGroupStale')}</MdBanner>}
      <div className="subscription-list">
        {page?.items.map((group) => (
          <MdCard variant="outlined" padding="md" className="music-status-row" key={group.id}>
            <article data-group-id={group.id} data-group-basis={group.basis}>
              <div className="music-status-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 48, flexShrink: 0 }}>
                    <CoverArtwork title={group.title || t('musicLibraryGroupUnknown')} />
                  </div>
                  <div>
                    <h4>{group.title || t('musicLibraryGroupUnknown')}</h4>
                    <p className="helper">{group.artists.join(' · ') || t('musicUnknown')}</p>
                  </div>
                </div>
                <MdBadge tone="neutral">
                  {t(group.basis === 'tags' ? 'musicLibraryGroupTagsBasis' : 'musicLibraryGroupDirectoryBasis')}
                </MdBadge>
              </div>
              <p className="helper">
                {t('musicLibraryGroupFiles', {
                  total: group.total,
                  readable: group.readable,
                  directories: group.directories,
                })}
              </p>
              {group.directory && group.directories === 1 && <p className="helper">{displayPath(group.directory)}</p>}
              {group.blocked > 0 && (
                <p className="music-status-warning">{t('musicLibraryGroupBlocked', { count: group.blocked })}</p>
              )}
              {group.truncated && <p className="music-status-warning">{t('musicLibraryGroupTruncated')}</p>}
              {group.file_ids.length ? (
                <div className="music-status-actions">
                  <MdButton variant="tonal" disabled={stale} onClick={() => select(group)}>
                    {t('musicLibraryGroupSelect', { count: group.file_ids.length })}
                  </MdButton>
                  <MdButton variant="outlined" disabled={stale} onClick={() => identify(group)}>
                    {t('musicLibraryGroupIdentify')}
                  </MdButton>
                </div>
              ) : (
                <p className="helper">{t('musicLibraryGroupNoFiles')}</p>
              )}
            </article>
          </MdCard>
        ))}
      </div>
      {page && (
        <MusicPagination
          page={page.page}
          pages={page.pages}
          label={t('musicLibraryGroupsPages')}
          disabled={busy}
          change={load}
          t={t}
        />
      )}
    </section>
  )
}
