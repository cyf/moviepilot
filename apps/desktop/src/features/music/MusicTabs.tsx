import { component, controlled, desktopStrings } from '@/shared/controller'
import { MdTab, MdTabs } from '@/shared/material'
import './music-controls.css'

const tabs = {
  catalog: 'musicCatalog',
  library: 'musicLocalLibrary',
  lyrics: 'musicLyrics',
  subscriptions: 'musicSubscriptions',
  'recording-subscriptions': 'recordingSubscriptions',
} as const

const views = Object.keys(tabs) as (keyof typeof tabs)[]

const MusicTabs = component<{ modelValue: keyof typeof tabs; onModelValueChange?: (value: keyof typeof tabs) => void }>(
  (_scope, props) => {
    const view = controlled<keyof typeof tabs>(
      () => props.modelValue,
      (value) => props.onModelValueChange?.(value),
      props.modelValue,
    )
    const { t } = desktopStrings()

    return () => (
      <div className="shell-component">
        <MdTabs
          className="music-view-tabs"
          aria-label={t('musicViews')}
          activeIndex={Math.max(0, views.indexOf(view.value))}
          onChange={(index) => {
            const next = views[index]
            if (next) view.value = next
          }}
        >
          {views.map((item) => (
            <MdTab key={item} active={item === view.value}>
              {t(tabs[item])}
            </MdTab>
          ))}
        </MdTabs>
      </div>
    )
  },
)
export default MusicTabs
