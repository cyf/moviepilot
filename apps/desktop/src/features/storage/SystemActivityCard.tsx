import { useEffect, useRef, useState } from 'react'
import { useDesktopSnapshot } from '@/app/use-desktop-snapshot'
import { api, errorMessage } from '@/shared/api/client'
import type { SystemActivity, SystemProcess, SystemSummary } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdBanner, MdCard, MdProgressBar, MdSpinner } from '@/shared/material'
import './system-overview.css'

const loadSummary = async () => {
  const summary = await api({ type: 'system_summary' })
  return typeof summary?.hostname === 'string' ? summary : undefined
}
const loadActivity = async () => {
  const activity = await api({ type: 'system_activity' })
  return typeof activity?.cpu_percent === 'number' && Number.isFinite(activity.cpu_percent) ? activity : undefined
}

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string
type Props = { size: (bytes: number) => string; t: Translate; locale: string }

export function SystemActivityCard({ size, t, locale }: Props) {
  const summary = useDesktopSnapshot<SystemSummary | undefined>(loadSummary, { interval: 60000 })
  const activity = useDesktopSnapshot<SystemActivity | undefined>(loadActivity, { interval: 3000 })
  const [processes, setProcesses] = useState<SystemProcess[]>([])
  const [failure, setFailure] = useState<unknown>()
  const [loading, setLoading] = useState(false)
  const request = useRef(0)

  useEffect(
    () => () => {
      request.current++
    },
    [],
  )

  async function loadProcesses() {
    if (loading) return
    const id = ++request.current
    setLoading(true)
    setFailure(undefined)
    try {
      const value = await api({ type: 'system_processes' })
      if (id === request.current) setProcesses(value)
    } catch (error) {
      if (id === request.current) setFailure(error)
    } finally {
      if (id === request.current) setLoading(false)
    }
  }

  if (!summary) return null
  const duration = (seconds: number) =>
    t('dashboardSystemDuration', {
      days: Math.floor(seconds / 86400),
      hours: Math.floor((seconds % 86400) / 3600),
      minutes: Math.floor((seconds % 3600) / 60),
    })
  const usedMemory = Math.max(0, summary.total_memory - summary.available_memory)
  const memoryFraction = summary.total_memory > 0 ? usedMemory / summary.total_memory : 0
  const cpuPercent = activity ? Math.max(0, Math.min(100, activity.cpu_percent)) : null
  const counters: [TranslationKey, string][] = [
    ['dashboardHost', summary.hostname],
    ['dashboardOperatingSystem', summary.operating_system],
    ['dashboardSystemVersion', summary.version],
    ['dashboardDaemonRuntime', duration(summary.runtime_seconds)],
    ['dashboardDaemonMemory', size(summary.daemon_memory)],
    [
      'dashboardAvailableMemory',
      t('dashboardMemoryCapacity', { available: size(summary.available_memory), total: size(summary.total_memory) }),
    ],
  ]
  if (activity)
    counters.push(
      [
        'dashboardCpuUsage',
        new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
          activity.cpu_percent / 100,
        ),
      ],
      ['dashboardNetworkReceived', `${size(activity.received_per_second)}/s`],
      ['dashboardNetworkSent', `${size(activity.sent_per_second)}/s`],
    )
  return (
    <MdCard variant="filled" padding="md" className="dashboard-section">
      <section className="dashboard-system">
        <h2>{t('dashboardSystem')}</h2>
        <div className="system-bars">
          {cpuPercent !== null && (
            <div className="system-bar-item">
              <div className="system-bar-label">
                <span>{t('dashboardCpuUsage')}</span>
                <span>
                  {new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
                    cpuPercent / 100,
                  )}
                </span>
              </div>
              <MdProgressBar value={cpuPercent / 100} />
            </div>
          )}
          <div className="system-bar-item">
            <div className="system-bar-label">
              <span>{t('dashboardAvailableMemory')}</span>
              <span>
                {t('dashboardMemoryCapacity', {
                  available: size(summary.available_memory),
                  total: size(summary.total_memory),
                })}
              </span>
            </div>
            <MdProgressBar value={memoryFraction} />
          </div>
        </div>
        <dl className="system-counters">
          {counters.map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <details
          onToggle={(event) => {
            if (event.currentTarget.open) void loadProcesses()
          }}
        >
          <summary>{t('dashboardProcesses')}</summary>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBlock: 8 }}>
              <MdSpinner aria-label={t('loading')} />
              <span>{t('loading')}</span>
            </div>
          ) : failure != null ? (
            <MdBanner tone="error">{errorMessage(failure)}</MdBanner>
          ) : (
            <table className="system-process-table" aria-label={t('dashboardProcesses')}>
              <thead>
                <tr>
                  <th>PID</th>
                  <th>{t('dashboardProcessName')}</th>
                  <th>{t('dashboardProcessMemory')}</th>
                  <th>{t('dashboardProcessRuntime')}</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((process) => (
                  <tr key={process.pid}>
                    <td>{process.pid}</td>
                    <td>{process.name}</td>
                    <td>{size(process.memory)}</td>
                    <td>{duration(process.runtime_seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      </section>
    </MdCard>
  )
}
