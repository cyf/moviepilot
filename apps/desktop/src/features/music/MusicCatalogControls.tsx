import { History, Music, Search } from 'lucide-react'
import { component, controlled, desktopStrings } from '@/shared/controller'
import { MdButton, MdIconButton, MdSelect, MdSpinner, MdTextField } from '@/shared/material'
import './music-controls.css'

const MusicCatalogControls = component<
  { mode: 'albums' | 'recordings'; onModeChange?: (value: 'albums' | 'recordings') => void } & {
    query: string
    onQueryChange?: (value: string) => void
  } & { busy: boolean; desktop: boolean } & { onSearch?: (...args: []) => unknown } & {
    onExplore?: (...args: []) => unknown
  } & { onHistory?: (...args: []) => unknown }
>((_scope, props) => {
  const mode = controlled<'albums' | 'recordings'>(
    () => props.mode,
    (value) => props.onModeChange?.(value),
    props.mode,
  )
  const query = controlled<string>(
    () => props.query,
    (value) => props.onQueryChange?.(value),
    props.query,
  )

  const { t } = desktopStrings()

  return () => (
    <div className="shell-component">
      <div className="music-catalog-controls">
        <MdSelect
          containerClassName="music-catalog-mode"
          aria-label={t('musicCatalogMode')}
          value={mode.value}
          onValueChange={(value) => {
            mode.value = value === 'recordings' ? 'recordings' : 'albums'
          }}
        >
          <option value="albums">{t('musicAlbumsArtists')}</option>
          <option value="recordings">{t('musicRecordings')}</option>
        </MdSelect>
        {mode.value === 'albums' && (
          <div className="music-search-actions">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                props.onSearch?.()
              }}
            >
              <MdTextField
                value={query.value}
                aria-label={t('musicSearch')}
                placeholder={t('musicSearch')}
                maxLength={200}
                onValueChange={(value) => {
                  query.value = value
                }}
              />
              <MdIconButton
                type="submit"
                variant="tonal"
                icon={props.busy ? <MdSpinner /> : <Search size={18} />}
                disabled={props.busy || !props.desktop}
                aria-label={t('searchAction')}
              />
            </form>
            <MdButton
              variant="text"
              icon={<Music size={16} />}
              disabled={props.busy || !props.desktop}
              onClick={() => props.onExplore?.()}
            >
              {t('musicExplore')}
            </MdButton>
            <MdButton
              variant="text"
              icon={<History size={16} />}
              disabled={!props.desktop}
              onClick={() => props.onHistory?.()}
            >
              {t('musicAcquisitionHistory')}
            </MdButton>
          </div>
        )}
      </div>
    </div>
  )
})
export default MusicCatalogControls
