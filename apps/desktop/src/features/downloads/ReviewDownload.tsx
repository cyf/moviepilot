import { CategoryPicker } from '@/features/classification/CategoryPicker'
import { ReleaseSubtitles } from '@/features/library/ReleaseSubtitles'
import type { DownloaderConnections } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdDialog, MdSpinner } from '@/shared/material'
import { DestinationDirectory, DownloaderTarget } from './DestinationFields'
import './review-download.css'

type Translate = (key: TranslationKey, params?: Record<string, string>) => string
export type DownloadReviewItem = {
  id: string
  name: string
  metadata: string[]
  subtitles: boolean
}

export function ReviewDownload({
  item,
  downloaderName,
  instances,
  target,
  directory,
  inheritedDirectory,
  category,
  categoryKind,
  checking,
  submitting,
  ready,
  registryFailure,
  destinationFailure,
  submissionFailure,
  changeTarget,
  changeDirectory,
  changeCategory,
  reloadRegistry,
  reviewDestination,
  close,
  submit,
  t,
}: {
  item: DownloadReviewItem | null
  downloaderName: string
  instances: DownloaderConnections['instances']
  target: string | null
  directory: string | null
  inheritedDirectory?: string | null
  category: string | null
  categoryKind?: string
  checking: boolean
  submitting: boolean
  ready: boolean
  registryFailure: unknown
  destinationFailure: string
  submissionFailure: string
  changeTarget: (value: string | null) => void
  changeDirectory: (value: string | null) => void
  changeCategory: (value: string | null) => void
  reloadRegistry: () => void
  reviewDestination: () => void
  close: () => void
  submit: () => void
  t: Translate
}) {
  return (
    <MdDialog
      open={!!item}
      onClose={() => {
        if (!submitting) close()
      }}
      title={t('confirmDownload', { downloader: downloaderName })}
      closeLabel={t('close')}
      className="review-download-dialog"
      actions={
        <>
          <MdButton variant="text" disabled={submitting} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton variant="filled" disabled={submitting || !ready} onClick={submit}>
            {t(submitting ? 'working' : 'sendDownload')}
          </MdButton>
        </>
      }
    >
      <div className="review-download-content">
        <div className="review-download-release">
          <strong>{item?.name}</strong>
          {!!item?.metadata.length && <p>{item.metadata.join(' · ')}</p>}
        </div>
        {item?.subtitles && <ReleaseSubtitles key={item.id} releaseId={item.id} t={t} />}
        <fieldset className="review-download-fields" disabled={submitting}>
          <DownloaderTarget
            selected={target}
            instances={instances}
            siteRouting
            showHint={false}
            failure={registryFailure}
            change={changeTarget}
            retry={reloadRegistry}
            t={t}
          />
          <DestinationDirectory directory={directory} inherited={inheritedDirectory} change={changeDirectory} t={t} />
          {categoryKind && <CategoryPicker kind={categoryKind} value={category} change={changeCategory} t={t} />}
        </fieldset>
        {checking && <MdSpinner aria-label={t('working')} />}
        {destinationFailure && (
          <MdBanner
            tone="error"
            actions={
              <MdButton variant="text" onClick={reviewDestination}>
                {t('downloaderReviewDestination')}
              </MdButton>
            }
          >
            {destinationFailure}
          </MdBanner>
        )}
        {submissionFailure && <MdBanner tone="error">{submissionFailure}</MdBanner>}
      </div>
    </MdDialog>
  )
}
