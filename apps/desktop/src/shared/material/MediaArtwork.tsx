import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { joinClasses } from '@/shared/form-controls'
import './artwork.css'

function useImageState(src?: string | null) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
  }, [src])

  const hasImage = Boolean(src && !failed)
  return { hasImage, loaded, onLoad: () => setLoaded(true), onError: () => setFailed(true) }
}

function initialsOf(name?: string | null, max = 2): string {
  if (!name) return 'MP'
  const parts = name
    .trim()
    .split(/[\s\-_()/]+/)
    .filter((token) => /^[\p{L}\p{N}]/u.test(token))
  if (parts.length === 0) return 'MP'
  if (parts.length === 1) return parts[0].slice(0, max).toUpperCase()
  return parts
    .slice(0, max)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export type PosterMediaKind = 'movie' | 'tv' | 'anime' | 'collection'

export type PosterArtworkProps = {
  src?: string | null
  title: string
  subtitle?: string
  rating?: number | string | null
  kind?: PosterMediaKind
  overlay?: boolean
  badge?: ReactNode
  className?: string
  style?: CSSProperties
}

export function PosterArtwork({
  src,
  title,
  subtitle,
  rating,
  kind,
  overlay = false,
  badge,
  className,
  style,
}: PosterArtworkProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <div className={joinClasses('mp-poster', className)} style={style}>
      {hasImage ? (
        <img
          className="mp-artwork-img"
          src={src ?? undefined}
          alt={title}
          loading="lazy"
          data-loaded={loaded}
          onLoad={onLoad}
          onError={onError}
        />
      ) : null}

      {!hasImage || !loaded ? (
        <div className="mp-poster-fallback" aria-hidden={hasImage}>
          <svg viewBox="0 0 120 120" fill="none" aria-hidden="true">
            <rect x="14" y="18" width="92" height="84" rx="14" fill="var(--md-sys-color-primary-container)" />
            <rect x="22" y="26" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="22" y="44" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="22" y="62" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="22" y="80" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="88" y="26" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="88" y="44" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="88" y="62" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <rect x="88" y="80" width="10" height="10" rx="2" fill="var(--md-sys-color-primary)" opacity="0.45" />
            <circle cx="60" cy="60" r="20" fill="var(--md-sys-color-on-primary-container)" opacity="0.14" />
            <path d="M54 49L72 60L54 71V49Z" fill="var(--md-sys-color-primary)" />
          </svg>
          <span className="mp-poster-fallback-title">{title}</span>
        </div>
      ) : null}

      {badge || kind || (rating !== undefined && rating !== null && rating !== '') ? (
        <div className="mp-poster-top">
          <span>{badge ?? (kind ? <span className="mp-poster-pill">{kind.toUpperCase()}</span> : null)}</span>
          {rating !== undefined && rating !== null && rating !== '' ? (
            <span className="mp-poster-pill" data-tone="rating">
              ★ {rating}
            </span>
          ) : null}
        </div>
      ) : null}

      {overlay ? (
        <div className="mp-poster-scrim">
          <div className="mp-poster-overlay-title">{title}</div>
          {subtitle ? <div className="mp-poster-overlay-sub">{subtitle}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

export type BackdropHeroProps = {
  src?: string | null
  title: ReactNode
  subtitle?: ReactNode
  overview?: ReactNode
  badges?: ReactNode
  poster?: ReactNode
  actions?: ReactNode
  aspect?: '16/9' | 'auto'
  className?: string
  style?: CSSProperties
}

export function BackdropHero({
  src,
  title,
  subtitle,
  overview,
  badges,
  poster,
  actions,
  aspect = 'auto',
  className,
  style,
}: BackdropHeroProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <section className={joinClasses('mp-hero', className)} style={style} data-aspect={aspect}>
      <div className="mp-hero-media" aria-hidden="true">
        {hasImage ? (
          <img
            className="mp-artwork-img"
            src={src ?? undefined}
            alt=""
            loading="lazy"
            data-loaded={loaded}
            onLoad={onLoad}
            onError={onError}
          />
        ) : null}

        {!hasImage || !loaded ? (
          <div className="mp-hero-fallback">
            <svg viewBox="0 0 420 240" fill="none" aria-hidden="true">
              <circle cx="310" cy="110" r="96" fill="var(--md-sys-color-primary-container)" opacity="0.65" />
              <circle cx="350" cy="150" r="64" fill="var(--md-sys-color-tertiary-container)" opacity="0.6" />
              <rect
                x="210"
                y="48"
                width="164"
                height="112"
                rx="18"
                fill="var(--md-sys-color-secondary-container)"
                opacity="0.72"
              />
              <circle cx="292" cy="104" r="28" fill="var(--md-sys-color-primary)" opacity="0.26" />
              <path d="M284 90L308 104L284 118V90Z" fill="var(--md-sys-color-primary)" />
            </svg>
          </div>
        ) : null}
        <div className="mp-hero-scrim" />
      </div>

      <div className="mp-hero-content">
        {poster ? <div className="mp-hero-poster-slot">{poster}</div> : null}
        <div className="mp-hero-text">
          {badges ? <div className="mp-hero-badges">{badges}</div> : null}
          <h2 className="mp-hero-title">{title}</h2>
          {subtitle ? <p className="mp-hero-subtitle">{subtitle}</p> : null}
          {overview ? <p className="mp-hero-overview">{overview}</p> : null}
          {actions ? <div className="mp-hero-actions">{actions}</div> : null}
        </div>
      </div>
    </section>
  )
}

export type CoverArtworkProps = {
  src?: string | null
  title: string
  className?: string
  style?: CSSProperties
}

export function CoverArtwork({ src, title, className, style }: CoverArtworkProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <div className={joinClasses('mp-cover', className)} style={style}>
      {hasImage ? (
        <img
          className="mp-artwork-img"
          src={src ?? undefined}
          alt={title}
          loading="lazy"
          data-loaded={loaded}
          onLoad={onLoad}
          onError={onError}
        />
      ) : null}

      {!hasImage || !loaded ? (
        <div className="mp-cover-fallback" aria-hidden={hasImage}>
          <svg viewBox="0 0 120 120" width="68%" height="68%" fill="none" aria-hidden="true">
            <circle cx="60" cy="60" r="46" fill="var(--md-sys-color-surface-container-highest)" />
            <circle cx="60" cy="60" r="34" stroke="var(--md-sys-color-primary)" strokeWidth="2" opacity="0.35" />
            <circle cx="60" cy="60" r="22" stroke="var(--md-sys-color-primary)" strokeWidth="2" opacity="0.5" />
            <circle cx="60" cy="60" r="14" fill="var(--md-sys-color-primary-container)" />
            <circle cx="60" cy="60" r="4" fill="var(--md-sys-color-on-primary-container)" />
          </svg>
        </div>
      ) : null}
    </div>
  )
}

export type AvatarArtworkProps = {
  src?: string | null
  name: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  style?: CSSProperties
}

export function AvatarArtwork({ src, name, size = 'md', className, style }: AvatarArtworkProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <div className={joinClasses('mp-avatar', className)} style={style} data-size={size} title={name}>
      {hasImage ? (
        <img
          className="mp-artwork-img"
          src={src ?? undefined}
          alt={name}
          loading="lazy"
          data-loaded={loaded}
          onLoad={onLoad}
          onError={onError}
        />
      ) : null}
      {!hasImage || !loaded ? (
        hasImage ? (
          <span aria-hidden="true">{initialsOf(name)}</span>
        ) : (
          <span role="img" aria-label={name}>
            {initialsOf(name)}
          </span>
        )
      ) : null}
    </div>
  )
}

export type PluginCategory = 'indexer' | 'downloader' | 'media' | 'notification' | 'ai' | 'tool' | 'general'

export type PluginArtworkProps = {
  src?: string | null
  name: string
  category?: PluginCategory
  size?: 48 | 56
  className?: string
  style?: CSSProperties
}

export function PluginArtwork({ src, name, category = 'general', size = 48, className, style }: PluginArtworkProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <div
      className={joinClasses('mp-plugin-art', className)}
      style={{ width: size, height: size, ...style }}
      data-category={category}
    >
      {hasImage ? (
        <img
          className="mp-artwork-img"
          src={src ?? undefined}
          alt={name}
          loading="lazy"
          data-loaded={loaded}
          onLoad={onLoad}
          onError={onError}
        />
      ) : null}

      {!hasImage || !loaded ? (
        <svg viewBox="0 0 48 48" width="100%" height="100%" fill="none" aria-hidden="true">
          <rect width="48" height="48" rx="12" fill="var(--md-sys-color-primary-container)" />
          {category === 'ai' ? (
            <>
              <circle cx="24" cy="24" r="11" fill="var(--md-sys-color-primary)" opacity="0.22" />
              <path d="M24 12L27 21L36 24L27 27L24 36L21 27L12 24L21 21L24 12Z" fill="var(--md-sys-color-primary)" />
            </>
          ) : category === 'downloader' ? (
            <>
              <path
                d="M24 13V28M24 28L18 22M24 28L30 22"
                stroke="var(--md-sys-color-primary)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M15 33H33" stroke="var(--md-sys-color-primary)" strokeWidth="2.8" strokeLinecap="round" />
            </>
          ) : category === 'notification' ? (
            <path
              d="M24 13C19.6 13 16 16.6 16 21V27L13 30V31H35V30L32 27V21C32 16.6 28.4 13 24 13ZM21.5 33C22 34.4 22.9 35 24 35C25.1 35 26 34.4 26.5 33H21.5Z"
              fill="var(--md-sys-color-primary)"
            />
          ) : (
            <>
              <rect x="13" y="13" width="9" height="9" rx="3" fill="var(--md-sys-color-primary)" />
              <rect x="26" y="13" width="9" height="9" rx="3" fill="var(--md-sys-color-tertiary)" opacity="0.75" />
              <rect x="13" y="26" width="9" height="9" rx="3" fill="var(--md-sys-color-secondary)" opacity="0.75" />
              <circle cx="30.5" cy="30.5" r="4.5" fill="var(--md-sys-color-primary)" opacity="0.55" />
            </>
          )}
        </svg>
      ) : null}
    </div>
  )
}

export type SiteFaviconProps = {
  src?: string | null
  name: string
  size?: number
  className?: string
  style?: CSSProperties
}

export function SiteFavicon({ src, name, size = 32, className, style }: SiteFaviconProps) {
  const { hasImage, loaded, onLoad, onError } = useImageState(src)

  return (
    <div
      className={joinClasses('mp-site-favicon', className)}
      style={{ width: size, height: size, ...style }}
      title={name}
    >
      {hasImage ? (
        <img
          className="mp-artwork-img"
          src={src ?? undefined}
          alt={name}
          loading="lazy"
          data-loaded={loaded}
          onLoad={onLoad}
          onError={onError}
        />
      ) : null}
      {!hasImage || !loaded ? (
        hasImage ? (
          <span aria-hidden="true">{initialsOf(name, 2)}</span>
        ) : (
          <span role="img" aria-label={name}>
            {initialsOf(name, 2)}
          </span>
        )
      ) : null}
    </div>
  )
}

export type EmptyIllustrationKind =
  | 'media'
  | 'subscriptions'
  | 'downloads'
  | 'library'
  | 'plugins'
  | 'search'
  | 'music'
  | 'notifications'
  | 'workflows'
  | 'sites'

export type EmptyIllustrationProps = {
  kind: EmptyIllustrationKind
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}

function IllustrationSvg({ kind }: { kind: EmptyIllustrationKind }) {
  return (
    <svg viewBox="0 0 120 92" fill="none" aria-hidden="true">
      <ellipse cx="60" cy="78" rx="44" ry="8" fill="var(--md-sys-color-surface-container-highest)" />
      {kind === 'music' ? (
        <>
          <circle cx="52" cy="44" r="24" fill="var(--md-sys-color-primary-container)" />
          <circle cx="52" cy="44" r="9" fill="var(--md-sys-color-surface)" />
          <circle cx="52" cy="44" r="3" fill="var(--md-sys-color-primary)" />
          <path
            d="M72 24V54M72 24L88 20V30L72 34"
            stroke="var(--md-sys-color-tertiary)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : kind === 'downloads' ? (
        <>
          <rect x="28" y="20" width="64" height="48" rx="12" fill="var(--md-sys-color-secondary-container)" />
          <path
            d="M60 30V50M60 50L51 41M60 50L69 41"
            stroke="var(--md-sys-color-primary)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M44 58H76" stroke="var(--md-sys-color-primary)" strokeWidth="3.5" strokeLinecap="round" />
        </>
      ) : kind === 'search' ? (
        <>
          <circle cx="54" cy="42" r="20" fill="var(--md-sys-color-primary-container)" />
          <circle cx="54" cy="42" r="12" fill="var(--md-sys-color-surface)" />
          <path d="M69 57L84 72" stroke="var(--md-sys-color-primary)" strokeWidth="5" strokeLinecap="round" />
        </>
      ) : kind === 'plugins' ? (
        <>
          <rect x="28" y="24" width="28" height="28" rx="7" fill="var(--md-sys-color-primary-container)" />
          <rect x="62" y="24" width="28" height="28" rx="7" fill="var(--md-sys-color-tertiary-container)" />
          <rect x="45" y="42" width="28" height="28" rx="7" fill="var(--md-sys-color-secondary-container)" />
        </>
      ) : kind === 'notifications' ? (
        <>
          <path
            d="M60 18C49 18 40 27 40 38V50L34 57V60H86V57L80 50V38C80 27 71 18 60 18Z"
            fill="var(--md-sys-color-primary-container)"
          />
          <circle cx="60" cy="65" r="5" fill="var(--md-sys-color-primary)" />
        </>
      ) : (
        <>
          <rect x="24" y="20" width="72" height="50" rx="12" fill="var(--md-sys-color-primary-container)" />
          <rect x="32" y="28" width="24" height="34" rx="6" fill="var(--md-sys-color-surface)" />
          <path d="M40 39L50 45L40 51V39Z" fill="var(--md-sys-color-primary)" />
          <rect x="62" y="30" width="26" height="6" rx="3" fill="var(--md-sys-color-primary)" opacity="0.55" />
          <rect x="62" y="42" width="20" height="6" rx="3" fill="var(--md-sys-color-tertiary)" opacity="0.55" />
          <rect x="62" y="54" width="24" height="6" rx="3" fill="var(--md-sys-color-secondary)" opacity="0.55" />
        </>
      )}
    </svg>
  )
}

export function EmptyIllustration({ kind, title, description, action, className }: EmptyIllustrationProps) {
  return (
    <div className={joinClasses('mp-empty-illustration', className)}>
      <IllustrationSvg kind={kind} />
      {title ? <h3 className="mp-empty-title">{title}</h3> : null}
      {description ? <p className="mp-empty-desc">{description}</p> : null}
      {action}
    </div>
  )
}
