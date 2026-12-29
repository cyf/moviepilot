import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { Download, TorrentContent } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdCheckbox, MdDialog, MdSpinner } from '@/shared/material'
import './torrent-files.css'

export type TorrentSelection = Pick<Download, 'hash' | 'name'> & { downloaderId: string }

const wantedFiles = (content: TorrentContent) =>
  content.files.filter(({ priority }) => priority > 0).map(({ index }) => index)

export function TorrentFiles({
  selection,
  close,
  busyChange,
  refresh,
  locale,
  t,
}: {
  selection: TorrentSelection | null
  close: () => void
  busyChange: (value: boolean) => void
  refresh: () => void
  locale: string
  t: (key: TranslationKey) => string
}) {
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [content, setContent] = useState<TorrentContent | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [failure, setFailure] = useState<unknown>(null)
  const [reload, setReload] = useState(0)
  const percent = new Intl.NumberFormat(locale, { style: 'percent' })

  useEffect(() => {
    if (!selection) return
    let active = true
    busyRef.current = true
    setBusy(true)
    busyChange(true)
    setContent(null)
    setFailure(null)
    const { hash, downloaderId } = selection
    void api({
      type: 'torrent_content',
      args: { hash, downloader_id: downloaderId === 'legacy' ? null : downloaderId },
    })
      .then((result) => {
        if (!active) return
        setContent(result)
        setSelected(wantedFiles(result))
      })
      .catch((error: unknown) => {
        if (active) setFailure(error)
      })
      .finally(() => {
        if (!active) return
        busyRef.current = false
        setBusy(false)
        busyChange(false)
      })
    return () => {
      active = false
    }
  }, [selection, reload, busyChange])

  async function apply() {
    if (!selection || !content || !selected.length || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    busyChange(true)
    setFailure(null)
    try {
      const updated = await api({
        type: 'set_torrent_content',
        args: {
          hash: selection.hash,
          revision: content.revision,
          wanted: [...selected].sort((left, right) => left - right),
          confirmed: true,
          downloader_id: selection.downloaderId === 'legacy' ? null : selection.downloaderId,
        },
      })
      setContent(updated)
      setSelected(wantedFiles(updated))
      refresh()
    } catch (error) {
      setContent(null)
      setFailure(error)
    } finally {
      busyRef.current = false
      setBusy(false)
      busyChange(false)
    }
  }

  function dismiss() {
    if (busyRef.current) return
    setContent(null)
    setFailure(null)
    close()
  }

  return (
    <MdDialog
      open={selection !== null}
      onClose={dismiss}
      title={t('torrentFilesTitle')}
      closeLabel={t('close')}
      className="torrent-file-dialog"
      actions={
        <>
          <MdButton variant="text" disabled={busy} onClick={dismiss}>
            {t('cancel')}
          </MdButton>
          {failure != null && !content ? (
            <MdButton variant="filled" disabled={busy} onClick={() => setReload((value) => value + 1)}>
              {t('torrentFilesReload')}
            </MdButton>
          ) : (
            <MdButton variant="filled" disabled={busy || !content || !selected.length} onClick={() => void apply()}>
              {t('torrentFilesApply')}
            </MdButton>
          )}
        </>
      }
    >
      <div className="torrent-file-content">
        <p className="torrent-file-name">{selection?.name}</p>
        {content && <p className="helper">{t('torrentFilesHint')}</p>}
        {selection && (busy || (!content && failure == null)) && (
          <MdSpinner className="torrent-file-loading" aria-label={t('working')} />
        )}
        {failure != null && <MdBanner tone="error">{errorMessage(failure)}</MdBanner>}
        {content && (
          <ul className="torrent-files">
            {content.files.map((file) => (
              <li key={file.index}>
                <MdCheckbox
                  label={file.name}
                  checked={selected.includes(file.index)}
                  disabled={busy}
                  onChange={(checked) =>
                    setSelected((current) =>
                      checked ? [...current, file.index] : current.filter((index) => index !== file.index),
                    )
                  }
                />
                {file.progress_percent != null && (
                  <span className="file-progress">{percent.format(file.progress_percent / 100)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </MdDialog>
  )
}
