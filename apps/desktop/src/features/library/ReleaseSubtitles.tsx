import { Download } from 'lucide-react'
import { useRef, useState } from 'react'
import { api, errorMessage } from '@/shared/api/client'
import type { SubtitleResult } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSpinner } from '@/shared/material'
import { saveSubtitle } from './subtitleDownload'

export function ReleaseSubtitles({
  releaseId,
  t,
}: {
  releaseId: string
  t: (key: TranslationKey, params?: Record<string, string>) => string
}) {
  const [results, setResults] = useState<SubtitleResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [downloaded, setDownloaded] = useState('')
  const inFlight = useRef(false)

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFailure('')
    setDownloaded('')
    try {
      await action()
    } catch (error) {
      setFailure(errorMessage(error))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const search = () =>
    void run(async () => {
      setResults(await api({ type: 'release_subtitles', args: { release_id: releaseId } }))
    })
  const download = (fileId: number) =>
    void run(async () => {
      const file = await api({ type: 'download_release_subtitle', args: { release_id: releaseId, file_id: fileId } })
      saveSubtitle(file)
      setDownloaded(file.file_name)
    })

  return (
    <div className="review-subtitles">
      <MdButton variant="outlined" disabled={busy} onClick={search}>
        {t('releaseSubtitles')}
      </MdButton>
      {busy && <MdSpinner aria-label={t('working')} />}
      {failure && (
        <MdBanner tone="error">
          <span role="alert">{failure}</span>
        </MdBanner>
      )}
      {results?.length === 0 && <p role="status">{t('releaseSubtitlesEmpty')}</p>}
      {!!results?.length && (
        <ul>
          {results.map(({ file_id, file_name }) => (
            <li key={file_id}>
              <MdButton variant="text" icon={<Download size={15} />} disabled={busy} onClick={() => download(file_id)}>
                {t('subtitleDownloadFile', { name: file_name })}
              </MdButton>
            </li>
          ))}
        </ul>
      )}
      {downloaded && <p role="status">{t('subtitleDownloaded', { name: downloaded })}</p>}
    </div>
  )
}
