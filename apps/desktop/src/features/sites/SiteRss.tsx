import { Rss } from 'lucide-react'
import type { SiteRssOptions, SiteRssPreview } from '@/shared/api/generated'
import { MdButton, MdCheckbox, MdField, MdSpinner, MdTextField } from '@/shared/material'
import { SiteDialog, SiteError, type SiteTranslate } from './SiteDialog'

export function SiteRss({
  disabled,
  busy,
  active,
  open,
  title,
  hint,
  preview,
  options,
  error,
  notice,
  change,
  start,
  cancel,
  close,
  save,
  t,
}: {
  disabled: boolean
  busy: boolean
  active: boolean
  open: boolean
  title: string
  hint: string
  preview: SiteRssPreview | null
  options: SiteRssOptions
  error: string
  notice: string
  change: (patch: Partial<SiteRssOptions>) => void
  start: () => void
  cancel: () => void
  close: () => void
  save: () => void
  t: SiteTranslate
}) {
  return (
    <>
      <MdButton variant="tonal" icon={<Rss size={15} />} disabled={disabled || busy || active} onClick={start}>
        {t('siteRssGenerate')}
      </MdButton>
      {error && !open && (
        <div className="site-row-feedback">
          <SiteError>{error}</SiteError>
        </div>
      )}
      {notice && (
        <p className="site-row-feedback" role="status">
          {notice}
        </p>
      )}
      {open && (
        <SiteDialog
          title={title}
          busy={busy || active}
          close={close}
          submit={save}
          t={t}
          actions={
            <>
              <MdButton
                type="button"
                variant="text"
                disabled={busy}
                onClick={() => {
                  if (!busy) (active ? cancel : close)()
                }}
              >
                {t(active ? 'cancelJob' : 'siteRssDiscard')}
              </MdButton>
              {preview && (
                <MdButton type="submit" variant="filled" disabled={busy || !options.name.trim()}>
                  {t('siteRssSave')}
                </MdButton>
              )}
            </>
          }
        >
          {active && (
            <>
              <div role="status" className="site-row-actions">
                <MdSpinner aria-label={t('siteRssRunning')} />
                <span>{t('siteRssRunning')}</span>
              </div>
              <p className="site-secondary">{hint}</p>
            </>
          )}
          {error && <SiteError>{error}</SiteError>}
          {preview && (
            <>
              <p>{preview.item_count ? t('siteRssCount', { count: preview.item_count }) : t('siteRssEmpty')}</p>
              {!!preview.samples.length && (
                <ul className="site-rss-samples">
                  {preview.samples.map((sample, index) => (
                    <li key={index}>{sample}</li>
                  ))}
                </ul>
              )}
              {preview.existing_feed && <p>{t('siteRssReplacing', { name: preview.existing_feed.name })}</p>}
              <p className="site-secondary">{t('siteRssPrivate')}</p>
              <fieldset className="site-editor-fields" disabled={busy}>
                <div className="site-field-grid">
                  <MdTextField
                    label={t('siteRssName')}
                    value={options.name}
                    maxLength={160}
                    required
                    onValueChange={(value) => change({ name: value })}
                  />
                  <MdTextField
                    label={t('siteRssInterval')}
                    type="number"
                    min={5}
                    max={10080}
                    required
                    value={Number.isNaN(options.interval_minutes) ? '' : String(options.interval_minutes)}
                    onValueChange={(value) => change({ interval_minutes: value ? Number(value) : Number.NaN })}
                  />
                </div>
                <MdField hint={t('siteRssEnableHint')}>
                  <MdCheckbox
                    checked={options.enabled}
                    label={t('siteRssEnabled')}
                    onChange={(checked) => change({ enabled: checked })}
                  />
                </MdField>
              </fieldset>
            </>
          )}
        </SiteDialog>
      )}
    </>
  )
}
