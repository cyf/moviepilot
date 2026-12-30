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
    <section
      className={joinClasses('mp-hero', className)}
      style={style}
      data-aspect={aspect}
      data-has-image={hasImage && loaded ? 'true' : undefined}
    >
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
            <svg viewBox="0 0 440 260" fill="none" aria-hidden="true">
              {/* Soft M3 Expressive Shape-Library ambient backdrop */}
              <circle cx="242" cy="52" r="44" fill="var(--md-sys-color-secondary-container)" opacity="0.72" />
              <rect
                x="354"
                y="148"
                width="76"
                height="96"
                rx="38"
                fill="var(--md-sys-color-tertiary-container)"
                opacity="0.82"
              />
              {/* 12-petal M3 Scalloped Cookie */}
              <path
                d="M406 128 A21 21 0 0 1 395.8 166 A21 21 0 0 1 368 193.8 A21 21 0 0 1 330 204 A21 21 0 0 1 292 193.8 A21 21 0 0 1 264.2 166 A21 21 0 0 1 254 128 A21 21 0 0 1 264.2 90 A21 21 0 0 1 292 62.2 A21 21 0 0 1 330 52 A21 21 0 0 1 368 62.2 A21 21 0 0 1 395.8 90 A21 21 0 0 1 406 128 Z"
                fill="var(--md-sys-color-primary)"
                opacity="0.16"
              />
              {/* 4-Leaf Clover accent */}
              <path
                d="M230 164 A16 16 0 0 1 250 184 A16 16 0 0 1 230 204 A16 16 0 0 1 210 184 A16 16 0 0 1 230 164 Z"
                fill="var(--md-sys-color-secondary-container)"
                opacity="0.92"
              />
              {/* Soft inner arch pill */}
              <rect
                x="282"
                y="80"
                width="96"
                height="96"
                rx="48"
                fill="var(--md-sys-color-surface-container-lowest)"
                opacity="0.92"
              />
              {/* Centered cinema emblem */}
              <circle cx="330" cy="128" r="30" fill="var(--md-sys-color-primary-container)" />
              <path d="M322 114L345 128L322 142V114Z" fill="var(--md-sys-color-primary)" />
            </svg>
          </div>
        ) : (
          <div className="mp-hero-scrim" />
        )}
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
    <svg viewBox="0 0 140 104" fill="none" aria-hidden="true">
      {/* M3 Expressive Shape-Library Backdrop */}
      <path
        d="M70 12 A22 22 0 0 1 106 48 A22 22 0 0 1 70 84 A22 22 0 0 1 34 48 A22 22 0 0 1 70 12 Z"
        fill="var(--md-sys-color-primary-container)"
        opacity="0.55"
      />
      <rect x="94" y="16" width="24" height="24" rx="12" fill="var(--md-sys-color-tertiary-container)" opacity="0.9" />
      <rect x="22" y="56" width="20" height="20" rx="10" fill="var(--md-sys-color-secondary-container)" opacity="0.9" />
      <ellipse cx="70" cy="92" rx="42" ry="6" fill="var(--md-sys-color-surface-container-highest)" />
      {kind === 'music' ? (
        <>
          <circle cx="66" cy="48" r="24" fill="var(--md-sys-color-secondary-container)" />
          <circle cx="66" cy="48" r="9" fill="var(--md-sys-color-surface-container-lowest)" />
          <circle cx="66" cy="48" r="3.5" fill="var(--md-sys-color-primary)" />
          <path
            d="M86 26V58M86 26L104 20V31L86 37"
            stroke="var(--md-sys-color-tertiary)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : kind === 'downloads' ? (
        <>
          <rect x="38" y="24" width="64" height="48" rx="18" fill="var(--md-sys-color-secondary-container)" />
          <path
            d="M70 34V54M70 54L60 44M70 54L80 44"
            stroke="var(--md-sys-color-primary)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M52 62H88" stroke="var(--md-sys-color-tertiary)" strokeWidth="3.5" strokeLinecap="round" />
        </>
      ) : kind === 'search' ? (
        <>
          <circle cx="65" cy="46" r="22" fill="var(--md-sys-color-primary-container)" />
          <circle cx="65" cy="46" r="13" fill="var(--md-sys-color-surface-container-lowest)" />
          <path d="M81 62L96 77" stroke="var(--md-sys-color-primary)" strokeWidth="5.5" strokeLinecap="round" />
        </>
      ) : kind === 'plugins' ? (
        <>
          <rect x="38" y="26" width="28" height="28" rx="10" fill="var(--md-sys-color-primary-container)" />
          <rect x="74" y="26" width="28" height="28" rx="10" fill="var(--md-sys-color-tertiary-container)" />
          <rect x="56" y="46" width="28" height="28" rx="10" fill="var(--md-sys-color-secondary-container)" />
        </>
      ) : kind === 'notifications' ? (
        <>
          <path
            d="M70 22C58 22 48 32 48 44V56L41 64V68H99V64L92 56V44C92 32 82 22 70 22Z"
            fill="var(--md-sys-color-primary-container)"
          />
          <circle cx="70" cy="74" r="5.5" fill="var(--md-sys-color-primary)" />
        </>
      ) : (
        <>
          <rect x="32" y="24" width="76" height="52" rx="18" fill="var(--md-sys-color-primary-container)" />
          <rect x="42" y="33" width="24" height="34" rx="10" fill="var(--md-sys-color-surface-container-lowest)" />
          <path d="M50 44L60 50L50 56V44Z" fill="var(--md-sys-color-primary)" />
          <rect x="73" y="36" width="25" height="6" rx="3" fill="var(--md-sys-color-primary)" opacity="0.65" />
          <rect x="73" y="47" width="19" height="6" rx="3" fill="var(--md-sys-color-tertiary)" opacity="0.7" />
          <rect x="73" y="58" width="23" height="6" rx="3" fill="var(--md-sys-color-secondary)" opacity="0.65" />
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
