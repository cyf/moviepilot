import { Download, Search, Upload } from 'lucide-react'
import { useCallback, useRef } from 'react'
import type { CommunityWorkflow, Workflow, WorkflowImportPreview, WorkflowImportResult } from '@/shared/api/generated'
import { MdBadge, MdBanner, MdButton, MdSelect, MdTextarea, MdTextField } from '@/shared/material'
import type { Translate } from './WorkflowList'
import './sharing.css'

export type Publication = { id: string; title: string; author: string; comment: string }

export function WorkflowSharing({
  workflows,
  available,
  busy,
  error,
  payload,
  exported,
  preview,
  result,
  catalog,
  publication,
  actions,
  t,
}: {
  workflows: Workflow[]
  available: boolean
  busy: boolean
  error: string
  payload: string
  exported: string
  preview: WorkflowImportPreview | null
  result: WorkflowImportResult | null
  catalog: { query: string; page: number; entries: CommunityWorkflow[] | null }
  publication: Publication & { done: boolean }
  actions: {
    export: () => void
    download: () => void
    read: (input: HTMLInputElement) => void
    setPayload: (value: string) => void
    review: () => void
    confirm: () => void
    setQuery: (value: string) => void
    search: () => void
    page: (value: number) => void
    reviewCommunity: (item: CommunityWorkflow) => void
    withdraw: (item: CommunityWorkflow) => void
    publish: () => void
    editPublication: (patch: Partial<Publication>) => void
  }
  t: Translate
}) {
  const disabled = busy || !available
  const shareInput = useRef<HTMLInputElement>(null)
  const focusPreview = useCallback((heading: HTMLHeadingElement | null) => {
    heading?.focus()
  }, [])
  return (
    <details className="workflow-transfer">
      <summary>{t('workflowTransfer')}</summary>
      <div className="workflow-sharing-body">
        {error && <MdBanner tone="error">{error}</MdBanner>}
        <section className="workflow-share-section" aria-label={t('workflowExport')}>
          <div className="workflow-controls">
            <MdButton
              variant="tonal"
              icon={<Download size={16} />}
              disabled={disabled || !workflows.length}
              onClick={actions.export}
            >
              {t('workflowExport')}
            </MdButton>
          </div>
          {exported && (
            <>
              <MdTextarea
                label={t('workflowExportData')}
                hint={t('workflowExportHint')}
                value={exported}
                readOnly
                rows={5}
                spellCheck={false}
              />
              <div className="workflow-controls">
                <MdButton variant="outlined" onClick={actions.download}>
                  {t('workflowDownloadShare')}
                </MdButton>
              </div>
            </>
          )}
        </section>
        <form
          className="workflow-share-section"
          onSubmit={(event) => {
            event.preventDefault()
            actions.review()
          }}
        >
          <h3>{t('workflowImport')}</h3>
          <div className="workflow-controls">
            <input
              ref={shareInput}
              aria-label={t('workflowChooseShare')}
              hidden
              type="file"
              accept=".json,application/json"
              disabled={disabled}
              onChange={(event) => actions.read(event.currentTarget)}
            />
            <MdButton type="button" variant="outlined" disabled={disabled} onClick={() => shareInput.current?.click()}>
              {t('workflowChooseShare')}
            </MdButton>
          </div>
          <MdTextarea
            label={t('workflowImportData')}
            required
            value={payload}
            disabled={disabled}
            rows={5}
            spellCheck={false}
            onValueChange={actions.setPayload}
          />
          <div className="workflow-controls">
            <MdButton type="submit" variant="tonal" icon={<Upload size={16} />} disabled={disabled || !payload.trim()}>
              {t('workflowReviewImport')}
            </MdButton>
          </div>
        </form>
        {preview && (
          <section className="workflow-share-section" aria-label={t('workflowImportReview')}>
            <h3 ref={focusPreview} tabIndex={-1}>
              {t('workflowImportReview')}
            </h3>
            <p>{t('workflowImportCounts', { count: preview.new_count, duplicates: preview.duplicate_count })}</p>
            {!!preview.new_count && <p className="workflow-muted">{t('workflowImportPaused')}</p>}
            <div className="workflow-share-entries">
              {preview.entries.map(({ workflow, duplicate }, index) => {
                const kind = workflow.trigger.kind === 'filtered_event' ? 'event' : workflow.trigger.kind
                return (
                  <details className="workflow-share-entry" key={`${workflow.id}-${index}`}>
                    <summary>
                      {workflow.name}
                      <MdBadge variant="tonal" tone="neutral">
                        {t(duplicate ? 'workflowShareDuplicate' : 'workflowShareNew')}
                      </MdBadge>
                    </summary>
                    <dl>
                      <dt>{t('workflowTrigger')}</dt>
                      <dd>
                        {t(
                          kind === 'manual'
                            ? 'workflowManual'
                            : kind === 'interval'
                              ? 'workflowInterval'
                              : kind === 'cron'
                                ? 'workflowCron'
                                : kind === 'webhook'
                                  ? 'workflowWebhook'
                                  : 'workflowEvent',
                        )}
                      </dd>
                      <dt>{t('workflowActions')}</dt>
                      <dd>{workflow.nodes.length}</dd>
                      <dt>{t('workflowConnections')}</dt>
                      <dd>{workflow.edges.length}</dd>
                    </dl>
                  </details>
                )
              })}
            </div>
            <div className="workflow-controls">
              <MdButton variant="filled" disabled={busy || !preview.new_count} onClick={actions.confirm}>
                {t('workflowConfirmImport')}
              </MdButton>
            </div>
          </section>
        )}
        {result && (
          <MdBanner tone="success">
            {t('workflowImportDone', { count: result.imported, duplicates: result.skipped })}
          </MdBanner>
        )}
        <details className="workflow-community">
          <summary>{t('workflowCommunity')}</summary>
          <form
            className="workflow-controls workflow-share-search"
            onSubmit={(event) => {
              event.preventDefault()
              actions.search()
            }}
          >
            <MdTextField
              type="search"
              leadingIcon={<Search size={16} />}
              aria-label={t('workflowName')}
              placeholder={t('workflowName')}
              value={catalog.query}
              maxLength={100}
              disabled={disabled}
              onValueChange={actions.setQuery}
            />
            <MdButton type="submit" variant="tonal" disabled={disabled}>
              {t('searchAction')}
            </MdButton>
          </form>
          {catalog.entries && !catalog.entries.length && <p className="workflow-muted">{t('noResults')}</p>}
          {catalog.entries?.map((item) => (
            <article className="workflow-community-result" key={item.id}>
              <div>
                <h3>{item.title}</h3>
                {item.author && (
                  <p className="workflow-muted">{t('subscriptionCommunityAuthor', { author: item.author })}</p>
                )}
                {item.comment && <p>{item.comment}</p>}
              </div>
              <div className="workflow-controls">
                <span className="workflow-muted">{t('subscriptionCommunityUses', { count: item.uses })}</span>
                {item.payload ? (
                  <MdButton variant="tonal" disabled={busy} onClick={() => actions.reviewCommunity(item)}>
                    {t('workflowReviewImport')}
                  </MdButton>
                ) : (
                  <span className="workflow-muted">{t('workflowCommunityUnsupported')}</span>
                )}
                {item.owned && (
                  <MdButton variant="text" disabled={busy} onClick={() => actions.withdraw(item)}>
                    {t('subscriptionWithdraw')}
                  </MdButton>
                )}
              </div>
            </article>
          ))}
          {catalog.entries && (catalog.page > 1 || catalog.entries.length === 30) && (
            <nav className="workflow-controls workflow-share-search" aria-label={t('workflowCommunity')}>
              <MdButton
                variant="outlined"
                disabled={busy || catalog.page <= 1}
                onClick={() => actions.page(catalog.page - 1)}
              >
                {t('previousPage')}
              </MdButton>
              <MdButton
                variant="outlined"
                disabled={busy || catalog.page >= 500 || catalog.entries.length < 30}
                onClick={() => actions.page(catalog.page + 1)}
              >
                {t('nextPage')}
              </MdButton>
            </nav>
          )}
          {!!workflows.length && (
            <details className="workflow-community">
              <summary>{t('workflowPublish')}</summary>
              <form
                className="workflow-share-publish"
                onSubmit={(event) => {
                  event.preventDefault()
                  actions.publish()
                }}
              >
                <MdSelect
                  label={t('workflowName')}
                  required
                  value={publication.id}
                  disabled={disabled}
                  onValueChange={(value) => actions.editPublication({ id: value })}
                >
                  <option value="" disabled>
                    {t('workflowPublishChoose')}
                  </option>
                  {workflows.map(({ id, name }) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
                </MdSelect>
                <MdTextField
                  label={t('subscriptionPublishTitle')}
                  required
                  value={publication.title}
                  maxLength={200}
                  disabled={disabled}
                  onValueChange={(value) => actions.editPublication({ title: value })}
                />
                <MdTextField
                  label={t('subscriptionPublishAuthor')}
                  required
                  value={publication.author}
                  maxLength={100}
                  disabled={disabled}
                  onValueChange={(value) => actions.editPublication({ author: value })}
                />
                <MdTextField
                  label={t('subscriptionPublishComment')}
                  value={publication.comment}
                  maxLength={1000}
                  disabled={disabled}
                  onValueChange={(value) => actions.editPublication({ comment: value })}
                />
                <p className="workflow-muted">{t('workflowPublishNotice')}</p>
                <div className="workflow-controls">
                  <MdButton type="submit" variant="filled" disabled={disabled}>
                    {t('workflowPublish')}
                  </MdButton>
                </div>
                {publication.done && <MdBanner tone="success">{t('workflowPublished')}</MdBanner>}
              </form>
            </details>
          )}
        </details>
      </div>
    </details>
  )
}
