import { errorMessage } from '@/shared/api/client'
import type { LibraryMatchPlan } from '@/shared/api/generated'
import { MdButton, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import { displayPath } from '@/shared/path'
import { BatchFeedback, SelectionLabel, type Translate } from './LibraryBatch'
import { LibraryReview } from './LibraryReview'

export type MatchDraft = { approved: boolean; media: number; season: number | null; episodes: string }

export function MatchReview({
  plan,
  drafts,
  change,
  busy,
  doneCount,
  approvedCount,
  valid,
  error,
  close,
  execute,
  runningJobs,
  cancel,
  t,
}: {
  plan: LibraryMatchPlan
  drafts: Record<string, MatchDraft>
  change: (id: string, draft: Partial<MatchDraft>) => void
  busy: boolean
  doneCount?: number
  approvedCount: number
  valid: boolean
  error: string
  close: () => void
  execute: () => void
  runningJobs: string[]
  cancel: (id: string) => void
  t: Translate
}) {
  const done = doneCount !== undefined
  return (
    <LibraryReview
      title={t('onlineMatchReview')}
      busy={busy}
      close={close}
      actions={
        <>
          {runningJobs.map((id) => (
            <MdButton key={id} variant="text" onClick={() => cancel(id)}>
              {t('cancelJob')}
            </MdButton>
          ))}
          <MdButton variant="outlined" disabled={busy} onClick={close}>
            {t('close')}
          </MdButton>
          {!done && (
            <MdButton variant="filled" disabled={busy || !valid} onClick={execute}>
              {busy ? t('working') : t('onlineMatchConfirm', { count: approvedCount })}
            </MdButton>
          )}
        </>
      }
    >
      <div className="library-review-muted">
        <p>{displayPath(plan.root)}</p>
        <p>
          {t('metadataLanguage')} · {plan.language === 'zh-Hans' ? '简体中文' : 'English'}
        </p>
      </div>
      <BatchFeedback error={error} success={done ? t('onlineMatchDone', { count: doneCount }) : undefined} />
      <div>
        {plan.entries.map((entry) => {
          const draft = drafts[entry.file_id]
          const path = { path: entry.path }
          const id = entry.file_id
          const title = entry.query && (entry.year ? `${entry.query} (${entry.year})` : entry.query)
          return (
            <article className="library-review-entry library-batch-entry" key={id}>
              <MdCheckbox
                aria-label={t('onlineMatchApprove', path)}
                label={<SelectionLabel title={title} path={entry.path} />}
                checked={draft.approved}
                disabled={busy || done || !!entry.error || !draft.media}
                onChange={(checked) => change(id, { approved: checked })}
              />
              <div className="library-entry-fields">
                {entry.replaces && (
                  <p className="library-review-warning">
                    {t('onlineMatchReplacing', { title: `${entry.replaces.title} (${entry.replaces.year})` })}
                  </p>
                )}
                {entry.error ? (
                  <p className="library-review-error">{errorMessage(entry.error)}</p>
                ) : (
                  <>
                    {entry.truncated && <p className="library-review-warning">{t('onlineMatchTruncated')}</p>}
                    {!entry.truncated && !entry.recommended_id && (
                      <p className="library-review-muted">
                        {t(entry.candidates.length ? 'onlineMatchAmbiguous' : 'onlineMatchEmpty')}
                      </p>
                    )}
                    {!!entry.candidates.length && (
                      <MdSelect
                        aria-label={t('onlineMatchCandidate', path)}
                        value={String(draft.media)}
                        disabled={busy || done}
                        onValueChange={(value) => change(id, { media: Number(value), approved: value !== '0' })}
                      >
                        <option value="0">{t('onlineMatchChoose')}</option>
                        {entry.candidates.map((media) => (
                          <option key={media.id} value={media.id}>
                            {media.title} ({media.year}) · {media.original_title} · TMDB {media.id}
                          </option>
                        ))}
                      </MdSelect>
                    )}
                    {entry.kind === 'tv' && !!entry.candidates.length && (
                      <div className="library-identify-episodes">
                        <MdTextField
                          label={t('season')}
                          type="number"
                          min={0}
                          max={99}
                          aria-label={t('onlineMatchSeason', path)}
                          value={draft.season === null ? '' : String(draft.season)}
                          disabled={busy || done}
                          onValueChange={(value) => change(id, { season: value === '' ? null : Number(value) })}
                        />
                        <MdTextField
                          label={t('fileEpisodes')}
                          hint={t('fileEpisodesHint')}
                          aria-label={t('onlineMatchEpisodes', path)}
                          value={draft.episodes}
                          placeholder="1,2,3"
                          disabled={busy || done}
                          onValueChange={(value) => change(id, { episodes: value })}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </LibraryReview>
  )
}
