import { List } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdButton, MdMenu, type MdMenuItem } from '@/shared/material'

function jumpTo(section: HTMLElement) {
  requestAnimationFrame(() => {
    const control = section.querySelector<HTMLElement>('summary, input:enabled, select:enabled, button:enabled')
    control?.focus({ preventScroll: true })
    section.scrollIntoView({ block: 'start' })
  })
}

export function ConnectionMenu() {
  const { t } = useTranslation()
  const [items, setItems] = useState<MdMenuItem[]>([])

  function collectSections(): MdMenuItem[] {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>('.settings-content :is(.service-form, [data-setting])'),
    )
    const collected: MdMenuItem[] = []
    for (const section of elements) {
      const label = section.dataset.setting ?? section.querySelector('h3')?.textContent?.trim()
      if (!label) continue
      collected.push({
        id: label,
        label,
        onSelect: () => jumpTo(section),
      })
    }
    return collected
  }

  return (
    <MdMenu
      items={items}
      trigger={({ open, toggle }) => (
        <MdButton
          variant="tonal"
          icon={<List size={16} />}
          aria-expanded={open}
          onClick={() => {
            if (!open) setItems(collectSections())
            toggle()
          }}
        >
          {t('jumpToSetting')}
        </MdButton>
      )}
    />
  )
}
