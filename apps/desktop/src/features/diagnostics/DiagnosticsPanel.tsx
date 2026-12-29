import {
  Badge,
  Button,
  Dropdown,
  MessageBar,
  MessageBarBody,
  Option,
  SearchBox,
  Spinner,
  Tab,
  TabList,
} from '@fluentui/react-components'
import {
  ArrowClockwiseRegular,
  ArrowDownloadRegular,
  GlobeRegular,
  PlayRegular,
  PulseRegular,
  ServerRegular,
  TextDescriptionRegular,
} from '@fluentui/react-icons'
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
import './diagnostics.css'

type DiagnosticsTab = 'logs' | 'nettest' | 'modules' | 'service'

const LOG_LEVELS = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE'] as const

function levelBadgeColor(level: string): 'danger' | 'warning' | 'informative' | 'subtle' {
  switch (level.toUpperCase()) {
    case 'ERROR':
      return 'danger'
    case 'WARN':
      return 'warning'
    case 'INFO':
      return 'informative'
    default:
      return 'subtle'
  }
}

function schedulerBadgeColor(status: string): 'brand' | 'success' | 'danger' | 'subtle' {
  switch (status) {
    case 'running':
      return 'brand'
    case 'idle':
      return 'success'
    case 'failed':
      return 'danger'
    default:
      return 'subtle'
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
      <TabList
        className="diagnostics-tabs"
        selectedValue={tab}
        onTabSelect={(_, data) => setTab(data.value as DiagnosticsTab)}
      >
        <Tab value="logs" icon={<TextDescriptionRegular />}>
          {t('diagnosticsTabLogs')}
        </Tab>
        <Tab value="nettest" icon={<GlobeRegular />}>
          {t('diagnosticsTabNetTest')}
        </Tab>
        <Tab value="modules" icon={<PulseRegular />}>
          {t('diagnosticsTabModules')}
        </Tab>
        <Tab value="service" icon={<ServerRegular />}>
          {t('diagnosticsTabService')}
        </Tab>
      </TabList>

      {error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      {tab === 'logs' && (
        <div className="diagnostics-section" data-testid="diagnostics-logs">
          <div className="diagnostics-toolbar">
            <div className="diagnostics-filters">
              <Dropdown
                className="diagnostics-select"
                aria-label={t('diagnosticsLogFile')}
                value={logFile || t('diagnosticsLogFile')}
                selectedOptions={logFile ? [logFile] : []}
                disabled={!logs?.files.length}
                onOptionSelect={(_, data) => setLogFile(data.optionValue ?? '')}
              >
                {(logs?.files ?? []).map((file) => (
                  <Option key={file.name} value={file.name}>
                    {file.name}
                  </Option>
                ))}
              </Dropdown>
              <Dropdown
                className="diagnostics-select"
                aria-label={t('diagnosticsLogLevel')}
                value={logLevel === 'ALL' ? t('diagnosticsLogLevelAll') : logLevel}
                selectedOptions={[logLevel]}
                onOptionSelect={(_, data) => setLogLevel(data.optionValue ?? 'ALL')}
              >
                {LOG_LEVELS.map((level) => (
                  <Option key={level} value={level}>
                    {level === 'ALL' ? t('diagnosticsLogLevelAll') : level}
                  </Option>
                ))}
              </Dropdown>
              <SearchBox
                className="diagnostics-search"
                aria-label={t('diagnosticsLogSearch')}
                placeholder={t('diagnosticsLogSearch')}
                value={logQuery}
                onChange={(_, data) => setLogQuery(data.value)}
              />
            </div>
            <div className="diagnostics-filters">
              <Button
                icon={logsLoading ? <Spinner size="tiny" /> : <ArrowClockwiseRegular />}
                disabled={logsLoading}
                onClick={() => void loadLogs()}
              >
                {t('refresh')}
              </Button>
              <Button
                appearance="primary"
                icon={exporting ? <Spinner size="tiny" /> : <ArrowDownloadRegular />}
                disabled={exporting || !logs?.files.length}
                onClick={() => void handleExportLogs()}
              >
                {t('diagnosticsLogExport')}
              </Button>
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
            <div className="diagnostics-empty">{t('diagnosticsLogNoFiles')}</div>
          ) : !logsLoading && logs && logs.entries.length === 0 ? (
            <div className="diagnostics-empty">{t('diagnosticsLogEmpty')}</div>
          ) : (
            <div className="diagnostics-log-list" role="log" aria-live="polite">
              {(logs?.entries ?? []).map((entry) => (
                <div key={`${entry.line}-${entry.timestamp}`} className="diagnostics-log-row">
                  <Badge appearance="filled" color={levelBadgeColor(entry.level)} size="small">
                    {entry.level}
                  </Badge>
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
            <Button
              appearance="primary"
              icon={<PlayRegular />}
              disabled={netLoading || targets.length === 0}
              onClick={() => void probeAllTargets()}
            >
              {t('diagnosticsNetTestRunAll')}
            </Button>
          </div>
          {!netLoading && targets.length === 0 ? (
            <div className="diagnostics-empty">{t('diagnosticsNetTestEmpty')}</div>
          ) : (
            <div className="diagnostics-grid">
              {targets.map((target) => {
                const result = netResults[target.id]
                const busy = !!netProbing[target.id]
                return (
                  <div key={target.id} className="diagnostics-card">
                    <div className="diagnostics-card-header">
                      <div className="diagnostics-card-title">
                        <strong>{target.name}</strong>
                        <span className="diagnostics-card-sub">{target.address}</span>
                      </div>
                      <Badge appearance="filled" color={result ? (result.ok ? 'success' : 'danger') : 'subtle'}>
                        {result
                          ? result.ok
                            ? t('diagnosticsNetTestOk')
                            : t('diagnosticsNetTestFail')
                          : t('diagnosticsNetTestPending')}
                      </Badge>
                    </div>
                    {result?.error && <div className="diagnostics-card-sub">{result.error}</div>}
                    <div className="diagnostics-card-footer">
                      <span className="diagnostics-meta">
                        {result?.latency_ms != null ? t('diagnosticsNetTestLatency', { ms: result.latency_ms }) : ''}
                      </span>
                      <Button
                        size="small"
                        disabled={busy}
                        icon={busy ? <Spinner size="tiny" /> : <PlayRegular />}
                        onClick={() => void probeTarget(target.id)}
                      >
                        {t('diagnosticsNetTestRun')}
                      </Button>
                    </div>
                  </div>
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
            <Button
              appearance="primary"
              icon={<PulseRegular />}
              disabled={modulesLoading || !modules.some((m) => m.active && m.can_test)}
              onClick={() => void checkActiveModules()}
            >
              {t('diagnosticsModuleTestAll')}
            </Button>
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
                    <div key={item.id} className="diagnostics-card">
                      <div className="diagnostics-card-header">
                        <div className="diagnostics-card-title">
                          <strong>{item.name}</strong>
                          <span className="diagnostics-card-sub">{item.subtype}</span>
                        </div>
                        <Badge
                          appearance="filled"
                          color={result ? (result.ok ? 'success' : 'danger') : item.active ? 'informative' : 'subtle'}
                        >
                          {result
                            ? result.ok
                              ? t('diagnosticsModuleHealthy')
                              : t('diagnosticsModuleUnhealthy')
                            : item.active
                              ? t('diagnosticsModuleActive')
                              : t('diagnosticsModuleInactive')}
                        </Badge>
                      </div>
                      {result?.message && <div className="diagnostics-card-sub">{result.message}</div>}
                      <div className="diagnostics-card-footer">
                        <span className="diagnostics-meta">
                          {result ? t('diagnosticsNetTestLatency', { ms: result.latency_ms }) : ''}
                        </span>
                        {item.can_test ? (
                          <Button
                            size="small"
                            disabled={busy}
                            icon={busy ? <Spinner size="tiny" /> : <PlayRegular />}
                            onClick={() => void checkModule(item.id)}
                          >
                            {t('diagnosticsModuleTest')}
                          </Button>
                        ) : (
                          <Badge appearance="outline" size="small">
                            {t('diagnosticsModuleNoCheck')}
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'service' && (
        <div className="diagnostics-section" data-testid="diagnostics-service">
          {triggeredNotice && (
            <MessageBar intent="success" role="status">
              <MessageBarBody>{triggeredNotice}</MessageBarBody>
            </MessageBar>
          )}
          {serviceStatus && (
            <>
              <div className="diagnostics-summary-grid">
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeHost')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.hostname || '—'}</span>
                </div>
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeOs')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.operating_system}</span>
                </div>
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeVersion')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.system.version}</span>
                </div>
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeUptime')}</span>
                  <span className="diagnostics-stat-value">{formatUptime(serviceStatus.system.runtime_seconds)}</span>
                </div>
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeMemory')}</span>
                  <span className="diagnostics-stat-value">
                    {formatMemory(serviceStatus.system.daemon_memory, language)}
                  </span>
                </div>
                <div className="diagnostics-stat">
                  <span className="diagnostics-stat-label">{t('diagnosticsRuntimeActiveJobs')}</span>
                  <span className="diagnostics-stat-value">{serviceStatus.active_jobs}</span>
                </div>
              </div>

              <div className="diagnostics-group">
                <h3 className="diagnostics-group-title">{t('diagnosticsSchedulerTitle')}</h3>
                {serviceStatus.scheduler_jobs.length === 0 ? (
                  <div className="diagnostics-empty">{t('diagnosticsSchedulerEmpty')}</div>
                ) : (
                  <div className="diagnostics-list">
                    {serviceStatus.scheduler_jobs.map((job) => {
                      const busy = !!triggeringJob[job.id]
                      return (
                        <div key={job.id} className="diagnostics-row">
                          <div className="diagnostics-row-main">
                            <div className="diagnostics-row-title">
                              <strong>{job.name}</strong>
                              <Badge appearance="outline" size="small">
                                {t(
                                  job.kind === 'workflow'
                                    ? 'diagnosticsSchedulerKindWorkflow'
                                    : 'diagnosticsSchedulerKindService',
                                )}
                              </Badge>
                              <Badge appearance="filled" color={schedulerBadgeColor(job.status)} size="small">
                                {t(`diagnosticsSchedulerStatus_${job.status}` as TranslationKey)}
                              </Badge>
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
                            <Button
                              size="small"
                              disabled={busy}
                              icon={busy ? <Spinner size="tiny" /> : <PlayRegular />}
                              onClick={() => void triggerJob(job)}
                            >
                              {t('diagnosticsSchedulerTrigger')}
                            </Button>
                          )}
                        </div>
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
                      <div key={job.id} className="diagnostics-row">
                        <div className="diagnostics-row-main">
                          <div className="diagnostics-row-title">
                            <strong>{job.title}</strong>
                            <Badge appearance="outline" size="small">
                              {KNOWN_JOB_STATES.has(job.state)
                                ? t(`diagnosticsJobState_${job.state}` as TranslationKey)
                                : job.state}
                            </Badge>
                          </div>
                          <div className="diagnostics-row-meta">
                            <span>{formatDate(job.created_at)}</span>
                            {job.detail && <span>{job.detail}</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {serviceLoading && !serviceStatus && <Spinner size="small" label={t('loading')} />}
        </div>
      )}
    </section>
  )
}
