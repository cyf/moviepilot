import { RotateCw } from 'lucide-react'
import { Fragment, useId } from 'react'
import type {
  Download,
  SourceOrganizationPreview,
  SourceOrganizationSummary,
  TorrentOperation,
  TorrentSettings,
  TorrentSettingsResult,
  TorrentSettingsReview,
} from '@/shared/api/generated'
import { localizedError, type TranslationKey } from '@/shared/i18n'
import {
  MdBanner,
  MdButton,
  MdCheckbox,
  MdDialog,
  MdSpinner,
  MdTextarea,
  MdTextField,
  type MdTextFieldProps,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import { SourceOrganization } from './SourceOrganization'
import './torrent-settings.css'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
type Fields = Record<'tags' | 'trackers' | 'download' | 'upload' | 'category' | 'ratio' | 'time' | 'path', string>
type Candidate = Pick<Download, 'hash' | 'name'>

type ViewProps = {
  candidate: Candidate | null
  target: string
  busy: boolean
  loading: boolean
  failure: string
  historyError: string
  current: TorrentSettings | null
  review: TorrentSettingsReview | null
  outcome: TorrentSettingsResult | null
  sourceMode: boolean
  sourcePreview: SourceOrganizationPreview | null
  moveConsent: boolean
  items: TorrentSettingsResult[]
  page: number
  pages: number
  form: Fields
  selectedTags: string[]
  removableTags: string[]
  requested: Partial<Record<TorrentOperation, string>>
  updateField: (field: keyof Fields, value: string) => void
  updateTags: (value: string[]) => void
  setSourceMode: (value: boolean) => void
  setBusy: (value: boolean) => void
  clearSourcePreview: () => void
  setMoveConsent: (value: boolean) => void
  open: (download: Candidate, downloaderId: string) => void
  close: () => void
  load: () => void
  preview: () => void
  discard: () => void
  submit: () => void
  check: (item: TorrentSettingsResult) => void
  loadHistory: (page?: number) => void
  acceptSource: (result: SourceOrganizationPreview) => void
  locale: string
  t: Translate
}

function Failure({ message }: { message: string }) {
  return <MdBanner tone="error">{message}</MdBanner>
}

function rebind(item: TorrentSettingsResult) {
  return item.operations.some(({ operation }) => operation === 'rebind_directory')
}

function OperationResults({ item, t }: { item: TorrentSettingsResult; t: Translate }) {
  return (
    <ul className="torrent-operation-results">
      {item.operations.map(({ operation, state, error_code }) => (
        <li key={operation}>
          <span>{t(`torrentOperation_${operation}`)}</span>
          <span className="torrent-secondary">{t(`torrentOperationState_${state}`)}</span>
          {error_code && <p>{localizedError(error_code, t('errorServiceResponse'))}</p>}
        </li>
      ))}
    </ul>
  )
}

function SourceSummary({
  summary,
  currentPath,
  targetPath,
  t,
}: {
  summary: SourceOrganizationSummary
  currentPath?: string
  targetPath?: string
  t: Translate
}) {
  const entries: [TranslationKey, string | undefined | null][] = [
    [
      'sourceIdentity',
      summary.title &&
        [
          summary.year ? `${summary.title} (${summary.year})` : summary.title,
          summary.media_id == null ? '' : `TMDB ${summary.media_id}`,
        ]
          .filter(Boolean)
          .join(' · '),
    ],
    ['sourceCategory', summary.category.join(' / ')],
    ['sourceSelectedDirectory', summary.directory],
    ['sourceCurrent', currentPath],
    ['sourceTarget', targetPath],
    [
      'sourceRoot',
      summary.old_root && summary.new_root && `${displayPath(summary.old_root)} → ${displayPath(summary.new_root)}`,
    ],
  ]
  return (
    <dl className="torrent-review-values">
      {entries.map(
        ([key, value]) =>
          value && (
            <Fragment key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </Fragment>
          ),
      )}
    </dl>
  )
}

function SettingsFields({
  current,
  busy,
  form,
  updateField,
  selectedTags,
  removableTags,
  updateTags,
  t,
}: {
  current: TorrentSettings
} & Pick<ViewProps, 'busy' | 'form' | 'updateField' | 'selectedTags' | 'removableTags' | 'updateTags' | 't'>) {
  const has = (operation: TorrentOperation) => current.capabilities.includes(operation)
  const input = (key: keyof Fields, label: string, props: MdTextFieldProps, hint?: string) => (
    <MdTextField
      label={label}
      hint={hint}
      {...props}
      value={form[key]}
      onValueChange={(value) => updateField(key, value)}
    />
  )
  const speed = (key: 'download' | 'upload', operation: 'download_limit' | 'upload_limit', label: TranslationKey) =>
    has(operation) &&
    input(key, t(label, { unit: current.speed_unit }), {
      type: 'number',
      min: 0,
      max: 2000000,
      step: 1,
      placeholder: current.explicit_limits?.includes(operation) ? t('torrentSettingsChooseLimit') : undefined,
    })
  return (
    <fieldset className="torrent-fields" disabled={busy}>
      {has('tags') && input('tags', t('torrentSettingsTags'), { maxLength: 4096 }, t('torrentSettingsTagsHint'))}
      {has('remove_tags') && removableTags.length > 0 && (
        <fieldset className="torrent-tag-options">
          <legend>{t('torrentOperation_remove_tags')}</legend>
          {removableTags.map((tag) => (
            <MdCheckbox
              key={tag}
              label={tag}
              checked={selectedTags.includes(tag)}
              disabled={selectedTags.length >= 32 && !selectedTags.includes(tag)}
              onChange={(checked) =>
                updateTags(checked ? [...selectedTags, tag] : selectedTags.filter((value) => value !== tag))
              }
            />
          ))}
        </fieldset>
      )}
      {has('trackers') && (
        <MdTextarea
          label={t('torrentSettingsTrackers')}
          hint={t('torrentSettingsTrackersHint')}
          value={form.trackers}
          rows={3}
          maxLength={131072}
          spellCheck={false}
          autoComplete="off"
          onValueChange={(value) => updateField('trackers', value)}
        />
      )}
      {(has('download_limit') || has('upload_limit')) && (
        <div className="torrent-field-group">
          <div className="torrent-columns">
            {speed('download', 'download_limit', 'torrentSettingsDownload')}
            {speed('upload', 'upload_limit', 'torrentSettingsUpload')}
          </div>
          <p className="torrent-secondary">{t('torrentSettingsSpeedHint')}</p>
        </div>
      )}
      {has('seeding_policy') && (
        <div className="torrent-field-group">
          <div className="torrent-columns">
            {input('ratio', t('torrentSettingsRatio'), { type: 'number', min: -2, max: 100000, step: 0.01 })}
            {input('time', t(current.seeding_time_kind === 'idle' ? 'torrentSettingsIdle' : 'torrentSettingsTotal'), {
              type: 'number',
              min: -2,
              max: 10000000,
              step: 1,
            })}
          </div>
          <p className="torrent-secondary">{t('torrentSettingsPolicyHint')}</p>
        </div>
      )}
      {has('category') && input('category', t('torrentSettingsCategory'), { maxLength: 128 })}
      {has('save_path') && input('path', t('torrentSettingsPath'), { maxLength: 4096 }, t('torrentSettingsPathHint'))}
      {has('rebind_directory') &&
        input('path', t('torrentSettingsRebindPath'), { maxLength: 4096 }, t('torrentSettingsRebindHint'))}
      {(!has('category') || !has('save_path')) && !has('rebind_directory') && (
        <p className="torrent-secondary">{t('torrentSettingsAuto')}</p>
      )}
    </fieldset>
  )
}

export function TorrentSettingsView(props: ViewProps) {
  const {
    t,
    locale,
    items,
    busy,
    loading,
    candidate,
    current,
    review,
    outcome,
    sourceMode,
    sourcePreview,
    moveConsent,
    failure,
    historyError,
  } = props
  const headingId = useId()
  const hasMove = !!(review?.destination || review?.rename_root)
  const reviewingRebind = review?.operations.includes('rebind_directory')
  const showModes = current?.capabilities.some((operation) => operation === 'save_path' || operation === 'rename_root')
  return (
    <>
      <section className="torrent-settings-history" aria-labelledby={headingId}>
        <div className="torrent-history-heading">
          <h2 id={headingId}>{t('torrentSettingsHistory')}</h2>
          <MdButton variant="text" icon={<RotateCw size={16} />} disabled={loading} onClick={() => props.loadHistory()}>
            {t('refresh')}
          </MdButton>
        </div>
        {historyError && <Failure message={historyError} />}
        {loading && <MdSpinner aria-label={t('loading')} />}
        {!items.length && !loading && !historyError && <p className="torrent-secondary">{t('torrentSettingsEmpty')}</p>}
        {items.map((item) => (
          <article className="torrent-record" key={item.id}>
            <header>
              <h3>{item.name}</h3>
              <time className="torrent-secondary" dateTime={item.created_at}>
                {new Date(item.created_at).toLocaleString(locale)}
              </time>
            </header>
            {item.source && <SourceSummary summary={item.source} targetPath={item.destination ?? undefined} t={t} />}
            <OperationResults item={item} t={t} />
            {item.move_pending && (
              <>
                <p className="torrent-secondary">
                  {t(rebind(item) ? 'torrentSettingsRebindPending' : 'torrentSettingsMovePending')}
                </p>
                {!item.source && item.destination && <code>{item.destination}</code>}
              </>
            )}
            <div className="torrent-action-group">
              {item.move_pending && (
                <MdButton variant="tonal" disabled={busy} onClick={() => props.check(item)}>
                  {t(rebind(item) ? 'torrentSettingsRebindCheck' : 'torrentSettingsCheck')}
                </MdButton>
              )}
              <MdButton
                variant="text"
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => props.open({ hash: item.hash, name: item.name }, item.downloader_id ?? 'legacy')}
              >
                {t('torrentSettingsReopen')}
              </MdButton>
            </div>
          </article>
        ))}
        {props.pages > 1 && (
          <div className="torrent-action-group">
            <MdButton
              variant="outlined"
              disabled={loading || props.page <= 1}
              onClick={() => props.loadHistory(props.page - 1)}
            >
              {t('previousPage')}
            </MdButton>
            <span>{t('browsePage', { page: props.page, pages: props.pages })}</span>
            <MdButton
              variant="outlined"
              disabled={loading || props.page >= props.pages}
              onClick={() => props.loadHistory(props.page + 1)}
            >
              {t('nextPage')}
            </MdButton>
          </div>
        )}
      </section>
      <MdDialog
        open={candidate !== null}
        onClose={() => {
          if (!busy) props.close()
        }}
        title={t('torrentSettingsTitle')}
        closeLabel={t('close')}
        className="torrent-settings-surface"
        actions={
          <>
            <MdButton variant="text" disabled={busy} onClick={props.close}>
              {t('close')}
            </MdButton>
            {(outcome || failure || !current) && (
              <MdButton variant="outlined" disabled={busy} onClick={props.load}>
                {t('torrentSettingsReload')}
              </MdButton>
            )}
            {review && (
              <MdButton variant="outlined" disabled={busy} onClick={props.discard}>
                {t('torrentSettingsEdit')}
              </MdButton>
            )}
            {current && !review && !outcome && !sourceMode && (
              <MdButton variant="filled" disabled={busy} onClick={props.preview}>
                {t('torrentSettingsPreview')}
              </MdButton>
            )}
            {review && (
              <MdButton variant="filled" disabled={busy || (hasMove && !moveConsent)} onClick={props.submit}>
                {t('torrentSettingsApply')}
              </MdButton>
            )}
          </>
        }
      >
        <div className="torrent-settings-content">
          <p className="torrent-subject">{candidate?.name}</p>
          {busy && <MdSpinner aria-label={t('working')} />}
          {failure && <Failure message={failure} />}
          {current && !outcome && (
            <>
              {showModes && !review && (
                <div className="torrent-action-group">
                  <MdButton
                    variant={!sourceMode ? 'tonal' : 'text'}
                    aria-pressed={!sourceMode}
                    disabled={busy}
                    onClick={() => props.setSourceMode(false)}
                  >
                    {t('torrentSettingsTitle')}
                  </MdButton>
                  <MdButton
                    variant={sourceMode ? 'tonal' : 'text'}
                    aria-pressed={sourceMode}
                    disabled={busy}
                    onClick={() => props.setSourceMode(true)}
                  >
                    {t('sourceTitle')}
                  </MdButton>
                </div>
              )}
              {!review && <p className="torrent-secondary">{t(sourceMode ? 'sourceHint' : 'torrentSettingsHint')}</p>}
              {!!current.warnings?.length && !review && (
                <MdBanner tone="warning">
                  <ul className="torrent-warnings">
                    {current.warnings.map((warning) => (
                      <li key={warning}>{t(`torrentWarning_${warning}`)}</li>
                    ))}
                  </ul>
                </MdBanner>
              )}
              {current.directory_location && !review && !sourceMode && (
                <p className="torrent-secondary">
                  {t('torrentSettingsCurrentRoot')} <code>{displayPath(current.directory_location.directory)}</code>
                </p>
              )}
              {sourceMode && (
                <div hidden={!!review}>
                  <SourceOrganization
                    current={current}
                    downloaderId={props.target}
                    disabled={busy}
                    setBusy={props.setBusy}
                    accept={props.acceptSource}
                    changed={props.clearSourcePreview}
                    t={t}
                  />
                </div>
              )}
              {sourcePreview && (
                <div className="torrent-review">
                  <SourceSummary
                    summary={sourcePreview.summary}
                    currentPath={sourcePreview.current_path}
                    targetPath={sourcePreview.target_path}
                    t={t}
                  />
                  {!sourcePreview.review && (
                    <p role="status" className="torrent-secondary">
                      {t('sourceNoChange')}
                    </p>
                  )}
                </div>
              )}
              {!review && !sourceMode && <SettingsFields {...props} current={current} />}
              {review && (
                <section className="torrent-review" aria-label={t('torrentSettingsPreview')}>
                  <p className="torrent-secondary">{t('torrentSettingsReviewHint')}</p>
                  {!review.source && (
                    <dl className="torrent-review-values">
                      {review.operations.map((operation) => (
                        <Fragment key={operation}>
                          <dt>{t(`torrentOperation_${operation}`)}</dt>
                          <dd>{props.requested[operation]}</dd>
                        </Fragment>
                      ))}
                    </dl>
                  )}
                  {hasMove && (
                    <>
                      {review.destination && !review.source && (
                        <p className="torrent-secondary">
                          {t(reviewingRebind ? 'torrentSettingsRebindReview' : 'torrentSettingsMove', {
                            source: review.current.save_path,
                            destination: review.destination,
                          })}
                        </p>
                      )}
                      <MdCheckbox
                        disabled={busy}
                        checked={moveConsent}
                        onChange={props.setMoveConsent}
                        label={t(
                          reviewingRebind
                            ? 'torrentSettingsRebindConsent'
                            : review.source
                              ? 'sourceConsent'
                              : 'torrentSettingsMoveConsent',
                        )}
                      />
                    </>
                  )}
                </section>
              )}
            </>
          )}
          {outcome && (
            <section className="torrent-review" aria-label={t('torrentSettingsAcceptedHint')}>
              <p className="torrent-secondary">{t('torrentSettingsAcceptedHint')}</p>
              <OperationResults item={outcome} t={t} />
              {outcome.move_pending && (
                <p className="torrent-secondary">
                  {t(rebind(outcome) ? 'torrentSettingsRebindPending' : 'torrentSettingsMovePending')}
                </p>
              )}
            </section>
          )}
        </div>
      </MdDialog>
    </>
  )
}
