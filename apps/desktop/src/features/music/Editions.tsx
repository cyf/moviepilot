import { Check } from 'lucide-react'
import type { MusicRelease, MusicReleasePage } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdButton } from '@/shared/material'
import { MusicFeedback, MusicPagination, type TranslateMusic } from './DetailControls'

export function Editions({
  selected,
  result,
  busy,
  error,
  load,
  retry,
  select,
  t,
}: {
  selected: MusicRelease | null
  result: MusicReleasePage | null
  busy: boolean
  error: string
  load: (page: number) => void
  retry: () => void
  select: (edition: MusicRelease) => void
  t: TranslateMusic
}) {
  const title = t('musicEditions')
  const facts: [TranslationKey, string | null][] = selected
    ? [
        ['musicEditionDate', selected.date],
        ['musicEditionCountry', selected.country],
        ['musicEditionFormats', selected.formats.join(' · ')],
        ['musicEditionStatus', selected.status],
        ['musicEditionPackaging', selected.packaging],
        ['musicTrackList', selected.track_count == null ? null : t('musicTracks', { count: selected.track_count })],
        ['musicEditionId', selected.id],
      ]
    : []

  return (
    <section className="music-detail-section" aria-label={title} aria-busy={busy}>
      <h3>{title}</h3>
      {selected && (
        <div className="music-edition-current">
          <h4>{t('musicSelectedEdition')}</h4>
          <dl>
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div className={label === 'musicEditionId' ? 'music-edition-identifier' : undefined} key={label}>
                  <dt>{t(label)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </div>
      )}
      <MusicFeedback loading={busy} error={error} retry={retry} t={t} />
      {result?.releases.length ? (
        <ul className="music-detail-list">
          {result.releases.map((edition) => {
            const active = edition.id === selected?.id
            const description = [edition.title, edition.date, edition.country, ...edition.formats, edition.id]
              .filter(Boolean)
              .join(' · ')
            const details = [
              edition.date,
              edition.country,
              ...edition.formats,
              edition.status,
              edition.packaging,
              edition.track_count == null ? null : t('musicTracks', { count: edition.track_count }),
            ].filter(Boolean)
            return (
              <li key={edition.id}>
                <MdButton
                  className={active ? 'music-edition-row active' : 'music-edition-row'}
                  variant="outlined"
                  aria-pressed={active}
                  aria-label={t('musicSelectEdition', { name: description })}
                  onClick={() => select(edition)}
                >
                  <span className="music-detail-row-copy">
                    <strong>{edition.title}</strong>
                    {!!details.length && <small>{details.join(' · ')}</small>}
                    <small className="music-detail-id">{edition.id}</small>
                  </span>
                  {active && <Check size={16} className="music-edition-check" aria-hidden />}
                </MdButton>
              </li>
            )
          })}
        </ul>
      ) : (
        !busy && !error && <EmptyIllustration kind="music" title={t('musicNoEditions')} />
      )}
      {result && (
        <MusicPagination page={result.page} pages={result.pages} label={title} disabled={busy} change={load} t={t} />
      )}
    </section>
  )
}
