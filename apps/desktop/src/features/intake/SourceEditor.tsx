import { api, desktop } from '@/shared/api/client'
import type { IntakeSource } from '@/shared/api/generated'
import { component, derived, desktopStrings, state as observableState } from '@/shared/controller'
import { MdBadge, MdBanner, MdButton, MdCard, MdCheckbox, MdSelect, MdSwitch, MdTextField } from '@/shared/material'
import { intakeError } from './errors'
import './SourceEditor.css'

const SourceEditor = component<
  { source: IntakeSource | null; disabled: boolean } & { onSaved?: (...args: [source: IntakeSource]) => unknown } & {
    onDeleted?: (...args: []) => unknown
  } & { onCancel?: (...args: []) => unknown } & { onBusy?: (...args: [value: boolean]) => unknown }
>((scope, props) => {
  const { t } = desktopStrings()
  const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
  function empty(): IntakeSource {
    return {
      id: '',
      revision: '',
      name: '',
      source_path: '',
      destination_path: '',
      monitoring_enabled: false,
      auto_organize: false,
      import_existing: false,
      settle_seconds: 10,
      kind: null,
      scrape: false,
      artwork: false,
      refresh_media_servers: false,
    }
  }
  const baseline = observableState<IntakeSource>(empty())
  const draft = observableState<IntakeSource>(empty())
  const approved = observableState(false)
  const deleteApproved = observableState(false)
  const pending = observableState(false)
  const conflict = observableState(false)
  const failure = observableState<unknown>(null)
  const notice = observableState<'intakeSourceSaved' | 'intakeNewerDraft' | null>(null)
  const dirty = derived(() => JSON.stringify(draft.value) !== JSON.stringify(baseline.value))
  const blocked = derived(() => props.disabled || pending.value)
  const valid = derived(
    () =>
      !!draft.value.name.trim() &&
      !!draft.value.source_path.trim() &&
      !!draft.value.destination_path.trim() &&
      Number.isInteger(draft.value.settle_seconds) &&
      draft.value.settle_seconds >= 0 &&
      draft.value.settle_seconds <= 3600 &&
      (!draft.value.auto_organize || approved.value),
  )
  let disposed = false
  scope.watch(
    () => draft.value.scrape,
    (value) => {
      if (!value) draft.value.artwork = false
    },
  )
  function adopt(source: IntakeSource | null) {
    baseline.value = copy(source ?? empty())
    draft.value = copy(baseline.value)
    approved.value = draft.value.auto_organize
    deleteApproved.value = false
    conflict.value = false
    failure.value = null
    notice.value = null
  }
  scope.watch(
    () => props.source,
    (source) => {
      if (pending.value) return
      if (!source && baseline.value.id) {
        conflict.value = true
        return
      }
      if (source && source.id === baseline.value.id && source.revision === baseline.value.revision) return
      if (!dirty.value || source?.id !== baseline.value.id) adopt(source)
      else if (source && source.revision !== baseline.value.revision) conflict.value = true
    },
    { immediate: true, deep: true },
  )
  scope.watch(
    [() => draft.value.source_path, () => draft.value.destination_path, () => draft.value.auto_organize],
    () => {
      approved.value = false
      deleteApproved.value = false
      notice.value = null
    },
    { flush: 'sync' },
  )
  function reload() {
    if (!blocked.value) adopt(props.source)
  }
  async function save() {
    if (!desktop || blocked.value || !valid.value || conflict.value || !dirty.value) return
    const snapshot = copy(draft.value)
    const submitted = JSON.stringify(snapshot)
    pending.value = true
    props.onBusy?.(true)
    failure.value = null
    notice.value = null
    try {
      const result = await api({ type: 'save_intake_source', args: { source: snapshot } })
      if (disposed) return
      if (!result?.id || !result.revision) throw new Error(t('intakeUnavailable'))
      const unchanged = JSON.stringify(draft.value) === submitted
      baseline.value = copy(result)
      if (unchanged) {
        draft.value = copy(result)
        approved.value = result.auto_organize
      } else {
        draft.value = { ...draft.value, id: result.id, revision: result.revision }
      }
      conflict.value = false
      deleteApproved.value = false
      notice.value = unchanged ? 'intakeSourceSaved' : 'intakeNewerDraft'
      props.onSaved?.(result)
    } catch (error) {
      if (!disposed) failure.value = error
    } finally {
      if (!disposed) pending.value = false
      props.onBusy?.(false)
    }
  }
  async function remove() {
    if (!desktop || blocked.value || !baseline.value.id || !deleteApproved.value || conflict.value) return
    pending.value = true
    props.onBusy?.(true)
    failure.value = null
    try {
      await api({ type: 'delete_intake_source', args: { id: baseline.value.id, revision: baseline.value.revision } })
      if (!disposed) props.onDeleted?.()
    } catch (error) {
      if (!disposed) failure.value = error
    } finally {
      if (!disposed) pending.value = false
      props.onBusy?.(false)
    }
  }
  scope.dispose(() => {
    disposed = true
  })
  return () => {
    const renderedSource = props.source
    const renderedPending = pending.value
    const renderedDirty = dirty.value
    const renderedFailure = failure.value
    const renderedConflict = conflict.value
    const renderedDisabled = props.disabled
    const renderedDraft = draft.value
    const renderedApproved = approved.value
    const renderedBlocked = blocked.value
    const renderedValid = valid.value
    const renderedNotice = notice.value
    const renderedBaseline = baseline.value
    const renderedDeleteApproved = deleteApproved.value
    return (
      <MdCard variant="outlined" padding="lg">
        <section
          aria-label={t(renderedSource ? 'intakeEditSource' : 'intakeAddSource')}
          aria-busy={renderedPending}
          className="intake-source-editor"
          data-screen-source-editor=""
        >
          <div className="intake-source-editor-header" data-screen-source-editor="">
            <h3 data-screen-source-editor="">{t(renderedSource ? 'intakeEditSource' : 'intakeAddSource')}</h3>
            {renderedDirty ? (
              <MdBadge tone="warning" variant="tonal">
                {t('intakeUnsaved')}
              </MdBadge>
            ) : null}
          </div>
          {renderedFailure ? <MdBanner tone="error">{intakeError(renderedFailure, t)}</MdBanner> : null}
          {renderedConflict ? <MdBanner tone="error">{t('intakeDraftChanged')}</MdBanner> : null}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
            data-screen-source-editor=""
          >
            <fieldset disabled={renderedDisabled} data-screen-source-editor="">
              <MdTextField
                label={t('intakeSourceName')}
                maxLength={100}
                required
                value={renderedDraft.name ?? ''}
                onValueChange={(value) => {
                  renderedDraft.name = value
                }}
              />
              <div className="intake-grid" data-screen-source-editor="">
                <MdTextField
                  label={t('intakeSourcePath')}
                  maxLength={4096}
                  required
                  spellCheck={false}
                  value={renderedDraft.source_path ?? ''}
                  onValueChange={(value) => {
                    renderedDraft.source_path = value
                  }}
                />
                <MdTextField
                  label={t('intakeDestination')}
                  maxLength={4096}
                  required
                  spellCheck={false}
                  value={renderedDraft.destination_path ?? ''}
                  onValueChange={(value) => {
                    renderedDraft.destination_path = value
                  }}
                />
              </div>
              <p className="helper" data-screen-source-editor="">
                {t('intakeSourcesHint')}
              </p>
              <div className="intake-grid" data-screen-source-editor="">
                <MdSelect
                  label={t('intakeSourceKind')}
                  value={renderedDraft.kind ?? ''}
                  onValueChange={(value) => {
                    renderedDraft.kind = (value || null) as IntakeSource['kind']
                  }}
                >
                  <option value="">{t('intakeAnyKind')}</option>
                  <option value="movie">{t('intakeMovie')}</option>
                  <option value="tv">{t('intakeTv')}</option>
                </MdSelect>
                <MdTextField
                  label={t('intakeSettleSeconds')}
                  type="number"
                  min={0}
                  max={3600}
                  step={1}
                  required
                  value={renderedDraft.settle_seconds ?? ''}
                  onValueChange={(value) => {
                    renderedDraft.settle_seconds = Number(value)
                  }}
                />
              </div>
              <MdCheckbox
                label={t('intakeIncludeExisting')}
                checked={!!renderedDraft.import_existing}
                onChange={(checked) => {
                  renderedDraft.import_existing = checked
                }}
              />
              <p className="helper" data-screen-source-editor="">
                {t('intakeExistingHint')}
              </p>
              <MdSwitch
                label={t('intakeSourceEnabled')}
                checked={!!renderedDraft.monitoring_enabled}
                onChange={(checked) => {
                  renderedDraft.monitoring_enabled = checked
                }}
              />
              <MdSwitch
                label={t('intakeAutomatic')}
                checked={!!renderedDraft.auto_organize}
                onChange={(checked) => {
                  renderedDraft.auto_organize = checked
                }}
              />
              <p className="helper" data-screen-source-editor="">
                {t('intakeAutomaticHint')}
              </p>
              {renderedDraft.auto_organize ? (
                <div className="intake-consent" data-screen-source-editor="">
                  <MdCheckbox
                    label={t('intakeAuthorizeAutomatic')}
                    checked={!!renderedApproved}
                    onChange={(checked) => {
                      approved.value = checked
                    }}
                  />
                </div>
              ) : null}
              <MdCheckbox
                label={t('intakeScrape')}
                checked={!!renderedDraft.scrape}
                onChange={(checked) => {
                  renderedDraft.scrape = checked
                }}
              />
              <MdCheckbox
                label={t('intakeArtwork')}
                disabled={!renderedDraft.scrape}
                checked={!!renderedDraft.artwork}
                onChange={(checked) => {
                  renderedDraft.artwork = checked
                }}
              />
              <MdCheckbox
                label={t('intakeRefreshServers')}
                checked={!!renderedDraft.refresh_media_servers}
                onChange={(checked) => {
                  renderedDraft.refresh_media_servers = checked
                }}
              />
            </fieldset>
            <div className="intake-actions" data-screen-source-editor="">
              <MdButton
                type="submit"
                variant="filled"
                disabled={!desktop || renderedBlocked || !renderedValid || !renderedDirty || renderedConflict}
              >
                {t('intakeSaveSource')}
              </MdButton>
              <MdButton type="button" variant="outlined" disabled={renderedBlocked} onClick={reload}>
                {t('intakeReloadSource')}
              </MdButton>
              <MdButton type="button" variant="text" disabled={renderedBlocked} onClick={() => props.onCancel?.()}>
                {t('intakeCancelEdit')}
              </MdButton>
            </div>
            {renderedNotice ? (
              <div style={{ marginTop: 12 }}>
                <MdBanner tone="info">{t(renderedNotice)}</MdBanner>
              </div>
            ) : null}
          </form>
          {renderedBaseline.id ? (
            <details className="intake-remove" data-screen-source-editor="">
              <summary data-screen-source-editor="">{t('intakeDeleteSource')}</summary>
              <MdCheckbox
                label={t('intakeApproveDelete')}
                disabled={renderedBlocked}
                checked={!!renderedDeleteApproved}
                onChange={(checked) => {
                  deleteApproved.value = checked
                }}
              />
              <div>
                <MdButton
                  type="button"
                  variant="outlined"
                  disabled={renderedBlocked || !renderedDeleteApproved || renderedConflict}
                  onClick={() => void remove()}
                >
                  {t('intakeDeleteSource')}
                </MdButton>
              </div>
            </details>
          ) : null}
        </section>
      </MdCard>
    )
  }
})
export default SourceEditor
