import { FolderInput, Plus, RefreshCw, ScanLine, Square } from 'lucide-react'
import { api, desktop } from '@/shared/api/client'
import type { IntakeEntry, IntakePage, IntakeSource, IntakeState, Job } from '@/shared/api/generated'
import { component, derived, desktopStrings, state as observableState } from '@/shared/controller'
import { messageText, stateKeys } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdIconButton,
  MdSelect,
  MdSpinner,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import EntryReview from './EntryReview'
import { intakeError } from './errors'
import SourceEditor from './SourceEditor'
import './IntakePanel.css'

const IntakePanel = component<{ active: boolean; revision: number }>((scope, props) => {
  const { t, locale } = desktopStrings()
  const sources = observableState<IntakeSource[]>([])
  const history = observableState<IntakePage | null>(null)
  const sourceFailure = observableState<unknown>(null)
  const historyFailure = observableState<unknown>(null)
  const actionFailure = observableState<unknown>(null)
  const notice = observableState(false)
  const scanJobs = observableState<Job[]>([])
  const jobFailure = observableState<unknown>(null)
  const cancellationRequested = observableState<string[]>([])
  const sourceLoading = observableState(false)
  const historyLoading = observableState(false)
  const scanning = observableState(false)
  const editorBusy = observableState(false)
  const detailBusy = observableState(false)
  const editing = observableState(false)
  const editingId = observableState<string | null>(null)
  const editorKey = observableState(0)
  const selectedId = observableState<string | null>(null)
  const detailRevision = observableState(0)
  const sourceFilter = observableState('')
  const stateFilter = observableState<IntakeState | ''>('')
  const attemptedPage = observableState(1)
  const importExisting = observableState<Record<string, boolean>>({})
  const states: IntakeState[] = ['baseline', 'settling', 'review', 'ready', 'running', 'completed', 'skipped']
  const busy = derived(() => scanning.value || editorBusy.value || detailBusy.value)
  const currentSource = derived(() => sources.value.find((source) => source.id === editingId.value) ?? null)
  let sourceVersion = 0
  let historyVersion = 0
  let jobsVersion = 0
  let disposed = false
  let refreshQueued = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const date = (value: string) => new Date(value).toLocaleString(locale.value)
  const activeJob = (job: Job) => ['queued', 'pending', 'running'].includes(job.state)
  const sourceName = (id: string) => sources.value.find((source) => source.id === id)?.name ?? id
  const jobDetail = (job: Job) =>
    job.localized_detail?.kind === 'error'
      ? intakeError(job.localized_detail, t)
      : messageText(job.detail, job.localized_detail)
  function clearPoll() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  function schedulePoll() {
    clearPoll()
    if (disposed || !props.active) return
    if (
      selectedId.value ||
      scanJobs.value.some(activeJob) ||
      sources.value.some((source) => source.monitoring_enabled) ||
      history.value?.items.some((entry) => ['settling', 'running'].includes(entry.state))
    ) {
      timer = setTimeout(() => {
        if (document.hidden) schedulePoll()
        else void refresh()
      }, 2500)
    }
  }
  async function loadJobs() {
    const version = ++jobsVersion
    try {
      const result = await api({ type: 'jobs' })
      if (disposed || version !== jobsVersion) return
      if (!Array.isArray(result)) throw new Error(t('intakeUnavailable'))
      scanJobs.value = result.filter((job) => job.kind === 'intake_scan').slice(0, 5)
      jobFailure.value = null
      cancellationRequested.value = cancellationRequested.value.filter((id) =>
        scanJobs.value.some((job) => job.id === id && activeJob(job)),
      )
    } catch (error) {
      if (!disposed && version === jobsVersion) jobFailure.value = error
    }
  }
  async function loadSources() {
    const version = ++sourceVersion
    sourceLoading.value = true
    try {
      const result = await api({ type: 'intake_sources' })
      if (disposed || version !== sourceVersion) return
      if (!Array.isArray(result) || result.some((source) => !source.id || !source.revision))
        throw new Error(t('intakeUnavailable'))
      sources.value = result
      sourceFailure.value = null
    } catch (error) {
      if (!disposed && version === sourceVersion) sourceFailure.value = error
    } finally {
      if (!disposed && version === sourceVersion) sourceLoading.value = false
    }
  }
  async function loadHistory(page = attemptedPage.value) {
    const version = ++historyVersion
    attemptedPage.value = page
    historyLoading.value = true
    try {
      const result = await api({
        type: 'intake_entries',
        args: {
          request: { source_id: sourceFilter.value || null, state: stateFilter.value || null, page, page_size: 20 },
        },
      })
      if (disposed || version !== historyVersion) return
      if (!Array.isArray(result?.items)) throw new Error(t('intakeUnavailable'))
      if (page > Math.max(1, result.pages)) {
        await loadHistory(Math.max(1, result.pages))
        return
      }
      history.value = result
      historyFailure.value = null
    } catch (error) {
      if (!disposed && version === historyVersion) historyFailure.value = error
    } finally {
      if (!disposed && version === historyVersion) historyLoading.value = false
    }
  }
  async function refresh() {
    if (disposed || !props.active || !desktop) return
    if (busy.value) {
      refreshQueued = true
      return
    }
    clearPoll()
    refreshQueued = false
    await Promise.allSettled([loadSources(), loadHistory(), loadJobs()])
    if (!disposed) {
      detailRevision.value++
      schedulePoll()
    }
  }
  function edit(source: IntakeSource | null) {
    if (busy.value || editing.value) return
    editingId.value = source?.id ?? null
    editorKey.value++
    editing.value = true
    actionFailure.value = null
  }
  function saved(source: IntakeSource) {
    sourceVersion++
    sourceLoading.value = false
    const index = sources.value.findIndex((item) => item.id === source.id)
    if (index < 0) sources.value = [...sources.value, source]
    else sources.value = sources.value.map((item) => (item.id === source.id ? source : item))
    editingId.value = source.id
    sourceFailure.value = null
    detailRevision.value++
    schedulePoll()
  }
  function deleted() {
    editing.value = false
    if (sourceFilter.value === editingId.value) sourceFilter.value = ''
    editingId.value = null
    refreshQueued = true
  }
  async function scan(source: IntakeSource) {
    if (!desktop || busy.value || sourceLoading.value || sourceFailure.value) return
    clearPoll()
    scanning.value = true
    jobsVersion++
    actionFailure.value = null
    notice.value = false
    try {
      const job = await api({
        type: 'start_intake_scan',
        args: { request: { source_id: source.id, import_existing: !!importExisting.value[source.id] } },
      })
      if (!disposed) {
        scanJobs.value = [job, ...scanJobs.value.filter((item) => item.id !== job.id)].slice(0, 5)
        notice.value = true
      }
    } catch (error) {
      if (!disposed) actionFailure.value = error
    } finally {
      if (!disposed) {
        scanning.value = false
        await refresh()
      }
    }
  }
  async function cancelScan(job: Job) {
    if (busy.value || !activeJob(job) || cancellationRequested.value.includes(job.id)) return
    scanning.value = true
    jobsVersion++
    actionFailure.value = null
    try {
      await api({ type: 'cancel_job', args: { id: job.id } })
      if (!disposed) cancellationRequested.value.push(job.id)
    } catch (error) {
      if (!disposed) actionFailure.value = error
    } finally {
      if (!disposed) {
        scanning.value = false
        await refresh()
      }
    }
  }
  function inspect(entry: IntakeEntry) {
    if (!busy.value) selectedId.value = entry.id
  }
  scope.watch([sourceFilter, stateFilter], () => {
    if (desktop && props.active) void loadHistory(1)
  })
  scope.watch(
    () => [props.active, props.revision],
    () => {
      if (props.active) void refresh()
      else {
        clearPoll()
        sourceVersion++
        historyVersion++
        jobsVersion++
      }
    },
    { immediate: true },
  )
  scope.watch(busy, (value) => {
    if (!value && refreshQueued) void refresh()
  })
  scope.dispose(() => {
    disposed = true
    sourceVersion++
    historyVersion++
    jobsVersion++
    clearPoll()
  })
  return () => {
    const renderedBusy = busy.value
    const renderedSourceLoading = sourceLoading.value
    const renderedHistoryLoading = historyLoading.value
    const renderedEditing = editing.value
    const renderedSourceFailure = sourceFailure.value
    const renderedSources = sources.value
    const renderedImportExisting = importExisting.value
    const renderedEditorKey = editorKey.value
    const renderedCurrentSource = currentSource.value
    const renderedScanning = scanning.value
    const renderedDetailBusy = detailBusy.value
    const renderedActionFailure = actionFailure.value
    const renderedNotice = notice.value
    const renderedJobFailure = jobFailure.value
    const renderedScanJobs = scanJobs.value
    const renderedCancellationRequested = cancellationRequested.value
    const renderedSourceFilter = sourceFilter.value
    const renderedStateFilter = stateFilter.value
    const renderedHistory = history.value
    const renderedHistoryFailure = historyFailure.value
    const renderedSelectedId = selectedId.value
    const renderedRevision = props.revision
    const renderedDetailRevision = detailRevision.value
    return (
      <section aria-label={t('intakeTitle')} className="intake-panel" data-screen-intake-panel="">
        <div className="intake-heading" data-screen-intake-panel="">
          <div data-screen-intake-panel="">
            <h2 data-screen-intake-panel="">{t('intakeTitle')}</h2>
            <p className="helper" data-screen-intake-panel="">
              {t('intakeHint')}
            </p>
          </div>
          <MdButton
            type="button"
            variant="tonal"
            icon={<RefreshCw size={15} />}
            disabled={!desktop || renderedBusy || renderedSourceLoading || renderedHistoryLoading}
            onClick={() => void refresh()}
          >
            {t('intakeRefresh')}
          </MdButton>
        </div>
        <MdBanner tone="info">{t('intakePreserveHint')}</MdBanner>
        <p className="helper intake-stability" data-screen-intake-panel="">
          {t('intakeStabilityHint')}
        </p>
        <div className="intake-heading" data-screen-intake-panel="">
          <h3 data-screen-intake-panel="">{t('intakeSources')}</h3>
          <MdButton
            type="button"
            variant="filled"
            icon={<Plus size={15} />}
            disabled={!desktop || renderedBusy || renderedEditing || renderedSourceLoading || !!renderedSourceFailure}
            onClick={() => edit(null)}
          >
            {t('intakeAddSource')}
          </MdButton>
        </div>
        {renderedSourceLoading && !renderedSources.length ? (
          <p
            role="status"
            style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}
            data-screen-intake-panel=""
          >
            <MdSpinner aria-label={t('loading')} />
            {t('loading')}
          </p>
        ) : null}
        {renderedSourceFailure ? <MdBanner tone="error">{intakeError(renderedSourceFailure, t)}</MdBanner> : null}
        {renderedSources.length ? (
          <div className="intake-source-grid" data-screen-intake-panel="">
            {renderedSources.map((source) => (
              <MdCard key={source.id} variant="outlined" padding="md">
                <article data-source-id={source.id} className="intake-source-card" data-screen-intake-panel="">
                  <h4 data-screen-intake-panel="">
                    <FolderInput size={17} />
                    {source.name}
                  </h4>
                  <p className="intake-path" data-screen-intake-panel="">
                    {displayPath(source.source_path)}
                  </p>
                  <p className="helper" data-screen-intake-panel="">
                    {t('intakeDestination')}
                  </p>
                  <p className="intake-path" data-screen-intake-panel="">
                    {displayPath(source.destination_path)}
                  </p>
                  <div className="intake-badges" data-screen-intake-panel="">
                    <MdBadge tone={source.monitoring_enabled ? 'primary' : 'neutral'} variant="tonal">
                      {t(source.monitoring_enabled ? 'intakeMonitoringOn' : 'intakeMonitoringOff')}
                    </MdBadge>
                    <MdBadge tone={source.auto_organize ? 'tertiary' : 'neutral'} variant="tonal">
                      {t(source.auto_organize ? 'intakeAutomaticOn' : 'intakeAutomaticOff')}
                    </MdBadge>
                  </div>
                  <MdCheckbox
                    label={t('intakeIncludeExisting')}
                    disabled={renderedBusy}
                    checked={!!renderedImportExisting[source.id]}
                    onChange={(checked) => {
                      renderedImportExisting[source.id] = checked
                    }}
                  />
                  <div className="intake-actions" data-screen-intake-panel="">
                    <MdButton
                      type="button"
                      variant="tonal"
                      icon={<ScanLine size={15} />}
                      disabled={renderedBusy || renderedSourceLoading || !!renderedSourceFailure}
                      onClick={() => void scan(source)}
                    >
                      {t('intakeScan')}
                    </MdButton>
                    <MdButton
                      type="button"
                      variant="text"
                      disabled={renderedBusy || renderedEditing || renderedSourceLoading || !!renderedSourceFailure}
                      onClick={() => edit(source)}
                    >
                      {t('intakeEditSource')}
                    </MdButton>
                  </div>
                </article>
              </MdCard>
            ))}
          </div>
        ) : !renderedSourceLoading && !renderedSourceFailure ? (
          <EmptyIllustration kind="library" description={t('intakeNoSources')} />
        ) : null}
        <p className="helper" data-screen-intake-panel="">
          {t('intakeManualHint')}
        </p>
        {renderedEditing ? (
          <SourceEditor
            key={renderedEditorKey}
            source={renderedCurrentSource}
            disabled={renderedScanning || renderedDetailBusy}
            onBusy={(value) => {
              editorBusy.value = value
            }}
            onSaved={saved}
            onDeleted={deleted}
            onCancel={() => {
              editing.value = false
            }}
          />
        ) : null}
        {renderedActionFailure ? <MdBanner tone="error">{intakeError(renderedActionFailure, t)}</MdBanner> : null}
        {renderedNotice ? <MdBanner tone="info">{t('intakeScanAccepted')}</MdBanner> : null}
        {renderedJobFailure ? <MdBanner tone="error">{intakeError(renderedJobFailure, t)}</MdBanner> : null}
        {renderedScanJobs.length ? (
          <MdCard variant="outlined" padding="md">
            <section aria-label={t('intakeScanHistory')} className="intake-scan-jobs" data-screen-intake-panel="">
              <h3 data-screen-intake-panel="">{t('intakeScanHistory')}</h3>
              {renderedScanJobs.map((job) => (
                <article key={job.id} className="intake-scan-job" data-screen-intake-panel="">
                  <div className="intake-entry-info" data-screen-intake-panel="">
                    <h4 data-screen-intake-panel="">{job.title}</h4>
                    <p className="helper" data-screen-intake-panel="">
                      {jobDetail(job)}
                    </p>
                    {renderedCancellationRequested.includes(job.id) ? (
                      <p role="status" className="helper" data-screen-intake-panel="">
                        {t('intakeCancelling')}
                      </p>
                    ) : null}
                  </div>
                  <MdBadge
                    tone={job.state === 'completed' ? 'success' : job.state === 'failed' ? 'error' : 'neutral'}
                    variant="tonal"
                  >
                    {stateKeys[job.state] ? t(stateKeys[job.state]) : job.state}
                  </MdBadge>
                  {activeJob(job) ? (
                    <MdIconButton
                      icon={<Square size={15} />}
                      aria-label={t('cancelJob')}
                      title={t('cancelJob')}
                      disabled={renderedBusy || renderedCancellationRequested.includes(job.id)}
                      onClick={() => void cancelScan(job)}
                    />
                  ) : null}
                </article>
              ))}
            </section>
          </MdCard>
        ) : null}
        <div className="intake-heading intake-history-heading" data-screen-intake-panel="">
          <h3 data-screen-intake-panel="">{t('intakeHistory')}</h3>
          <div className="intake-filters" data-screen-intake-panel="">
            <MdSelect
              label={t('intakeSourceFolder')}
              disabled={renderedBusy}
              value={renderedSourceFilter ?? ''}
              onValueChange={(value) => {
                sourceFilter.value = value
              }}
            >
              <option value="">{t('intakeAllSources')}</option>
              {renderedSources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
            </MdSelect>
            <MdSelect
              label={t('intakeStatus')}
              disabled={renderedBusy}
              value={renderedStateFilter ?? ''}
              onValueChange={(value) => {
                stateFilter.value = value as IntakeState | ''
              }}
            >
              <option value="">{t('intakeAllStates')}</option>
              {states.map((state) => (
                <option key={state} value={state}>
                  {t(`intakeState_${state}`)}
                </option>
              ))}
            </MdSelect>
          </div>
        </div>
        {renderedHistoryLoading && !renderedHistory ? (
          <p
            role="status"
            style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}
            data-screen-intake-panel=""
          >
            <MdSpinner aria-label={t('loading')} />
            {t('loading')}
          </p>
        ) : null}
        {renderedHistoryFailure ? <MdBanner tone="error">{intakeError(renderedHistoryFailure, t)}</MdBanner> : null}
        {renderedHistory?.items.length ? (
          <MdCard variant="outlined" padding="none">
            <div aria-busy={renderedHistoryLoading} className="intake-history" data-screen-intake-panel="">
              {renderedHistory.items.map((entry) => (
                <article
                  key={entry.id}
                  data-entry-id={entry.id}
                  data-state={entry.state}
                  className="intake-entry"
                  data-screen-intake-panel=""
                >
                  <div className="intake-entry-info" data-screen-intake-panel="">
                    <h4 data-screen-intake-panel="">
                      {entry.media?.title || entry.recognition.title || displayPath(entry.path)}
                    </h4>
                    <p className="intake-path" data-screen-intake-panel="">
                      {displayPath(entry.path)}
                    </p>
                    <p className="helper" data-screen-intake-panel="">
                      {sourceName(entry.source_id)}
                      {' · '}
                      {date(entry.updated_at)}
                    </p>
                    {entry.error ? (
                      <p className="intake-entry-error" data-screen-intake-panel="">
                        {intakeError(entry.error, t)}
                      </p>
                    ) : null}
                  </div>
                  <MdBadge
                    tone={
                      entry.error
                        ? 'error'
                        : entry.state === 'completed'
                          ? 'success'
                          : entry.state === 'ready'
                            ? 'primary'
                            : 'neutral'
                    }
                    variant="tonal"
                  >
                    {t(`intakeState_${entry.state}`)}
                  </MdBadge>
                  <MdButton type="button" variant="tonal" disabled={renderedBusy} onClick={() => inspect(entry)}>
                    {t('intakeInspect')}
                  </MdButton>
                </article>
              ))}
            </div>
          </MdCard>
        ) : renderedHistory && !renderedHistoryFailure ? (
          <EmptyIllustration kind="downloads" description={t('intakeEmpty')} />
        ) : null}
        {renderedHistory && renderedHistory.pages > 1 ? (
          <nav aria-label={t('intakeHistory')} className="library-pagination" data-screen-intake-panel="">
            <MdButton
              type="button"
              variant="outlined"
              disabled={renderedBusy || renderedHistoryLoading || renderedHistory.page <= 1}
              onClick={() => void loadHistory(renderedHistory.page - 1)}
            >
              {t('previousPage')}
            </MdButton>
            <span data-screen-intake-panel="">
              {t('browsePage', { page: renderedHistory.page, pages: renderedHistory.pages })}
            </span>
            <MdButton
              type="button"
              variant="outlined"
              disabled={renderedBusy || renderedHistoryLoading || renderedHistory.page >= renderedHistory.pages}
              onClick={() => void loadHistory(renderedHistory.page + 1)}
            >
              {t('nextPage')}
            </MdButton>
          </nav>
        ) : null}
        {renderedSelectedId ? (
          <EntryReview
            key={renderedSelectedId}
            id={renderedSelectedId}
            sources={renderedSources}
            sourcesReliable={!renderedSourceFailure && !renderedSourceLoading}
            revision={renderedRevision + renderedDetailRevision}
            onBusy={(value) => {
              detailBusy.value = value
            }}
            onChanged={() => {
              refreshQueued = true
            }}
            onClose={() => {
              selectedId.value = null
              detailBusy.value = false
              schedulePoll()
            }}
          />
        ) : null}
      </section>
    )
  }
})
export default IntakePanel
