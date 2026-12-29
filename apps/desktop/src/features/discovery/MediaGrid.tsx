import type { Media } from '@/shared/api/generated'
import { MdCard, PosterArtwork } from '@/shared/material'
import './media-grid.css'

export function MediaGrid({
  items,
  movies,
  television,
  select,
}: {
  items: readonly Media[]
  movies: string
  television: string
  select: (media: Media) => void
}) {
  return (
    <div className="media-grid fluent-media-grid">
      {items.map((media) => (
        <MdCard
          key={`${media.provider ?? 'tmdb'}:${media.kind}:${media.id}`}
          variant="elevated"
          padding="none"
          interactive
          className="media-card"
          onClick={() => select(media)}
        >
          <PosterArtwork
            src={media.poster}
            title={media.title}
            kind={media.kind === 'tv' ? 'tv' : 'movie'}
            rating={media.rating > 0 ? media.rating.toFixed(1) : null}
          />
          <div className="media-card-meta">
            <strong>{media.title}</strong>
            <span className="media-description">
              {[media.year, media.kind === 'tv' ? television : movies].filter(Boolean).join(' · ')}
            </span>
          </div>
        </MdCard>
      ))}
    </div>
  )
}
