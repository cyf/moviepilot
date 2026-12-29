import { Activity, Download, FileText, Globe, Play, RefreshCw, Search, Server } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type {
  DiagnosticModuleInfo,
  DiagnosticModuleResult,
  DiagnosticsServiceStatus,
  NetworkTargetInfo,
  NetworkTestResult,
  ScheduledJobStatus,
  SystemLogsPage,
} from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { useTranslation } from '@/shared/i18n/useTranslation'
import {
  EmptyIllustration,
  MdBadge,
  type MdBadgeTone,
  MdBanner,
  MdButton,
  MdCard,
  MdSelect,
  MdSpinner,
  MdTab,
  MdTabs,
  MdTextField,
} from '@/shared/material'
import './diagnostics.css'

type DiagnosticsTab = 'logs' | 'nettest' | 'modules' | 'service'
const DIAGNOSTICS_TABS: readonly DiagnosticsTab[] = ['logs', 'nettest', 'modules', 'service']

const LOG_LEVELS = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE'] as const

function levelBadgeTone(level: string): MdBadgeTone {
  switch (level.toUpperCase()) {
    case 'ERROR':
      return 'error'
    case 'WARN':
      return 'warning'
    case 'INFO':
      return 'primary'
    default:
      return 'neutral'
  }
}

function schedulerBadgeTone(status: string): MdBadgeTone {
  switch (status) {
    case 'running':
      return 'primary'
    case 'idle':
      return 'success'
    case 'failed':
      return 'error'
    default:
      return 'neutral'
  }
}

