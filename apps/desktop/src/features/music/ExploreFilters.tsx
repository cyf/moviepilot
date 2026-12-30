import type { KeyboardEvent } from 'react'
import type { MusicExploreRequest } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdCard, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import './music-controls.css'

const modes = ['chart', 'fresh', 'catalog', 'douban', 'douban_chart'] as const
const entities = ['album', 'recording'] as const
const chartRanges = [
  'this_week',
  'this_month',
  'this_year',
  'week',
  'month',
  'quarter',
  'half_yearly',
  'year',
  'all_time',
] as const
const listenOrders = ['listen_count.desc', 'listen_count.asc'] as const
const freshSorts = ['release_date', 'artist_credit_name', 'release_name'] as const
const doubanSorts = ['U', 'S', 'R', 'O'] as const

function commitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
}

export function ExploreFilters({
  filters,
  t,
  onChange,
}: {
  filters: MusicExploreRequest
  t: (key: TranslationKey) => string
  onChange: (change: Partial<MusicExploreRequest>) => void
}) {
  function select<Value extends string>(
    label: TranslationKey,
    value: string,
    options: readonly Value[],
    optionLabel: (option: Value) => TranslationKey,
    onSelect: (option: Value) => void,
  ) {
    return (
      <MdSelect
        containerClassName="music-filter"
        label={t(label)}
        value={value}
        onValueChange={(next) => onSelect(next as Value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {t(optionLabel(option))}
          </option>
        ))}
      </MdSelect>
    )
  }

  return (
    <MdCard variant="filled" padding="md" className="music-explore-card">
      <div className="music-explore-filters">
        {select(
          'musicExploreMode',
          filters.mode,
          modes,
          (mode) => `musicExploreMode_${mode}`,
          (mode) => onChange({ mode }),
        )}
        {filters.mode === 'chart' && (
          <>
            {select(
              'musicExploreEntity',
              filters.entity,
              entities,
              (entity) => `musicExploreEntity_${entity}`,
              (entity) => onChange({ entity }),
            )}
            {select(
              'musicExploreRange',
              filters.range_name,
              chartRanges,
              (range) => `musicExploreRange_${range}`,
              (range_name) => onChange({ range_name }),
            )}
            {select(
              'musicExploreSortBy',
              filters.sort_by,
              listenOrders,
              (order) => (order.endsWith('.desc') ? 'musicExploreSortBy_desc' : 'musicExploreSortBy_asc'),
              (sort_by) => onChange({ sort_by }),
            )}
          </>
        )}
        {filters.mode === 'fresh' && (
          <>
            <MdTextField
              containerClassName="music-filter music-filter-days"
              label={t('musicExploreDays')}
              type="number"
              min={1}
              max={90}
              defaultValue={String(filters.days)}
              onKeyDown={commitOnEnter}
              onBlur={({ currentTarget }) => {
                if (!currentTarget.value || !currentTarget.validity.valid) {
                  currentTarget.value = String(filters.days)
                  return
                }
                if (currentTarget.valueAsNumber !== filters.days) onChange({ days: currentTarget.valueAsNumber })
              }}
            />
            {select(
              'musicExploreFreshSort',
              filters.sort,
              freshSorts,
              (sort) => `musicExploreFreshSort_${sort}`,
              (sort) => onChange({ sort }),
            )}
            <MdCheckbox
              label={t('musicExplorePast')}
              checked={filters.past}
              onChange={(checked) => onChange({ past: checked })}
            />
            <MdCheckbox
              label={t('musicExploreFuture')}
              checked={filters.future}
              onChange={(checked) => onChange({ future: checked })}
            />
          </>
        )}
        {filters.mode === 'douban' && (
          <>
            <MdTextField
              containerClassName="music-filter"
              label={t('musicExploreTags')}
              defaultValue={filters.tags}
              maxLength={120}
              placeholder={t('musicExploreTagsPlaceholder')}
              onKeyDown={commitOnEnter}
              onBlur={({ currentTarget }) => {
                if (currentTarget.value !== filters.tags) onChange({ tags: currentTarget.value })
              }}
            />
            {select(
              'musicExploreDoubanSort',
              filters.douban_sort,
              doubanSorts,
              (sort) => `musicExploreDoubanSort_${sort}`,
              (douban_sort) => onChange({ douban_sort }),
            )}
          </>
        )}
        {filters.mode !== 'catalog' && filters.mode !== 'douban_chart' && (
          <MdCheckbox
            label={t('musicExploreWithCover')}
            checked={filters.with_cover}
            onChange={(checked) => onChange({ with_cover: checked })}
          />
        )}
      </div>
    </MdCard>
  )
}
