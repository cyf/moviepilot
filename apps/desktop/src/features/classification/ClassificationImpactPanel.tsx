import { api, errorMessage } from '@/shared/api/client'
import type { ClassificationImpact, ClassificationPolicy } from '@/shared/api/generated'
import { component, derived, desktopStrings, state as observableState } from '@/shared/controller'
import { MdBanner, MdButton, MdCheckbox, MdSpinner, MdTextField } from '@/shared/material'
import ClassificationComparison from './ClassificationComparison'
import './ClassificationImpactPanel.css'

const ClassificationImpactPanel = component<{ policy: ClassificationPolicy | null }>((scope, props) => {
  const { t } = desktopStrings()
  const limit = observableState(50),
    fetchMetadata = observableState(false),
    busy = observableState(false),
    error = observableState<unknown>(null),
    result = observableState<ClassificationImpact | null>(null)
  let generation = 0
  scope.watch(
    [() => props.policy, limit, fetchMetadata],
    () => {
      generation++
      result.value = null
      error.value = null
    },
    { deep: true, flush: 'sync' },
  )
  const categories = derived(() =>
    [
      ...new Set([
        ...Object.keys(result.value?.previous_categories ?? {}),
        ...Object.keys(result.value?.proposed_categories ?? {}),
      ]),
    ].sort(),
  )
  const categoryName = (id: string) =>
    id === '__unclassified__'
      ? t('classificationNone')
      : (props.policy?.categories.find((c) => c.id === id)?.name ?? id)
  async function analyze() {
    if (!props.policy || busy.value) return
    const ticket = ++generation
    busy.value = true
    error.value = null
    result.value = null
    try {
      const response = await api({
        type: 'analyze_classification_impact',
        args: {
          request: {
            policy: JSON.parse(JSON.stringify(props.policy)),
            limit: limit.value,
            fetch_metadata: fetchMetadata.value,
          },
        },
      })
      if (ticket === generation) result.value = response
    } catch (cause) {
      if (ticket === generation) error.value = cause
    } finally {
      busy.value = false
    }
  }
  async function cancel() {
    try {
      const jobs = await api({ type: 'jobs' })
      await Promise.all(
        jobs
          .filter((j) => j.kind === 'classification_impact' && j.state === 'running')
          .map((j) => api({ type: 'cancel_job', args: { id: j.id } })),
      )
    } catch (cause) {
      error.value = cause
    }
  }
  return () => {
    const renderedBusy = busy.value
    const renderedLimit = limit.value
    const renderedFetchMetadata = fetchMetadata.value
    const renderedPolicy = props.policy
    const renderedError = error.value
    const renderedResult = result.value
    const renderedCategories = categories.value
    return (
      <details
        aria-label={t('impactTitle')}
        className="classification-impact"
        data-screen-classification-impact-panel=""
      >
        <summary data-screen-classification-impact-panel="">{t('impactTitle')}</summary>
        <p className="helper" data-screen-classification-impact-panel="">
          {t('impactHint')}
        </p>
        <div className="impact-actions" data-screen-classification-impact-panel="">
          <MdTextField
            label={t('impactLimit')}
            type="number"
            min={1}
            max={100}
            disabled={renderedBusy}
            value={renderedLimit ?? ''}
            onValueChange={(value) => {
              limit.value = Number(value)
            }}
          />
          <MdCheckbox
            label={t('impactFetch')}
            disabled={renderedBusy}
            checked={!!renderedFetchMetadata}
            onChange={(checked) => {
              fetchMetadata.value = checked
            }}
          />
          <MdButton
            type="button"
            variant="tonal"
            disabled={
              renderedBusy ||
              !renderedPolicy ||
              !Number.isInteger(renderedLimit) ||
              renderedLimit < 1 ||
              renderedLimit > 100
            }
            icon={renderedBusy ? <MdSpinner aria-label={t('working')} /> : undefined}
            onClick={() => void analyze()}
          >
            {t(renderedBusy ? 'working' : 'impactRun')}
          </MdButton>
          {renderedBusy ? (
            <MdButton type="button" variant="text" onClick={() => void cancel()}>
              {t('impactCancel')}
            </MdButton>
          ) : null}
        </div>
        <p className="helper" data-screen-classification-impact-panel="">
          {t('impactFetchingHint')}
        </p>
        {renderedError ? <MdBanner tone="error">{errorMessage(renderedError)}</MdBanner> : null}
        {renderedResult ? (
          <div className="impact-result" data-screen-classification-impact-panel="">
            <MdBanner tone="info">
              {t('impactSummary', {
                compared: renderedResult.compared,
                changed: renderedResult.changed,
                failed: renderedResult.entries.filter((e) => e.error).length,
              })}
            </MdBanner>
            <p className="helper" data-screen-classification-impact-panel="">
              {t('impactPartial', renderedResult)}
            </p>
            {renderedResult.truncated ? <MdBanner tone="warning">{t('impactTruncated')}</MdBanner> : null}
            {renderedResult.groups.map((group) => (
              <p key={group.kind} className="helper" data-screen-classification-impact-panel="">
                {t('impactGroup', {
                  kind: t(group.kind === 'tv' ? 'tv' : 'movies'),
                  sampled: group.sampled,
                  changed: group.changed,
                })}
              </p>
            ))}
            {renderedCategories.length ? (
              <table className="impact-counts" data-screen-classification-impact-panel="">
                <caption data-screen-classification-impact-panel="">{t('impactCategoryCounts')}</caption>
                <thead data-screen-classification-impact-panel="">
                  <tr data-screen-classification-impact-panel="">
                    <th data-screen-classification-impact-panel="">{t('classificationEffective')}</th>
                    <th data-screen-classification-impact-panel="">{t('impactBaselineCount')}</th>
                    <th data-screen-classification-impact-panel="">{t('impactCandidateCount')}</th>
                  </tr>
                </thead>
                <tbody data-screen-classification-impact-panel="">
                  {renderedCategories.map((id) => (
                    <tr key={id} data-screen-classification-impact-panel="">
                      <td data-screen-classification-impact-panel="">{categoryName(id)}</td>
                      <td data-screen-classification-impact-panel="">{renderedResult.previous_categories[id] ?? 0}</td>
                      <td data-screen-classification-impact-panel="">{renderedResult.proposed_categories[id] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {renderedResult.entries.map((entry) => (
              <details
                key={`${entry.source}:${entry.record_id}`}
                className="impact-entry"
                data-screen-classification-impact-panel=""
              >
                <summary data-screen-classification-impact-panel="">
                  {entry.media.title}
                  {' ('}
                  {entry.media.year}
                  {') · '}
                  {entry.error
                    ? t('statusFailed')
                    : entry.changed_fields.length
                      ? t('impactChanged')
                      : t('impactNoChanges')}
                </summary>
                {entry.error ? (
                  <MdBanner tone="error">{errorMessage(entry.error)}</MdBanner>
                ) : (
                  <ClassificationComparison
                    before={entry.previous}
                    after={entry.proposed}
                    fields={entry.changed_fields}
                    draft={true}
                  />
                )}
              </details>
            ))}
          </div>
        ) : null}
      </details>
    )
  }
})
export default ClassificationImpactPanel