function formatMemory(bytes: number, locale: string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(mb)} MB`
}

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hrs > 0) return `${hrs}h ${mins}m`
  if (mins > 0) return `${mins}m ${secs}s`
  return `${secs}s`
}

const KNOWN_JOB_STATES = new Set(['queued', 'running', 'completed', 'failed', 'cancelled'])

export function DiagnosticsPanel({ revision }: { revision: number }) {
  const { t, language } = useTranslation()
  const [tab, setTab] = useState<DiagnosticsTab>('logs')
  const [error, setError] = useState<string>('')

  // Logs state
  const [logs, setLogs] = useState<SystemLogsPage | null>(null)
  const [logsLoading, setLogsLoading] = useState(false)
  const [logFile, setLogFile] = useState<string>('')
  const [logLevel, setLogLevel] = useState<string>('ALL')
  const [logQuery, setLogQuery] = useState<string>('')
  const [exporting, setExporting] = useState(false)

  // NetTest state
  const [targets, setTargets] = useState<NetworkTargetInfo[]>([])
  const [netResults, setNetResults] = useState<Record<string, NetworkTestResult>>({})
  const [netProbing, setNetProbing] = useState<Record<string, boolean>>({})
  const [netLoading, setNetLoading] = useState(false)

  // Modules state
  const [modules, setModules] = useState<DiagnosticModuleInfo[]>([])
  const [moduleResults, setModuleResults] = useState<Record<string, DiagnosticModuleResult>>({})
  const [moduleTesting, setModuleTesting] = useState<Record<string, boolean>>({})
  const [modulesLoading, setModulesLoading] = useState(false)

  // Service / Scheduler state
  const [serviceStatus, setServiceStatus] = useState<DiagnosticsServiceStatus | null>(null)
  const [serviceLoading, setServiceLoading] = useState(false)
  const [triggeringJob, setTriggeringJob] = useState<Record<string, boolean>>({})
  const [triggeredNotice, setTriggeredNotice] = useState<string>('')

  const formatDate = useCallback(
    (value: string | null | undefined) => {
      if (!value) return t('diagnosticsSchedulerNever')
      const parsed = new Date(value)
      return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString(language)
    },
    [language, t],
  )

  const loadLogs = useCallback(async () => {
    if (!desktop) return
    setLogsLoading(true)
    setError('')
    try {
      const page = await api({
        type: 'system_logs',
        args: {
          file: logFile || null,
          level: logLevel === 'ALL' ? null : logLevel,
          query: logQuery.trim() || null,
          limit: 200,
        },
      })
      setLogs(page)
      if (!logFile && page.selected_file) setLogFile(page.selected_file)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLogsLoading(false)
    }
  }, [logFile, logLevel, logQuery])

  const loadNetTargets = useCallback(async () => {
    if (!desktop) return
    setNetLoading(true)
    setError('')
    try {
      setTargets(await api({ type: 'network_targets' }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setNetLoading(false)
    }
  }, [])

  const loadModules = useCallback(async () => {
    if (!desktop) return
    setModulesLoading(true)
    setError('')
    try {
      setModules(await api({ type: 'diagnostic_modules' }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setModulesLoading(false)
    }
  }, [])

  const loadService = useCallback(async () => {
    if (!desktop) return
    setServiceLoading(true)
    setError('')
    try {
      setServiceStatus(await api({ type: 'diagnostics_service_status' }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setServiceLoading(false)
    }
  }, [])

  useEffect(() => {
    void revision
    if (tab === 'logs') void loadLogs()
    else if (tab === 'nettest') void loadNetTargets()
    else if (tab === 'modules') void loadModules()
    else if (tab === 'service') void loadService()
  }, [tab, revision, loadLogs, loadNetTargets, loadModules, loadService])

  async function handleExportLogs() {
    if (!desktop || exporting) return
    setExporting(true)
    setError('')
    try {
      const exported = await api({
        type: 'export_system_logs',
        args: {
          file: logFile || null,
          level: logLevel === 'ALL' ? null : logLevel,
          query: logQuery.trim() || null,
        },
      })
      const blob = new Blob([exported.content], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = exported.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  async function probeTarget(targetId: string) {
    setNetProbing((prev) => ({ ...prev, [targetId]: true }))
    setError('')
    try {
      const result = await api({ type: 'run_network_test', args: { target_id: targetId } })
      setNetResults((prev) => ({ ...prev, [targetId]: result }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setNetProbing((prev) => ({ ...prev, [targetId]: false }))
    }
  }

  async function probeAllTargets() {
    await Promise.all(targets.map((target) => probeTarget(target.id)))
  }

  async function checkModule(id: string) {
    setModuleTesting((prev) => ({ ...prev, [id]: true }))
    setError('')
    try {
      const result = await api({ type: 'test_diagnostic_module', args: { id } })
      setModuleResults((prev) => ({ ...prev, [id]: result }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setModuleTesting((prev) => ({ ...prev, [id]: false }))
    }
  }

  async function checkActiveModules() {
    const candidates = modules.filter((m) => m.active && m.can_test)
    await Promise.all(candidates.map((m) => checkModule(m.id)))
  }

  async function triggerJob(job: ScheduledJobStatus) {
    setTriggeringJob((prev) => ({ ...prev, [job.id]: true }))
    setError('')
    setTriggeredNotice('')
    try {
      await api({ type: 'run_scheduled_job', args: { id: job.id } })
      setTriggeredNotice(`${job.name}: ${t('diagnosticsSchedulerTriggered')}`)
      await loadService()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setTriggeringJob((prev) => ({ ...prev, [job.id]: false }))
    }
  }

  const groupedModules = useMemo(() => {
    const groups = new Map<string, DiagnosticModuleInfo[]>()
    for (const item of modules) {
      const list = groups.get(item.category) ?? []
      list.push(item)
      groups.set(item.category, list)
    }
    return [...groups.entries()]
  }, [modules])

  return (
    <section className="diagnostics-panel" aria-label={t('diagnostics')}>
      <MdTabs
        className="diagnostics-tabs"
        activeIndex={Math.max(0, DIAGNOSTICS_TABS.indexOf(tab))}
        onChange={(index) => {
          const next = DIAGNOSTICS_TABS[index]
          if (next) setTab(next)
        }}
      >
        <MdTab active={tab === 'logs'} icon={<FileText size={16} />}>
          {t('diagnosticsTabLogs')}
        </MdTab>
        <MdTab active={tab === 'nettest'} icon={<Globe size={16} />}>
          {t('diagnosticsTabNetTest')}
        </MdTab>
        <MdTab active={tab === 'modules'} icon={<Activity size={16} />}>
          {t('diagnosticsTabModules')}
        </MdTab>
        <MdTab active={tab === 'service'} icon={<Server size={16} />}>
          {t('diagnosticsTabService')}
        </MdTab>
      </MdTabs>

      {error && <MdBanner tone="error">{error}</MdBanner>}

      {tab === 'logs' && (
        <div className="diagnostics-section" data-testid="diagnostics-logs">
          <div className="diagnostics-toolbar">
            <div className="diagnostics-filters">
              <MdSelect
                containerClassName="diagnostics-select"
                aria-label={t('diagnosticsLogFile')}
                value={logFile}
                disabled={!logs?.files.length}
                onValueChange={(value) => setLogFile(value)}
              >
                {!logs?.files.length ? <option value="">{t('diagnosticsLogFile')}</option> : null}
                {(logs?.files ?? []).map((file) => (
                  <option key={file.name} value={file.name}>
                    {file.name}
                  </option>
                ))}
              </MdSelect>
              <MdSelect
                containerClassName="diagnostics-select"
                aria-label={t('diagnosticsLogLevel')}
                value={logLevel}
                onValueChange={(value) => setLogLevel(value || 'ALL')}
              >
                {LOG_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level === 'ALL' ? t('diagnosticsLogLevelAll') : level}
                  </option>
                ))}
              </MdSelect>
              <MdTextField
                containerClassName="diagnostics-search"
                type="search"
                aria-label={t('diagnosticsLogSearch')}
                placeholder={t('diagnosticsLogSearch')}
                leadingIcon={<Search size={16} />}
                value={logQuery}
                onValueChange={setLogQuery}
              />
            </div>
            <div className="diagnostics-filters">
              <MdButton
                variant="tonal"
                icon={logsLoading ? <MdSpinner /> : <RefreshCw size={16} />}
                disabled={logsLoading}
                onClick={() => void loadLogs()}
              >
                {t('refresh')}
              </MdButton>
              <MdButton
                variant="filled"
                icon={exporting ? <MdSpinner /> : <Download size={16} />}
                disabled={exporting || !logs?.files.length}
                onClick={() => void handleExportLogs()}
              >
                {t('diagnosticsLogExport')}
              </MdButton>
            </div>
          </div>

          {logs && logs.files.length > 0 && (
            <div className="diagnostics-meta">
              {t('diagnosticsLogShowing', {
                shown: logs.entries.length,
                total: logs.total_matching,
              })}
            </div>
          )}

          {!logsLoading && (!logs || logs.files.length === 0) ? (
            <MdCard variant="outlined" padding="md">
              <EmptyIllustration kind="search" title={t('diagnosticsLogNoFiles')} />
            </MdCard>
          ) : !logsLoading && logs && logs.entries.length === 0 ? (
            <MdCard variant="outlined" padding="md">
              <EmptyIllustration kind="search" title={t('diagnosticsLogEmpty')} />
            </MdCard>
          ) : (
            <div className="diagnostics-log-list" role="log" aria-live="polite">
              {(logs?.entries ?? []).map((entry) => (
                <div key={`${entry.line}-${entry.timestamp}`} className="diagnostics-log-row">
                  <MdBadge variant="filled" tone={levelBadgeTone(entry.level)}>
                    {entry.level}
                  </MdBadge>
                  <span className="diagnostics-log-ts">{entry.timestamp || `#${entry.line}`}</span>
                  <span className="diagnostics-log-msg">
                    {entry.target ? <span className="diagnostics-log-target">{entry.target}:</span> : null}
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'nettest' && (
        <div className="diagnostics-section" data-testid="diagnostics-nettest">
          <div className="diagnostics-toolbar">
            <span className="diagnostics-meta">{t('diagnosticsNetTestTargets', { count: targets.length })}</span>
            <MdButton
              variant="filled"
              icon={<Play size={16} />}
              disabled={netLoading || targets.length === 0}
              onClick={() => void probeAllTargets()}
            >
              {t('diagnosticsNetTestRunAll')}
            </MdButton>
          </div>
          {!netLoading && targets.length === 0 ? (
            <MdCard variant="outlined" padding="md">
              <EmptyIllustration kind="sites" title={t('diagnosticsNetTestEmpty')} />
            </MdCard>
          ) : (
            <div className="diagnostics-grid">
              {targets.map((target) => {
                const result = netResults[target.id]
                const busy = !!netProbing[target.id]
                return (
                  <MdCard key={target.id} variant="outlined" padding="md" className="diagnostics-card">
                    <div className="diagnostics-card-header">
                      <div className="diagnostics-card-title">
                        <strong>{target.name}</strong>
                        <span className="diagnostics-card-sub">{target.address}</span>
                      </div>
                      <MdBadge variant="tonal" tone={result ? (result.ok ? 'success' : 'error') : 'neutral'}>
                        {result
                          ? result.ok
                            ? t('diagnosticsNetTestOk')
                            : t('diagnosticsNetTestFail')
                          : t('diagnosticsNetTestPending')}
                      </MdBadge>
                    </div>
                    {result?.error && <div className="diagnostics-card-sub">{result.error}</div>}
                    <div className="diagnostics-card-footer">
                      <span className="diagnostics-meta">
                        {result?.latency_ms != null ? t('diagnosticsNetTestLatency', { ms: result.latency_ms }) : ''}
                      </span>
                      <MdButton
                        variant="tonal"
                        disabled={busy}
                        icon={busy ? <MdSpinner /> : <Play size={14} />}
                        onClick={() => void probeTarget(target.id)}
                      >
                        {t('diagnosticsNetTestRun')}
                      </MdButton>
                    </div>
                  </MdCard>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'modules' && (
        <div className="diagnostics-section" data-testid="diagnostics-modules">
          <div className="diagnostics-toolbar">
            <span className="diagnostics-meta">{t('diagnosticsModuleCount', { count: modules.length })}</span>
            <MdButton
              variant="filled"
              icon={<Activity size={16} />}
              disabled={modulesLoading || !modules.some((m) => m.active && m.can_test)}
              onClick={() => void checkActiveModules()}
            >
              {t('diagnosticsModuleTestAll')}
            </MdButton>
          </div>
          {groupedModules.map(([category, items]) => (
            <div key={category} className="diagnostics-group">
              <h3 className="diagnostics-group-title">
                {t(`diagnosticsModuleCategory_${category}` as TranslationKey)}
              </h3>
              <div className="diagnostics-grid">
                {items.map((item) => {
                  const result = moduleResults[item.id]
                  const busy = !!moduleTesting[item.id]
                  return (
                    <MdCard key={item.id} variant="outlined" padding="md" className="diagnostics-card">
                      <div className="diagnostics-card-header">
                        <div className="diagnostics-card-title">
                          <strong>{item.name}</strong>
                          <span className="diagnostics-card-sub">{item.subtype}</span>
                        </div>
                        <MdBadge
                          variant="tonal"
                          tone={result ? (result.ok ? 'success' : 'error') : item.active ? 'primary' : 'neutral'}
                        >
                          {result
                            ? result.ok
                              ? t('diagnosticsModuleHealthy')
                              : t('diagnosticsModuleUnhealthy')
                            : item.active
                              ? t('diagnosticsModuleActive')
                              : t('diagnosticsModuleInactive')}
                        </MdBadge>
                      </div>
                      {result?.message && <div className="diagnostics-card-sub">{result.message}</div>}
                      <div className="diagnostics-card-footer">
                        <span className="diagnostics-meta">
                          {result ? t('diagnosticsNetTestLatency', { ms: result.latency_ms }) : ''}
                        </span>
                        {item.can_test ? (
                          <MdButton
                            variant="tonal"
                            disabled={busy}
                            icon={busy ? <MdSpinner /> : <Play size={14} />}
                            onClick={() => void checkModule(item.id)}
                          >
                            {t('diagnosticsModuleTest')}
                          </MdButton>
                        ) : (
                          <MdBadge variant="outlined" tone="neutral">
                            {t('diagnosticsModuleNoCheck')}
                          </MdBadge>
                        )}
                      </div>
                    </MdCard>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'service' && (
        <div className="diagnostics-section" data-testid="diagnostics-service">
          {triggeredNotice && <MdBanner tone="success">{triggeredNotice}</MdBanner>}
          {serviceStatus && (
            <>
              <div className="diagnostics-summary-grid">
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeHost')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.hostname || '—'}</span>
                </MdCard>
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeOs')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.operating_system}</span>
                </MdCard>
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeVersion')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.version}</span>
                </MdCard>
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeUptime')}</span>
                  <span className="diagnostics-stat-value">{formatUptime(serviceStatus.system.runtime_seconds)}</span>
                </MdCard>
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeMemory')}</span>
                  <span className="diagnostics-stat-value">
                    {formatMemory(serviceStatus.system.daemon_memory, language)}
                  </span>
                </MdCard>
                <MdCard variant="filled" padding="sm" className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeActiveJobs')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.active_jobs}</span>
                </MdCard>
              </div>

              <div className="diagnostics-group">
                <h3 className="diagnostics-group-title">{t('diagnosticsSchedulerTitle')}</h3>
                {serviceStatus.scheduler_jobs.length === 0 ? (
                  <MdCard variant="outlined" padding="md">
                    <EmptyIllustration kind="workflows" title={t('diagnosticsSchedulerEmpty')} />
                  </MdCard>
                ) : (
                  <div className="diagnostics-list">
                    {serviceStatus.scheduler_jobs.map((job) => {
                      const busy = !!triggeringJob[job.id]
                      return (
                        <MdCard key={job.id} variant="outlined" padding="sm" className="diagnostics-row">
                          <div className="diagnostics-row-main">
                            <div className="diagnostics-row-title">
                              <strong>{job.name}</strong>
                              <MdBadge variant="outlined" tone="neutral">
                                {t(
                                  job.kind === 'workflow'
                                    ? 'diagnosticsSchedulerKindWorkflow'
                                    : 'diagnosticsSchedulerKindService',
                                )}
                              </MdBadge>
                              <MdBadge variant="tonal" tone={schedulerBadgeTone(job.status)}>
                                {t(`diagnosticsSchedulerStatus_${job.status}` as TranslationKey)}
                              </MdBadge>
                            </div>
                            <div className="diagnostics-row-meta">
                              <span>
                                {t('diagnosticsSchedulerLastRun')}: {formatDate(job.last_run_at)}
                              </span>
                              <span>
                                {t('diagnosticsSchedulerNextRun')}: {formatDate(job.next_run_at)}
                              </span>
                            </div>
                          </div>
                          {job.can_trigger && (
                            <MdButton
                              variant="tonal"
                              disabled={busy}
                              icon={busy ? <MdSpinner /> : <Play size={14} />}
                              onClick={() => void triggerJob(job)}
                            >
                              {t('diagnosticsSchedulerTrigger')}
                            </MdButton>
                          )}
                        </MdCard>
                      )
                    })}
                  </div>
                )}
              </div>

              {serviceStatus.recent_jobs.length > 0 && (
                <div className="diagnostics-group">
                  <h3 className="diagnostics-group-title">{t('diagnosticsRecentJobs')}</h3>
                  <div className="diagnostics-list">
                    {serviceStatus.recent_jobs.map((job) => (
                      <MdCard key={job.id} variant="outlined" padding="sm" className="diagnostics-row">
                        <div className="diagnostics-row-main">
                          <div className="diagnostics-row-title">
                            <strong>{job.title}</strong>
                            <MdBadge variant="outlined" tone="neutral">
                              {KNOWN_JOB_STATES.has(job.state)
                                ? t(`diagnosticsJobState_${job.state}` as TranslationKey)
                                : job.state}
                            </MdBadge>
                          </div>
                          <div className="diagnostics-row-meta">
                            <span>{formatDate(job.created_at)}</span>
                            {job.detail && <span>{job.detail}</span>}
                          </div>
                        </div>
                      </MdCard>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {serviceLoading && !serviceStatus && <MdSpinner aria-label={t('loading')} />}
        </div>
      )}
    </section>
  )
}
