import { errorMessage } from '@/shared/api/client'
import type { DownloaderConnections } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdButton, MdSelect, MdTextField } from '@/shared/material'
import { displayPath } from '@/shared/path'
import './destination-fields.css'

type Translate = (key: TranslationKey, params?: Record<string, string>) => string

export function DownloaderTarget({
  selected,
  instances,
  siteRouting,
  hint,
  showHint = true,
  failure,
  change,
  retry,
  t,
}: {
  selected: string | null
  instances: DownloaderConnections['instances']
  siteRouting?: boolean
  hint?: string
  showHint?: boolean
  failure: unknown
  change: (id: string | null) => void
  retry: () => void
  t: Translate
}) {
  return (
    <div className="downloader-target">
      <MdSelect
        label={t('downloaderTarget')}
        hint={showHint ? (hint ?? t(siteRouting ? 'downloaderSiteHint' : 'downloaderTargetHint')) : undefined}
        value={selected ?? ''}
        onValueChange={(value) => change(value || null)}
      >
        <option value="">{t(siteRouting ? 'downloaderSiteInherit' : 'downloaderInherit')}</option>
        <option value="legacy">{t('downloaderLegacy')}</option>
        {instances.map(({ config }) => (
          <option key={config.id} value={config.id} disabled={!config.enabled}>
            {config.enabled ? config.name : `${config.name} (${t('disabled')})`}
          </option>
        ))}
        {selected && selected !== 'legacy' && !instances.some(({ config }) => config.id === selected) && (
          <option value={selected} disabled>
            {t('downloaderUnavailable')}
          </option>
        )}
      </MdSelect>
      {failure != null && (
        <MdBanner
          tone="error"
          actions={
            <MdButton variant="text" type="button" onClick={retry}>
              {t('browseRetry')}
            </MdButton>
          }
        >
          {errorMessage(failure)}
        </MdBanner>
      )}
    </div>
  )
}

export function DestinationDirectory({
  directory,
  inherited,
  systemDefault,
  routedDefault,
  change,
  t,
}: {
  directory?: string | null
  inherited?: string | null
  systemDefault?: boolean
  routedDefault?: boolean
  change: (directory: string | null) => void
  t: Translate
}) {
  const label = t(systemDefault ? 'downloadDefaultDirectory' : 'downloadDirectory')
  const effectiveDirectory = routedDefault
    ? t('downloadDirectoryRoutedDefault')
    : systemDefault || inherited === null
      ? t('downloadDirectoryProviderDefault')
      : inherited
        ? t('downloadDirectoryInherited', { directory: displayPath(inherited) })
        : t('downloadDirectorySettingsDefault')
  return (
    <MdTextField
      containerClassName="download-directory full-width"
      label={label}
      hint={
        <>
          {!directory && <span>{effectiveDirectory}</span>}
          <span>{t('downloadDirectoryHint')}</span>
        </>
      }
      value={displayPath(directory ?? '')}
      placeholder={t('downloadDirectoryExample')}
      maxLength={4096}
      spellCheck={false}
      autoComplete="off"
      onValueChange={(value) => change(value || null)}
    />
  )
}
