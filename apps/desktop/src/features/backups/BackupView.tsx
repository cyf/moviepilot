import { RefreshCw, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { BackupPolicy, BackupState, BackupVerification, DatabaseBackup } from '@/shared/api/generated'
import {
  EmptyIllustration,
  MdBanner,
  MdButton,
  MdCard,
  MdCheckbox,
  MdDialog,
  MdSpinner,
  MdTextField,
} from '@/shared/material'
import { displayPath } from '@/shared/path'
import './backups.css'

export type BackupTranslate = (key: string, options?: Record<string, string | number>) => string
export type PolicyDraft = Omit<BackupPolicy, 'max_count' | 'retention_days'> & {
  max_count: number | ''
  retention_days: number | ''
}

function Recovery({ t }: { t: BackupTranslate }) {
  return (
    <MdCard variant="outlined" padding="md" className="backup-recovery">
      <details aria-label={t('backupRecoveryTitle')}>
        <summary className="backup-accordion-summary">{t('backupRecoveryTitle')}</summary>
        <div className="backup-recovery-steps">
          <p>{t('backupRecoveryQuit')}</p>
          <p>{t('backupRecoveryProfile')}</p>
          <pre>{'mpd --profile <profile> recovery list\nmpd --profile <profile> recovery preview <snapshot-name>'}</pre>
          <p>{t('backupRecoveryReview')}</p>
          <pre>
            <code>{'mpd --profile <profile> recovery restore <review-id> --confirm-offline'}</code>
          </pre>
          <p>{t('backupRecoveryInterrupted')}</p>
          <pre>
            {
              'mpd --profile <profile> recovery status\nmpd --profile <profile> recovery recover --finish --confirm-offline\nmpd --profile <profile> recovery recover --rollback --confirm-offline'
            }
          </pre>
        </div>
      </details>
    </MdCard>
  )
}

function PolicyForm({
  state,
  draft,
  disabled,
  saved,
  date,
  change,
  save,
  reload,
  t,
}: {
  state: BackupState
  draft: PolicyDraft
  disabled: boolean
  saved: boolean
  date: (utc: string) => string
  change: (patch: Partial<PolicyDraft>) => void
  save: () => void
  reload: () => void
  t: BackupTranslate
}) {
  return (
    <form
      className="backup-policy"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <h3>{t('backupPolicy')}</h3>
      <div className="backup-policy-switches">
        <MdCheckbox
          checked={draft.enabled}
          disabled={disabled}
          label={t('backupEnabled')}
          onChange={(checked) => change({ enabled: checked })}
        />
        <MdCheckbox
          checked={draft.on_upgrade}
          disabled={disabled}
          label={t('backupOnUpgrade')}
          onChange={(checked) => change({ on_upgrade: checked })}
        />
      </div>
      <MdTextField
        label={t('backupCron')}
        hint={t('backupCronHint')}
        value={draft.cron}
        disabled={disabled}
        maxLength={128}
        placeholder="0 3 * * *"
        onValueChange={(value) => change({ cron: value })}
      />
      <MdTextField
        label={t('backupDirectoryCustom')}
        hint={t('backupDirectoryHint')}
        value={displayPath(draft.directory ?? '')}
        disabled={disabled}
        maxLength={4096}
        onValueChange={(value) => change({ directory: value })}
      />
      <div className="backup-two-fields">
        <MdTextField
          label={t('backupRetentionDays')}
          type="number"
          min={0}
          max={36500}
          required
          disabled={disabled}
          value={String(draft.retention_days)}
          onValueChange={(value) => change({ retention_days: value ? Number(value) : '' })}
        />
        <MdTextField
          label={t('backupMaxCount')}
          type="number"
          min={0}
          max={10000}
          required
          disabled={disabled}
          value={String(draft.max_count)}
          onValueChange={(value) => change({ max_count: value ? Number(value) : '' })}
        />
      </div>
      <p className="backup-secondary">{t('backupRetentionHint')}</p>
      <div className="backup-actions">
        <MdButton type="submit" variant="filled" disabled={disabled}>
          {t('backupSave')}
        </MdButton>
        <MdButton variant="text" disabled={disabled} onClick={reload}>
          {t('backupReloadPolicy')}
        </MdButton>
      </div>
      {saved && <p role="status">{t('backupPolicySaved')}</p>}
      {state.next_run && <p className="backup-secondary">{t('backupNextRun', { date: date(state.next_run) })}</p>}
    </form>
  )
}

export function BackupView({
  state,
  draft,
  items,
  verified,
  jobStatus,
  jobError,
  page,
  pages,
  busy,
  running,
  loading,
  saved,
  error,
  listFailed,
  date,
  size,
  change,
  save,
  reloadPolicy,
  refresh,
  create,
  cancel,
  verify,
  remove,
  loadPage,
  t,
}: {
  state: BackupState | null
  draft: PolicyDraft
  items: DatabaseBackup[]
  verified: Record<string, BackupVerification>
  jobStatus: string
  jobError: string
  page: number
  pages: number
  busy: boolean
  running: boolean
  loading: boolean
  saved: boolean
  error: string
  listFailed: boolean
  date: (utc: string) => string
  size: (bytes: number) => string
  change: (patch: Partial<PolicyDraft>) => void
  save: () => void
  reloadPolicy: () => void
  refresh: () => void
  create: () => void
  cancel: () => void
  verify: (item: DatabaseBackup) => void
  remove: (item: DatabaseBackup) => void
  loadPage: (page: number) => void
  t: BackupTranslate
}) {
  const [deleting, setDeleting] = useState<DatabaseBackup | null>(null)
  const disabled = busy || running
  return (
    <div className="backup-view">
      <header className="backup-heading">
        <h2>{t('databaseBackups')}</h2>
        <p className="backup-secondary">{t('backupHint')}</p>
      </header>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {state && (
        <PolicyForm
          state={state}
          draft={draft}
          disabled={disabled}
          saved={saved}
          date={date}
          change={change}
          save={save}
          reload={reloadPolicy}
          t={t}
        />
      )}
      <div className="backup-records">
        <div className="backup-records-heading">
          {state && (
            <dl className="backup-location">
              <dt>{t('backupDirectory')}</dt>
              <dd>
                <code>{displayPath(state.directory)}</code>
              </dd>
            </dl>
          )}
          <div className="backup-actions">
            <MdButton variant="text" icon={<RefreshCw size={16} />} disabled={busy || loading} onClick={refresh}>
              {t('refresh')}
            </MdButton>
            <MdButton variant="tonal" icon={<Save size={16} />} disabled={disabled || !state} onClick={create}>
              {t('backupCreate')}
            </MdButton>
          </div>
        </div>
        {running && (
          <div className="backup-actions">
            <MdSpinner aria-label={t('backupCreating')} />
            <span>{t('backupCreating')}</span>
            <MdButton variant="text" disabled={busy} onClick={cancel}>
              {t('cancel')}
            </MdButton>
          </div>
        )}
        {!running && jobStatus && (
          <p className="backup-secondary">
            {t('backupJob')} · {jobStatus}
          </p>
        )}
        {jobError && <MdBanner tone="warning">{jobError}</MdBanner>}
        {state?.last_result && (
          <p className="backup-secondary">
            {t('backupLastResult', { name: state.last_result.artifact.name })}
            {state.last_result.pruned > 0 && <> · {t('backupPruned', { count: state.last_result.pruned })}</>}
          </p>
        )}
        {loading && <MdSpinner aria-label={t('loading')} />}
        {items.map((item) => (
          <article key={item.name} className="backup-record">
            <div>
              <code>{item.name}</code>
              <p className="backup-secondary">
                {date(item.created_at)} · {size(item.size)} · {t(`backupTrigger_${item.trigger}`)}
              </p>
              {verified[item.name] && (
                <p role="status">{t(verified[item.name].valid ? 'backupLastValid' : 'backupLastInvalid')}</p>
              )}
            </div>
            <div className="backup-actions">
              <MdButton
                variant="text"
                icon={<ShieldCheck size={16} />}
                disabled={disabled}
                onClick={() => verify(item)}
              >
                {t('backupVerify')}
              </MdButton>
              <MdButton
                variant="text"
                icon={<Trash2 size={16} />}
                disabled={disabled}
                onClick={() => setDeleting(item)}
              >
                {t('backupDelete')}
              </MdButton>
            </div>
          </article>
        ))}
        {!items.length && !loading && !listFailed && (
          <MdCard variant="outlined" padding="md">
            <EmptyIllustration kind="downloads" title={t('backupNoArtifacts')} />
          </MdCard>
        )}
        {pages > 1 && (
          <div className="backup-actions">
            <MdButton variant="outlined" disabled={loading || page <= 1} onClick={() => loadPage(page - 1)}>
              {t('previousPage')}
            </MdButton>
            <span className="backup-secondary">{t('browsePage', { page, pages })}</span>
            <MdButton variant="outlined" disabled={loading || page >= pages} onClick={() => loadPage(page + 1)}>
              {t('nextPage')}
            </MdButton>
          </div>
        )}
      </div>
      <Recovery t={t} />
      <MdDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('backupDelete')}
        size="sm"
        className="backup-delete-dialog"
        actions={
          <>
            <MdButton variant="text" onClick={() => setDeleting(null)}>
              {t('cancel')}
            </MdButton>
            <MdButton
              variant="filled"
              onClick={() => {
                if (deleting) remove(deleting)
                setDeleting(null)
              }}
            >
              {t('backupDelete')}
            </MdButton>
          </>
        }
      >
        {deleting ? <p>{t('backupDeleteConfirm', { name: deleting.name })}</p> : null}
      </MdDialog>
    </div>
  )
}
