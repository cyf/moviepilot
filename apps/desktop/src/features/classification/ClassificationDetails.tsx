import type { ClassificationSnapshot } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'

const origins = {
  automatic: 'classificationAutomaticOrigin',
  fallback: 'classificationFallbackOrigin',
  manual: 'classificationManualOrigin',
} satisfies Record<string, TranslationKey>

export function ClassificationDetails({
  snapshot,
  t,
}: {
  snapshot?: ClassificationSnapshot | null
  t: (key: TranslationKey) => string
}) {
  if (!snapshot) return null
  const { effective, recommended, labels, policy_revision: revision } = snapshot
  return (
    <div
      className="download-classification"
      style={{ fontSize: '0.75rem', color: 'var(--md-sys-color-on-surface-variant)' }}
    >
      <span>
        {t('classificationEffective')} · <strong>{effective?.name ?? t('classificationNone')}</strong>
        {effective && <> · {t(origins[effective.origin])}</>}
      </span>
      {recommended?.category_id !== effective?.category_id && (
        <span>
          {t('classificationRecommended')} · {recommended?.name ?? t('classificationNone')}
        </span>
      )}
      {!!effective?.path.length && (
        <code style={{ fontFamily: 'var(--font-mono, monospace)' }}>{effective.path.join('/')}</code>
      )}
      {!!labels.length && <span>{labels.join(' · ')}</span>}
      {revision && (
        <span title={revision}>
          {t('classificationRevision')} · {revision.slice(0, 8)}
        </span>
      )}
    </div>
  )
}
