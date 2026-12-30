import { ExternalLink, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, desktop } from '@/shared/api/client'
import type { ServerPlaybackItem } from '@/shared/api/generated'
import { useTranslation } from '@/shared/i18n/useTranslation'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdProgressBar,
  MdSpinner,
  PosterArtwork,
} from '@/shared/material'
import './server-dashboard.css'

export type PlaybackTarget = { id: string | null; revision: string; name: string; kind: string }
export const playbackAccountKinds = new Set(['jellyfin', 'emby', 'zspace'])
type Group = { id: string | null; name: string; items: ServerPlaybackItem[] }
type Result = { key: string; groups: Group[]; failed: boolean }

export function ServerDashboardList({
  targets,
  username,
  latest = false,
}: {
  targets: PlaybackTarget[]
  username: string
  latest?: boolean
}) {
  const { t, language } = useTranslation()
  const [retry, retryLoad] = useState(0)
  const [result, setResult] = useState<Result>()
  const key = JSON.stringify({ targets, username, latest, retry })

  useEffect(() => {
    const {
      targets: sources,
      username,
      latest,
    }: { targets: PlaybackTarget[]; username: string; latest: boolean } = JSON.parse(key)
    if (!desktop || !sources.length) return
    let active = true
    const requests = sources.map(({ id, kind }) => {
      const request = { server_id: id, limit: latest ? 20 : 12 }
      if (username && playbackAccountKinds.has(kind)) {
        return api({ type: 'server_playback_for_user', args: { request, username, latest } })
      }
      return api({ type: latest ? 'server_recently_added' : 'server_continue_watching', args: { request } })
    })
    void Promise.allSettled(requests).then((responses) => {
      if (!active) return
      const available = new Map<string, ServerPlaybackItem>()
      const groups: Group[] = []
      for (const [index, response] of responses.entries()) {
        if (response.status !== 'fulfilled' || !Array.isArray(response.value) || !response.value.length) continue
        if (latest) {
          const { id, name } = sources[index]
          groups.push({ id, name, items: response.value })
        } else {
          for (const item of response.value) available.set(JSON.stringify([item.url, item.id]), item)
        }
      }
      if (available.size) groups.push({ id: null, name: '', items: [...available.values()].slice(0, 12) })
      setResult({ key, groups, failed: responses.some(({ status }) => status === 'rejected') })
    })
    return () => {
      active = false
    }
  }, [key])

  if (!desktop || !targets.length) return null
  const current = result?.key === key ? result : undefined
  const heading = t(latest ? 'serverRecentlyAdded' : 'serverContinueWatching')
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 })

  return (
    <section className="watching" aria-label={heading}>
      <div className="section-heading">
        <h2>{heading}</h2>
        {current?.failed && (
          <MdButton variant="text" icon={<RefreshCw size={15} />} onClick={() => retryLoad((value) => value + 1)}>
            {t('browseRetry')}
          </MdButton>
        )}
      </div>
      {!current && (
        <div className="watching-status watching-loading" role="status">
          <MdSpinner aria-label={t('loading')} />
          <span>{t('loading')}</span>
        </div>
      )}
      {current?.failed && (
        <MdBanner tone="error" className="watching-banner">
          <span role="status">{t(latest ? 'serverRecentlyAddedFailed' : 'serverWatchingFailed')}</span>
        </MdBanner>
      )}
      {current && !current.failed && !current.groups.length && (
        <EmptyIllustration kind="media" description={t(latest ? 'serverRecentlyAddedEmpty' : 'serverWatchingEmpty')} />
      )}
      {current?.groups.map((group) => (
        <div key={group.id ?? 'legacy'} className="watching-group">
          {latest && targets.length > 1 && <h3>{group.name}</h3>}
          <div className="watching-grid">
            {group.items.map((item) => {
              const progress = item.percent == null ? '' : percent.format(item.percent / 100)
              const displayTitle = item.series_title || item.title
              const episodeSubtitle =
                item.series_title && item.season != null && item.episode != null
                  ? t('serverSeasonEpisode', { season: item.season, episodes: item.episode })
                  : undefined
              return (
                <MdCard
                  key={JSON.stringify([item.url, item.id])}
                  variant="filled"
                  padding="none"
                  className="watching-card"
                >
                  <div className="watching-poster-wrap">
                    <PosterArtwork
                      title={displayTitle}
                      subtitle={episodeSubtitle}
                      kind={item.series_title ? 'tv' : 'movie'}
                      overlay
                    />
                  </div>
                  <div className="watching-card-body">
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="watching-card-link">
                      <strong>{displayTitle}</strong>
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                    {!!item.series_title && (
                      <small className="watching-card-sub">
                        {episodeSubtitle ? `${episodeSubtitle} · ` : ''}
                        {item.title}
                      </small>
                    )}
                    {item.percent != null && (
                      <div className="watching-progress">
                        <MdProgressBar value={item.percent} max={100} />
                        <MdBadge tone="primary" variant="tonal">
                          {progress}
                        </MdBadge>
                      </div>
                    )}
                  </div>
                </MdCard>
              )
            })}
          </div>
        </div>
      ))}
    </section>
  )
}
