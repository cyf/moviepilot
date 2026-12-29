import { ArrowDown, ArrowUp, Download, HardDrive, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDesktopSnapshot } from '@/app/use-desktop-snapshot'
import { api } from '@/shared/api/client'
import type { TranslationKey } from '@/shared/i18n'
import { MdBadge, MdCard, MdProgressBar } from '@/shared/material'
import './queue.css'

const readTransfer = () => api({ type: 'downloader_statistics' })

export function TransferStatistics({
  size,
  t,
}: {
  size: (bytes: number) => string
  t: (key: TranslationKey) => string
}) {
  const statistics = useDesktopSnapshot(readTransfer, { interval: 3000 })
  if (!statistics || !Number.isFinite(statistics.download_speed)) return null

  const totalSpeed = Math.max(1, statistics.download_speed + statistics.upload_speed)
  const totalTransferred = Math.max(1, statistics.downloaded + statistics.uploaded)

  const tiles: {
    key: TranslationKey
    value: string
    icon: ReactNode
    tone: 'primary' | 'tertiary' | 'secondary' | 'neutral'
    barValue?: number
  }[] = [
    {
      key: 'downloaderCurrentDownload',
      value: `${size(statistics.download_speed)}/s`,
      icon: <ArrowDown size={16} />,
      tone: 'primary',
      barValue: statistics.download_speed / totalSpeed,
    },
    {
      key: 'downloaderCurrentUpload',
      value: `${size(statistics.upload_speed)}/s`,
      icon: <ArrowUp size={16} />,
      tone: 'tertiary',
      barValue: statistics.upload_speed / totalSpeed,
    },
    {
      key: 'downloaderTotalDownload',
      value: size(statistics.downloaded),
      icon: <Download size={16} />,
      tone: 'primary',
      barValue: statistics.downloaded / totalTransferred,
    },
    {
      key: 'downloaderTotalUpload',
      value: size(statistics.uploaded),
      icon: <Upload size={16} />,
      tone: 'secondary',
      barValue: statistics.uploaded / totalTransferred,
    },
  ]

  if (statistics.free_space != null) {
    tiles.push({
      key: 'downloaderFreeSpace',
      value: size(statistics.free_space),
      icon: <HardDrive size={16} />,
      tone: 'neutral',
    })
  }

  return (
    <section className="dashboard-section downloader-statistics">
      <h2>{t('downloaderTransferStatistics')}</h2>
      <div className="transfer-stats-grid">
        {tiles.map(({ key, value, icon, tone, barValue }) => (
          <MdCard key={key} variant="filled" padding="sm" className="transfer-stat-tile">
            <div className="transfer-stat-header">
              <span>{t(key)}</span>
              <MdBadge variant="tonal" tone={tone} icon={icon}>
                {value}
              </MdBadge>
            </div>
            <div className="transfer-stat-value">{value}</div>
            {barValue !== undefined ? (
              <div className="transfer-stat-bar">
                <MdProgressBar value={barValue} max={1} />
              </div>
            ) : null}
          </MdCard>
        ))}
      </div>
    </section>
  )
}
