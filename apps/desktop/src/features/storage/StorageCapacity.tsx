import { useDesktopSnapshot } from '@/app/use-desktop-snapshot'
import { api } from '@/shared/api/client'
import type { TranslationKey } from '@/shared/i18n'
import { MdCard, MdProgressBar } from '@/shared/material'
import './system-overview.css'

const readUsage = () => api({ type: 'storage_usage' })

export function StorageCapacity({
  revision,
  size,
  t,
}: {
  revision: number
  size: (bytes: number) => string
  t: (key: TranslationKey, values?: Record<string, string>) => string
}) {
  const usage = useDesktopSnapshot(readUsage, { revision })
  if (!usage || !Number.isFinite(usage.total)) return null
  const used = Math.max(0, usage.total - usage.available)
  const label = t('dashboardStorageUsage')
  const total = usage.total || 1

  return (
    <MdCard variant="filled" padding="md" className="dashboard-section storage-usage">
      <section className="mp-storage-usage" aria-label={label}>
        <div className="mp-storage-usage-header">
          <h2>{label}</h2>
          <p>{t('dashboardStorageCapacity', { used: size(used), total: size(usage.total) })}</p>
        </div>
        <div role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={total}>
          <MdProgressBar value={used} max={total} />
        </div>
      </section>
    </MdCard>
  )
}
