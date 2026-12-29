import { DownloaderTarget } from '@/features/downloads/DestinationFields'
import type { DownloaderConnections, NexusAccountTemplate, SiteConfig, SiteKind } from '@/shared/api/generated'
import { MdButton, MdCheckbox, MdField, MdSelect, MdTextField } from '@/shared/material'
import { SiteDialog, SiteError, type SiteTranslate } from './SiteDialog'

const urlExamples: Partial<Record<SiteKind, string>> = {
  mtorrent: 'https://api.m-team.cc',
  sunnypt: 'https://api.sunnypt.top/api/v1/mp',
  milkie: 'https://milkie.cc',
  yema: 'https://www.yemapt.org',
  hddolby: 'https://www.hddolby.com',
  rousi: 'https://rousi.pro',
  tnode: 'https://pt.example',
}
const numberText = (value: number) => (Number.isNaN(value) ? '' : String(value))

export function SiteEditor({
  draft,
  names,
  hint,
  apiUrl,
  apiKey,
  messagesDisabled,
  pagesDisabled,
  busy,
  error,
  credential,
  savedCredential,
  clearCredential,
  downloaders,
  downloaderFailure,
  loadDownloaders,
  change,
  changeCredential,
  changeClear,
  close,
  save,
  t,
}: {
  draft: SiteConfig
  names: Readonly<Record<SiteKind, string>>
  hint: string
  apiUrl: boolean
  apiKey: boolean
  messagesDisabled: boolean
  pagesDisabled: boolean
  busy: boolean
  error: string
  credential: string
  savedCredential: boolean
  clearCredential: boolean
  downloaders: DownloaderConnections['instances']
  downloaderFailure: unknown
  loadDownloaders: () => void
  change: (patch: Partial<SiteConfig>) => void
  changeCredential: (value: string) => void
  changeClear: (value: boolean) => void
  close: () => void
  save: () => void
  t: SiteTranslate
}) {
  const number = (value: string) => (value === '' ? Number.NaN : Number(value))
  return (
    <SiteDialog
      title={t(draft.id ? 'siteEditTitle' : 'siteAdd')}
      busy={busy}
      close={close}
      submit={save}
      t={t}
      actions={
        <>
          <MdButton type="button" variant="text" disabled={busy} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton type="submit" variant="filled" disabled={busy}>
            {t(busy ? 'saving' : 'save')}
          </MdButton>
        </>
      }
    >
      {error && <SiteError>{error}</SiteError>}
      <fieldset className="site-editor-fields" disabled={busy}>
        <div className="site-field-grid">
          <MdTextField
            label={t('siteName')}
            value={draft.name}
            maxLength={160}
            required
            onValueChange={(value) => change({ name: value })}
          />
          <MdSelect
            label={t('siteType')}
            value={draft.kind}
            onValueChange={(value) => change({ kind: value as SiteKind })}
          >
            {Object.entries(names).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </MdSelect>
        </div>
        <MdTextField
          label={t(apiUrl ? 'siteApiUrl' : 'serviceUrl')}
          hint={hint}
          type="url"
          value={draft.url}
          placeholder={urlExamples[draft.kind] ?? 'https://tracker.example'}
          required
          maxLength={2048}
          onValueChange={(value) => change({ url: value })}
        />
        <MdTextField
          key={draft.kind}
          label={t(apiKey ? 'apiKey' : 'siteCookie')}
          hint={savedCredential ? t('siteCredentialEditHint') : undefined}
          type="password"
          autoComplete="new-password"
          value={credential}
          disabled={clearCredential}
          placeholder={savedCredential ? '••••••••' : ''}
          maxLength={16384}
          onValueChange={changeCredential}
        />
        {draft.id && (
          <MdCheckbox
            checked={clearCredential}
            label={t('siteClearCredential')}
            onChange={(checked) => changeClear(checked)}
          />
        )}
        {draft.kind === 'nexus_php' && (
          <div className="site-field-grid">
            <MdTextField
              label={t('siteImdbSearchArea')}
              hint={t('siteImdbSearchAreaHint')}
              type="number"
              value={String(draft.imdb_search_area ?? '')}
              min={0}
              max={100}
              onValueChange={(value) => change({ imdb_search_area: value === '' ? null : Number(value) })}
            />
            <MdSelect
              label={t('siteAccountTemplate')}
              hint={t('siteAccountTemplateHint')}
              value={draft.account_template}
              onValueChange={(value) => change({ account_template: value as NexusAccountTemplate })}
            >
              <option value="auto">{t('siteAccountAuto')}</option>
              <option value="standard">{t('siteAccountStandard')}</option>
              <option value="pterclub">PterClub</option>
              <option value="keepfrds">keepfrds</option>
              <option value="sjtu">{t('siteAccountSjtu')}</option>
              <option value="file_list">FileList</option>
            </MdSelect>
          </div>
        )}
        <DownloaderTarget
          selected={draft.downloader_id ?? null}
          instances={downloaders}
          failure={downloaderFailure}
          hint={t('siteDownloaderHint')}
          change={(id) => change({ downloader_id: id })}
          retry={loadDownloaders}
          t={t}
        />
        <div className="site-field-grid">
          <MdTextField
            label={t('sitePriority')}
            hint={t('sitePriorityHint')}
            type="number"
            required
            min={0}
            max={1000}
            value={numberText(draft.priority)}
            onValueChange={(value) => change({ priority: number(value) })}
          />
          <MdTextField
            label={t('siteTimeout')}
            type="number"
            required
            min={3}
            max={60}
            value={numberText(draft.timeout_seconds)}
            onValueChange={(value) => change({ timeout_seconds: number(value) })}
          />
          <MdTextField
            label={t('sitePages')}
            type="number"
            required
            min={1}
            max={5}
            disabled={pagesDisabled}
            value={numberText(draft.max_pages)}
            onValueChange={(value) => change({ max_pages: number(value) })}
          />
          <MdTextField
            label={t('siteUserAgent')}
            value={draft.user_agent}
            maxLength={512}
            onValueChange={(value) => change({ user_agent: value })}
          />
        </div>
        <MdField hint={t('siteRatioWarningHint')}>
          <MdCheckbox
            checked={draft.warn_low_ratio}
            label={t('siteRatioWarning')}
            onChange={(checked) => change({ warn_low_ratio: checked })}
          />
        </MdField>
        <MdField hint={t(messagesDisabled ? 'errorSiteMessagesUnsupported' : 'siteCollectMessagesHint')}>
          <MdCheckbox
            checked={draft.collect_messages}
            disabled={messagesDisabled}
            label={t('siteCollectMessages')}
            onChange={(checked) => change({ collect_messages: checked })}
          />
        </MdField>
        <MdCheckbox
          checked={draft.enabled}
          label={t('siteEnabled')}
          onChange={(checked) => change({ enabled: checked })}
        />
      </fieldset>
    </SiteDialog>
  )
}
