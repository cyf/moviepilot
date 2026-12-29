import { Search } from 'lucide-react'
import { ClassificationDetails } from '@/features/classification/ClassificationDetails'
import type { Media, OrganizationPlan } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdDialog, MdRadio, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import { PlanReview } from './PlanReview'
import './organize-download.css'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
const mediaKey = (item: Media) => `${item.kind}:${item.id}`

export function OrganizeDownload({
  name,
  downloader,
  query,
  kind,
  media,
  matches,
  searched,
  plan,
  searching,
  previewing,
  executing,
  failure,
  minimumSize,
  changeMinimumSize,
  changeQuery,
  changeKind,
  select,
  search,
  preview,
  edit,
  execute,
  close,
  t,
}: {
  name: string | null
  downloader: string
  query: string
  kind: string
  media: Media | null
  matches: Media[]
  searched: boolean
  plan: OrganizationPlan | null
  searching: boolean
  previewing: boolean
  executing: boolean
  failure: string
  minimumSize: string
  changeMinimumSize: (value: string) => void
  changeQuery: (value: string) => void
  changeKind: (value: string) => void
  select: (media: Media) => void
  search: () => void
  preview: (minimumSize: number | null) => void
  edit: () => void
  execute: () => void
  close: () => void
  t: Translate
}) {
  const hasCollision = !!plan?.entries.some(({ collision }) => collision)
  const size = Number(minimumSize)
  const validSize = Number.isInteger(size) && size >= 0 && size <= 4294967295
  return (
    <MdDialog
      open={name !== null}
      onClose={() => {
        if (!executing) close()
      }}
      title={t('organizeTitle')}
      size="lg"
      closeLabel={t('close')}
      actions={
        <>
          <MdButton variant="text" disabled={executing} onClick={plan ? edit : close}>
            {t('cancel')}
          </MdButton>
          <MdButton
            variant="filled"
            disabled={plan ? hasCollision || executing : !media || !validSize || searching || previewing}
            onClick={plan ? execute : () => preview(size || null)}
          >
            {t(executing || previewing ? 'working' : plan ? 'confirmOrganization' : 'previewFiles')}
          </MdButton>
        </>
      }
    >
      <div className="organize-download-content">
        <div className="organize-download-subject">
          <strong>{name}</strong>
          <p>
            {t('downloader')} · {downloader}
          </p>
        </div>
        {failure && <MdBanner tone="error">{failure}</MdBanner>}
        {plan ? (
          <>
            {media && (
              <p className="organize-matched-title">
                {media.title} {media.year}
              </p>
            )}
            <ClassificationDetails snapshot={plan.classification} t={t} />
            <PlanReview plan={plan} t={t} />
          </>
        ) : (
          <>
            <form
              className="organize-media-search"
              onSubmit={(event) => {
                event.preventDefault()
                if (query.trim() && !searching && !previewing) search()
              }}
            >
              <MdTextField label={t('searchMedia')} value={query} disabled={previewing} onValueChange={changeQuery} />
              <MdSelect label={t('sourceKind')} value={kind} disabled={previewing} onValueChange={changeKind}>
                <option value="movie">{t('movies')}</option>
                <option value="tv">{t('tv')}</option>
              </MdSelect>
              <MdButton
                type="submit"
                variant="tonal"
                icon={<Search size={16} />}
                disabled={!query.trim() || searching || previewing}
              >
                {t('searchAction')}
              </MdButton>
            </form>
            {searching && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MdSpinner aria-label={t('working')} />
                <span>{t('working')}</span>
              </div>
            )}
            {!searching && searched && matches.length === 0 && <p role="status">{t('noResults')}</p>}
            {media && !matches.some((item) => mediaKey(item) === mediaKey(media)) && (
              <p className="organize-matched-title">
                {media.title} {media.year}
              </p>
            )}
            {matches.length > 0 && (
              <div className="mp-radio-group organize-media-matches" role="radiogroup" aria-label={t('identifyMedia')}>
                {matches.map((item) => (
                  <MdRadio
                    key={mediaKey(item)}
                    name="organize-media-match"
                    value={mediaKey(item)}
                    checked={media ? mediaKey(media) === mediaKey(item) : false}
                    disabled={previewing}
                    onSelect={(value) => {
                      const match = matches.find((entry) => mediaKey(entry) === value)
                      if (match) select(match)
                    }}
                    label={
                      <span className="organize-media-match">
                        {item.poster && <img src={item.poster} alt="" loading="lazy" />}
                        <span>
                          <strong>{item.title}</strong>
                          {item.year && <span> {item.year}</span>}
                        </span>
                      </span>
                    }
                  />
                ))}
              </div>
            )}
            <MdTextField
              label={t('organizeMinimumSize')}
              type="number"
              min={0}
              max={4294967295}
              value={minimumSize}
              disabled={previewing}
              onValueChange={changeMinimumSize}
            />
          </>
        )}
      </div>
    </MdDialog>
  )
}
