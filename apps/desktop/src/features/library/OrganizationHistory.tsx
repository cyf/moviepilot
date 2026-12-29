import { RotateCw, Search, Trash2, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { storageRootLabel, storageTransferDestinations } from '@/features/storage/format'
import TransferDialog from '@/features/storage/TransferDialog'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { OrganizationHistory as History, OrganizationHistorySources, StorageRoot } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdSpinner,
  MdTextField,
  PosterArtwork,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import './organization-history.css'

type Props = {
  day: string | null
  revision: number
  clearDay: () => void
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
  locale: string
}
type Request = { day: string | null; page: number; query: string; attempt: number }
type Response = { request: Request; revision: number; value?: History; error?: unknown }

export function OrganizationHistory({ day, revision, clearDay, t, locale }: Props) {
  const heading = useId()
  const [query, setQuery] = useState('')
  const [request, setRequest] = useState<Request>({ day, query: '', page: 1, attempt: 0 })
  const [selected, setSelected] = useState<string[]>([])
  if (request.day !== day) {
    setRequest({ ...request, day, page: 1 })
    setSelected([])
  }
  const [response, setResponse] = useState<Response>()
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<unknown>(null)
  const [opening, setOpening] = useState(false)
  const [transfer, setTransfer] = useState<{
    sources: OrganizationHistorySources
    destinations: StorageRoot[]
    historyIds: string[]
  }>()
  const [transferError, setTransferError] = useState<unknown>()
  const [queued, setQueued] = useState(false)

  useEffect(() => {
    if (!desktop || request.day !== day) return
    let active = true
    const args = { day, query: request.query || null, page: request.page }
    void api({ type: 'organization_history', args })
      .then((value) => {
        if (!Array.isArray(value?.items)) throw new Error('Invalid organization history')
        if (active) setResponse({ request, revision, value })
      })
      .catch((error: unknown) => {
        if (active) setResponse({ request, revision, error })
      })
    return () => {
      active = false
    }
  }, [day, request, revision])

  const ready = response?.request === request && response.revision === revision
  const loading = desktop && !ready
  const history = response?.request.day === day ? response?.value : undefined
  const selection = history?.items.filter((item) => selected.includes(item.id)) ?? []
  const ids = selection.map((item) => item.id)
  const canTransfer = !!selection.length && selection.every((item) => item.source && item.kind !== 'music')
  const busy = loading || removing || opening
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })

  function show(next: Request) {
    setSelected([])
    setRemoveError(null)
    setTransferError(undefined)
    setQueued(false)
    setRequest(next)
  }

  async function organizeAgain() {
    if (busy || !canTransfer) return
    setOpening(true)
    setTransferError(undefined)
    setQueued(false)
    try {
      const [sources, roots] = await Promise.all([
        api({ type: 'organization_history_sources', args: { ids } }),
        api({ type: 'storage_roots' }),
      ])
      const destinations = storageTransferDestinations(roots)
      if (!destinations.length) throw { code: 'storage_unavailable' }
      setTransfer({ sources, destinations, historyIds: ids })
    } catch (error) {
      setTransferError(error)
    } finally {
      setOpening(false)
    }
  }

  async function removeRecords() {
    if (busy || !ids.length || !window.confirm(t('organizationHistoryRemoveConfirm'))) return
    setRemoving(true)
    setRemoveError(null)
    try {
      await api({ type: 'remove_organization_history', args: { ids, confirmed: true } })
      show({ ...request, attempt: request.attempt + 1 })
    } catch (error) {
      setRemoveError(error)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <MdCard variant="elevated" padding="lg" className="organization-history">
      <h2 id={heading}>{t('organizationHistory')}</h2>
      <form
        className="history-search"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) show({ day, query: query.trim(), page: 1, attempt: request.attempt + 1 })
        }}
      >
        <MdTextField
          label={t('organizationHistoryQuery')}
          type="search"
          maxLength={200}
          value={query}
          leadingIcon={<Search size={16} />}
          onValueChange={setQuery}
        />
        <MdButton type="submit" variant="filled" icon={<Search size={15} />} disabled={busy}>
          {t('searchAction')}
        </MdButton>
        {!!history?.items.length && (
          <>
            <MdButton
              type="button"
              variant="tonal"
              icon={<RotateCw size={15} />}
              disabled={busy || !canTransfer}
              onClick={organizeAgain}
            >
              {t('organizationHistoryOrganizeAgain')}
            </MdButton>
            <MdButton
              type="button"
              variant="outlined"
              icon={<Trash2 size={15} />}
              disabled={busy || !ids.length}
              onClick={removeRecords}
            >
              {t('organizationHistoryRemove')}
            </MdButton>
          </>
        )}
        {day && (
          <MdButton type="button" variant="text" icon={<X size={15} />} disabled={busy} onClick={clearDay}>
            {t('organizationHistoryClearDate', { day })}
          </MdButton>
        )}
      </form>
      {loading && !history && (
        <div role="status" className="history-loading">
          <MdSpinner aria-label={t('loading')} />
          <span>{t('loading')}</span>
        </div>
      )}
      {ready && response?.error != null && (
        <MdBanner tone="error">
          <span role="alert">{errorMessage(response.error)}</span>
        </MdBanner>
      )}
      {removeError != null && (
        <MdBanner tone="error">
          <span role="alert">{errorMessage(removeError)}</span>
        </MdBanner>
      )}
      {transferError != null && (
        <MdBanner tone="error">
          <span role="alert">{errorMessage(transferError)}</span>
        </MdBanner>
      )}
      {queued && (
        <MdBanner tone="success">
          <span role="status">{t('statusQueued')}</span>
        </MdBanner>
      )}
      {history && !history.items.length && (
        <EmptyIllustration kind="library" description={t('organizationHistoryEmpty')} />
      )}
      {history && history.items.length > 0 && (
        <div className="table-wrap">
          <table className="mp-history-table" aria-labelledby={heading}>
            <thead>
              <tr>
                <th className="history-select">
                  <MdCheckbox
                    aria-label={t('organizationHistorySelectPage')}
                    checked={ids.length === history.items.length}
                    indeterminate={ids.length > 0 && ids.length < history.items.length}
                    disabled={busy}
                    onChange={(checked) => setSelected(checked ? history.items.map((item) => item.id) : [])}
                  />
                </th>
                <th>{t('organizationHistoryTitle')}</th>
                <th>{t('source')}</th>
                <th>{t('destination')}</th>
                <th>{t('organizationHistoryDate')}</th>
              </tr>
            </thead>
            <tbody>
              {history.items.map((item) => (
                <tr key={item.id}>
                  <td className="history-select">
                    <MdCheckbox
                      aria-label={t('organizationHistorySelect', { title: item.title })}
                      checked={selected.includes(item.id)}
                      disabled={busy}
                      onChange={(checked) =>
                        setSelected((current) =>
                          checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <div className="history-title-cell">
                      <div className="history-poster-thumb">
                        <PosterArtwork
                          title={item.title}
                          kind={item.kind === 'tv' ? 'tv' : item.kind === 'movie' ? 'movie' : undefined}
                        />
                      </div>
                      <span>{item.title}</span>
                    </div>
                  </td>
                  <td>{item.source ? displayPath(item.source) : '—'}</td>
                  <td>{displayPath(item.destination)}</td>
                  <td>
                    <time dateTime={item.organized_at}>{date.format(new Date(item.organized_at))}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history && history.pages > 1 && (
        <nav className="library-pagination" aria-labelledby={heading}>
          <MdButton
            variant="outlined"
            disabled={busy || history.page <= 1}
            onClick={() => show({ ...request, page: history.page - 1 })}
          >
            {t('previousPage')}
          </MdButton>
          <span>{t('organizationHistoryPage', { page: history.page, pages: history.pages })}</span>
          <MdButton
            variant="outlined"
            disabled={busy || history.page >= history.pages}
            onClick={() => show({ ...request, page: history.page + 1 })}
          >
            {t('nextPage')}
          </MdButton>
        </nav>
      )}
      {transfer && (
        <TransferDialog
          source={transfer.sources.root}
          entry={transfer.sources.entries[0]}
          additionalEntries={transfer.sources.entries.length > 1 ? transfer.sources.entries.slice(1) : undefined}
          organizeByDefault
          historyIds={transfer.historyIds}
          destinations={transfer.destinations}
          rootLabel={(root) => storageRootLabel(root, t)}
          onClose={() => setTransfer(undefined)}
          onSaved={() => {
            setTransfer(undefined)
            setSelected([])
            setQueued(true)
          }}
        />
      )}
    </MdCard>
  )
}
