import { ArrowRight, MoreHorizontal, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  EmptyIllustration,
  MdBadge,
  MdButton,
  MdCard,
  MdDialog,
  MdIconButton,
  MdMenu,
  MdProgressBar,
  MdTab,
  MdTabs,
  MdTextField,
  PosterArtwork,
} from '@/shared/material'
import { backdrop, type DownloadRow, featuredTitle, posterUrl, type Title, titles } from './fixtures'
import { useLabels } from './messages'

function mediaName(locale: string, title: Title) {
  return locale === 'zh-Hans' ? title.chinese : title.title
}

function Poster({ title }: { title: Title }) {
  return <PosterArtwork src={posterUrl(title)} title={title.title} className="poster" />
}

export function Discovery({
  overview,
  onBrowse,
  downloads,
}: {
  overview: boolean
  onBrowse: () => void
  downloads: number
}) {
  const { t, locale } = useLabels()
  const [filter, setFilter] = useState<'all' | Title['kind']>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Title | null>(null)
  const visibleTitles = titles.filter((title) => {
    const needle = query.trim().toLocaleLowerCase(locale)
    return (
      (filter === 'all' || title.kind === filter) &&
      `${title.title} ${title.chinese}`.toLocaleLowerCase(locale).includes(needle)
    )
  })

  return (
    <>
      <div className="page-heading">
        <h1 tabIndex={-1}>{t(overview ? 'overview' : 'discover')}</h1>
        {overview ? (
          <MdButton variant="tonal" icon={<ArrowRight size={16} />} trailingIcon onClick={onBrowse}>
            {t('browse')}
          </MdButton>
        ) : (
          <MdTextField
            type="search"
            aria-label={t('catalogSearch')}
            placeholder={t('catalogSearch')}
            leadingIcon={<Search size={16} />}
            value={query}
            onValueChange={setQuery}
          />
        )}
      </div>
      {!overview && (
        <MdTabs
          className="page-tabs"
          activeIndex={['all', 'movies', 'tv'].indexOf(filter)}
          onChange={(index) => setFilter((['all', 'movies', 'tv'] as const)[index] ?? 'all')}
        >
          <MdTab active={filter === 'all'}>{t('all')}</MdTab>
          <MdTab active={filter === 'movies'}>{t('movies')}</MdTab>
          <MdTab active={filter === 'tv'}>{t('tv')}</MdTab>
        </MdTabs>
      )}
      {filter === 'all' && query.trim() === '' && (
        <section className="feature" aria-label={t('featured')}>
          <div className="feature-copy">
            <span>{t('featured')}</span>
            <h2>{mediaName(locale, featuredTitle)}</h2>
            <p>
              {locale === 'zh-Hans'
                ? '保罗与弗雷曼人并肩作战，决定阿拉基斯的未来。'
                : 'Paul Atreides joins the Fremen in the fight for Arrakis.'}
            </p>
            <MdButton
              variant="filled"
              icon={<ArrowRight size={16} />}
              trailingIcon
              onClick={() => setSelected(featuredTitle)}
            >
              {t('details')}
            </MdButton>
          </div>
          <img src={backdrop} className="feature-art" alt="" />
        </section>
      )}
      {overview && (
        <p className="overview-count">
          <strong>{downloads}</strong> {t('activeDownloads')}
        </p>
      )}
      <section className="catalog" aria-labelledby="popular-heading">
        <h2 id="popular-heading">{t('popular')}</h2>
        {visibleTitles.length ? (
          <div className="poster-grid">
            {visibleTitles.map((title) => (
              <button className="media-card" type="button" key={title.id} onClick={() => setSelected(title)}>
                <Poster title={title} />
                <strong>{mediaName(locale, title)}</strong>
                <span>
                  {title.year} · {t(title.kind)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <MdCard variant="outlined" padding="md">
            <EmptyIllustration kind="media" title={t('noMedia')} />
          </MdCard>
        )}
      </section>
      <MdDialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? mediaName(locale, selected) : ''}
        size="sm"
        actions={
          <MdButton variant="text" onClick={() => setSelected(null)}>
            {t('close')}
          </MdButton>
        }
      >
        {selected && (
          <div className="media-detail">
            <Poster key={selected.id} title={selected} />
            <span>
              {selected.year} · {t(selected.kind)}
            </span>
          </div>
        )}
      </MdDialog>
    </>
  )
}

export function Downloads({
  rows,
  setRows,
}: {
  rows: readonly DownloadRow[]
  setRows: (rows: readonly DownloadRow[]) => void
}) {
  const { t, locale } = useLabels()
  const [tab, setTab] = useState('active')
  const [query, setQuery] = useState('')
  const [removal, setRemoval] = useState<DownloadRow | null>(null)
  const titleFor = (id: DownloadRow['id']) => titles.find((title) => title.id === id) ?? featuredTitle
  const rowsToShow = rows.filter((row) => {
    const title = titleFor(row.id)
    return (
      (tab === 'history' || row.state !== 'complete') &&
      `${title.title} ${title.chinese} ${row.format}`
        .toLocaleLowerCase(locale)
        .includes(query.trim().toLocaleLowerCase(locale))
    )
  })

  function togglePause(row: DownloadRow) {
    if (row.state === 'complete') return
    const state = row.state === 'paused' ? 'downloading' : 'paused'
    setRows(rows.map((entry) => (entry.id === row.id ? { ...entry, state } : entry)))
  }

  return (
    <>
      <div className="page-heading">
        <h1 tabIndex={-1}>{t('downloads')}</h1>
        <MdTextField
          type="search"
          aria-label={t('searchDownloads')}
          placeholder={t('searchDownloads')}
          leadingIcon={<Search size={16} />}
          value={query}
          onValueChange={setQuery}
        />
      </div>
      <MdTabs
        className="page-tabs"
        activeIndex={tab === 'history' ? 1 : 0}
        onChange={(index) => setTab(index === 1 ? 'history' : 'active')}
      >
        <MdTab active={tab === 'active'}>{t('activeDownloads')}</MdTab>
        <MdTab active={tab === 'history'}>{t('downloadHistoryLabel')}</MdTab>
      </MdTabs>
      <MdCard variant="outlined" padding="none" className="surface table-frame">
        <table className="proto-table" aria-label={t(tab === 'active' ? 'activeDownloads' : 'downloadHistoryLabel')}>
          <thead>
            <tr>
              <th>{t('name')}</th>
              <th>{t('status')}</th>
              <th>{t('progress')}</th>
              <th>{t('speed')}</th>
              <th>{t('added')}</th>
              <th>
                <span className="visually-hidden">{t('actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rowsToShow.map((row) => {
              const title = titleFor(row.id)
              const name = mediaName(locale, title)
              const menuItems = [
                ...(row.state !== 'complete'
                  ? [
                      {
                        id: 'toggle',
                        label: t(row.state === 'paused' ? 'resumeDownload' : 'pauseDownload'),
                        onSelect: () => togglePause(row),
                      },
                    ]
                  : []),
                {
                  id: 'remove',
                  label: t('removeDownload'),
                  icon: <Trash2 size={14} />,
                  onSelect: () => setRemoval(row),
                },
              ]
              return (
                <tr key={row.id}>
                  <td>
                    <div className="download-file">
                      <Poster title={title} />
                      <div>
                        <strong>{name}</strong>
                        <span>{row.format}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <MdBadge
                      variant="tonal"
                      tone={row.state === 'complete' ? 'success' : row.state === 'paused' ? 'warning' : 'primary'}
                    >
                      {t(row.state)}
                    </MdBadge>
                  </td>
                  <td>
                    <div className="download-progress">
                      <MdProgressBar value={row.progress / 100} />
                      <span>{row.progress}%</span>
                    </div>
                  </td>
                  <td>{row.state === 'downloading' ? (row.speed ?? '—') : '—'}</td>
                  <td>
                    <time dateTime={row.added}>
                      {new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(new Date(row.added))}
                    </time>
                  </td>
                  <td>
                    <MdMenu
                      items={menuItems}
                      trigger={({ toggle }) => (
                        <MdIconButton
                          icon={<MoreHorizontal size={16} />}
                          aria-label={`${t('downloadActions')} · ${name}`}
                          onClick={toggle}
                        />
                      )}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rowsToShow.length && <EmptyIllustration kind="downloads" title={t('noDownloads')} />}
      </MdCard>
      <MdDialog
        open={removal !== null}
        onClose={() => setRemoval(null)}
        title={t('removeDownload')}
        size="sm"
        actions={
          <>
            <MdButton variant="text" onClick={() => setRemoval(null)}>
              {t('cancel')}
            </MdButton>
            <MdButton
              variant="filled"
              onClick={() => {
                if (removal) setRows(rows.filter((row) => row.id !== removal.id))
                setRemoval(null)
              }}
            >
              {t('confirmRemove')}
            </MdButton>
          </>
        }
      >
        {removal ? <p>{t('removeDescription', { name: mediaName(locale, titleFor(removal.id)) })}</p> : null}
      </MdDialog>
    </>
  )
}
