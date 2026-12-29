import { useId, useState } from 'react'
import type { PostprocessPolicy } from '@/shared/api/generated'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdSwitch, MdTextarea, MdTextField } from '@/shared/material'
import './automation.css'

export function AutomationFields({
  policy,
  interval,
  setPolicy,
  setInterval,
}: {
  policy: PostprocessPolicy
  interval: number
  setPolicy: (value: PostprocessPolicy) => void
  setInterval: (value: number) => void
}) {
  const { t } = useTranslation()
  const enabledId = useId()
  const scrapeId = useId()
  const subtitleId = useId()
  const tvSubtitleId = useId()
  const artworkId = useId()
  const intervalId = useId()
  const [emptyInterval, setEmptyInterval] = useState<number>()

  return (
    <>
      <section className="automation-section" aria-labelledby="processing-heading">
        <h2 id="processing-heading">{t('postprocessing')}</h2>
        <div className="automation-setting">
          <div className="automation-setting-label">
            <label htmlFor={enabledId}>{t('autoOrganization')}</label>
            <p id={`${enabledId}-hint`}>{t('autoOrganizationHint')}</p>
          </div>
          <MdSwitch
            id={enabledId}
            aria-label={t('autoOrganization')}
            checked={policy.enabled}
            onChange={(checked) => setPolicy({ ...policy, enabled: checked })}
          />
        </div>
        <div className="automation-setting">
          <label htmlFor={scrapeId}>{t('autoScraping')}</label>
          <MdSwitch
            id={scrapeId}
            aria-label={t('autoScraping')}
            checked={policy.scrape}
            disabled={!policy.enabled}
            onChange={(checked) => setPolicy({ ...policy, scrape: checked, artwork: checked && policy.artwork })}
          />
        </div>
        <div className="automation-setting">
          <label htmlFor={artworkId}>{t('autoArtwork')}</label>
          <MdSwitch
            id={artworkId}
            aria-label={t('autoArtwork')}
            checked={policy.artwork}
            disabled={!policy.enabled || !policy.scrape}
            onChange={(checked) => setPolicy({ ...policy, artwork: checked })}
          />
        </div>
        <div className="automation-setting">
          <label htmlFor={subtitleId}>{t('autoSiteSubtitles')}</label>
          <MdSwitch
            id={subtitleId}
            aria-label={t('autoSiteSubtitles')}
            checked={policy.site_subtitles ?? false}
            disabled={!policy.enabled}
            onChange={(checked) => setPolicy({ ...policy, site_subtitles: checked })}
          />
        </div>
        <div className="automation-setting">
          <label htmlFor={tvSubtitleId}>{t('autoSiteTvSubtitles')}</label>
          <MdSwitch
            id={tvSubtitleId}
            aria-label={t('autoSiteTvSubtitles')}
            checked={policy.site_tv_subtitles ?? false}
            disabled={!policy.enabled}
            onChange={(checked) => setPolicy({ ...policy, site_tv_subtitles: checked })}
          />
        </div>
        {policy.scrape && (
          <MdTextarea
            containerClassName="automation-template"
            label={t('autoSeriesDirectory')}
            hint={t('autoSeriesHint')}
            value={policy.tv_series_directory}
            rows={2}
            maxLength={4096}
            spellCheck={false}
            onValueChange={(value) => setPolicy({ ...policy, tv_series_directory: value })}
          />
        )}
      </section>
      <div className="automation-setting automation-interval">
        <div className="automation-setting-label">
          <label htmlFor={intervalId}>{t('subscriptionSystemInterval')}</label>
          <p id={`${intervalId}-hint`}>{t('subscriptionSystemIntervalHint')}</p>
        </div>
        <MdTextField
          id={intervalId}
          containerClassName="automation-interval-field"
          type="number"
          min={1}
          max={8760}
          step={1}
          required
          aria-describedby={`${intervalId}-hint`}
          value={emptyInterval === interval ? '' : String(interval)}
          onValueChange={(value) => {
            setEmptyInterval(value === '' ? interval : undefined)
            if (value !== '') setInterval(Number(value))
          }}
        />
      </div>
    </>
  )
}
