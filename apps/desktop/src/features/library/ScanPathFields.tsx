import { Plus, X } from 'lucide-react'
import type { PathMapping } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdIconButton, MdTextField } from '@/shared/material'
import './scan-paths.css'

export function ScanPathFields({
  paths,
  change,
  t,
}: {
  paths: readonly PathMapping[]
  change: (paths: PathMapping[]) => void
  t: (key: TranslationKey, params?: Record<string, number>) => string
}) {
  const update = (index: number, side: keyof PathMapping, value: string) =>
    change(paths.map((path, row) => (row === index ? { ...path, [side]: value } : path)))
  return (
    <section className="scan-paths full-width">
      <h3>{t('serverScanPaths')}</h3>
      {paths.map(({ local, remote }, index) => (
        <div className="scan-path-row" key={index}>
          <MdTextField
            label={t('serverScanLocalPath')}
            required
            maxLength={4096}
            value={local}
            onValueChange={(value) => update(index, 'local', value)}
          />
          <MdTextField
            label={t('serverScanPath')}
            required
            maxLength={4096}
            value={remote}
            onValueChange={(value) => update(index, 'remote', value)}
          />
          <MdIconButton
            icon={<X size={16} />}
            aria-label={t('serverRemoveScanPath', { row: index + 1 })}
            onClick={() => change(paths.filter((_, row) => row !== index))}
          />
        </div>
      ))}
      <MdButton
        type="button"
        variant="text"
        icon={<Plus size={15} />}
        disabled={paths.length >= 32}
        onClick={() => change([...paths, { local: '', remote: '' }])}
      >
        {t('serverAddScanPath')}
      </MdButton>
    </section>
  )
}
