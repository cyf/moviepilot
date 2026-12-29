import { FolderOpen, Search } from 'lucide-react'
import { type ComponentProps, useEffect, useRef, useState } from 'react'
import { useEpisodeOrder } from '@/features/discovery/use-episode-order'
import { errorMessage } from '@/shared/api/client'
import type { Media, StorageRoot, StorageTransferMode } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdCheckbox, MdField, MdSelect, MdTextField } from '@/shared/material'
import { StorageOperation } from './StorageOperation'
import { TransferFolders } from './TransferFolders'

type Draft = {
  rootId: string
  directory: string
  organize: boolean
  chooseTitle: boolean
  useHistory: boolean
  scrape: boolean
  minimumSize: string
  mediaTypeFolder: 'settings' | 'include' | 'omit'
  categoryFolders: 'settings' | 'include' | 'omit'
  skipOrganized: boolean
  kind: 'movie' | 'tv'
  query: string
  mediaId: number | null
  episodeGroup: string | null
  season: string
  episodePattern: string
  episodeOffset: string
  episodeRange: string
  episodePart: string
  name: string
  mode: StorageTransferMode
}

export type TransferDraft = Draft

function TransferEpisodeOrder({
  media,
  selected,
  choose,
  disabled,
  t,
}: {
  media: Media
  selected: string | null
  choose: (group: string | null) => void
  disabled: boolean
  t: (key: TranslationKey) => string
}) {
  const { groups, catalogError, retry } = useEpisodeOrder(media, null)
  if (catalogError) {
    return (
      <MdField error={errorMessage(catalogError)}>
        <MdButton type="button" variant="outlined" disabled={disabled} onClick={retry}>
          {t('episodeOrderRetry')}
        </MdButton>
      </MdField>
    )
  }
  if (!groups.length) return null
  return (
    <MdSelect
      label={t('episodeOrder')}
      value={selected ?? ''}
      disabled={disabled}
      onValueChange={(value) => choose(value || null)}
    >
      <option value="">{t('episodeOrderAired')}</option>
      {groups.map((group) => (
        <option key={group.id} value={group.id}>
          {group.name}
        </option>
      ))}
    </MdSelect>
  )
}

export function TransferOperation({
  draft,
  update,
  routes,
  destination,
  modes,
  sourcePaths,
  batch,
  historyAvailable,
  folder,
  matches,
  result,
  organization,
  find,
  suggestEpisodePattern,
  busy,
  t,
  ...action
}: Omit<ComponentProps<typeof StorageOperation>, 'children' | 'warning'> & {
  draft: Draft
  update: <Key extends keyof Draft>(key: Key, value: Draft[Key]) => void
  routes: { id: string; label: string }[]
  destination: StorageRoot | undefined
  modes: { id: StorageTransferMode; label: string }[]
  sourcePaths: string[]
  batch: boolean
  historyAvailable: boolean
  folder: boolean
  matches: Media[] | null
  result: string
  organization: { entries: { id: string; source: string; target: string }[]; skipped: string[] } | null
  find: () => void
  suggestEpisodePattern: () => void
  t: (key: TranslationKey, args?: Record<string, string | number>) => string
}) {
  const choosing = draft.organize && draft.chooseTitle
  const tvTitle = choosing && draft.kind === 'tv' ? matches?.find((media) => media.id === draft.mediaId) : undefined
  const canFind = !busy && !!draft.query.trim()
  const [browsingFolders, setBrowsingFolders] = useState(false)
  const review = useRef<HTMLDivElement>(null)
  const hasReview = organization !== null
  useEffect(() => {
    if (hasReview) review.current?.scrollIntoView({ block: 'nearest' })
  }, [hasReview])
  return (
    <StorageOperation {...action} ready={action.ready && !browsingFolders} busy={busy}>
      {batch ? (
        !organization && (
          <div className="storage-transfer-review">
            <ul>
              {sourcePaths.map((path) => (
                <li key={path} className="storage-operation-path">
                  {path}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <p className="storage-operation-path">{sourcePaths[0]}</p>
      )}
      <MdSelect
        label={t('storageTransferTarget')}
        value={draft.rootId}
        disabled={busy}
        onValueChange={(value) => update('rootId', value)}
      >
        {routes.map((route) => (
          <option key={route.id} value={route.id}>
            {route.label}
          </option>
        ))}
      </MdSelect>
      <div className="storage-transfer-directory">
        <MdTextField
          label={t('storageTransferDirectory')}
          value={draft.directory}
          disabled={busy}
          onValueChange={(value) => update('directory', value)}
        />
        <MdButton
          type="button"
          variant="tonal"
          icon={<FolderOpen size={16} />}
          disabled={busy || !destination}
          aria-expanded={browsingFolders}
          onClick={() => setBrowsingFolders(!browsingFolders)}
        >
          {t(browsingFolders ? 'close' : 'storageBrowseFolders')}
        </MdButton>
      </div>
      {browsingFolders && destination && (
        <TransferFolders
          key={`${destination.id}:${destination.revision}`}
          root={destination}
          choose={(path) => {
            update('directory', path)
            setBrowsingFolders(false)
          }}
          t={t}
        />
      )}
      {!draft.organize && (
        <MdTextField
          label={t(folder ? 'storageTransferFolderName' : 'storageTransferName')}
          value={draft.name}
          required
          maxLength={255}
          disabled={busy}
          onValueChange={(value) => update('name', value)}
        />
      )}
      {modes.length > 1 && (
        <MdSelect
          label={t('storageTransferMode')}
          value={draft.mode}
          disabled={busy}
          onValueChange={(value) => update('mode', value as StorageTransferMode)}
        >
          {modes.map((mode) => (
            <option key={mode.id} value={mode.id}>
              {mode.label}
            </option>
          ))}
        </MdSelect>
      )}
      {(!batch || draft.organize) && (
        <div className="storage-transfer-options">
          {!batch && (
            <MdCheckbox
              label={t('storageOrganizeMedia')}
              checked={draft.organize}
              disabled={busy}
              onChange={(checked) => update('organize', checked)}
            />
          )}
          {draft.organize && (
            <MdCheckbox
              label={t('storageOrganizeChooseTitle')}
              checked={draft.chooseTitle}
              disabled={busy || draft.useHistory}
              onChange={(checked) => update('chooseTitle', checked)}
            />
          )}
          {draft.organize && historyAvailable && (
            <MdCheckbox
              label={t('storageOrganizeUseHistory')}
              checked={draft.useHistory}
              disabled={busy || draft.chooseTitle}
              onChange={(checked) => update('useHistory', checked)}
            />
          )}
          {draft.organize && draft.mode !== 'softlink' && (
            <MdCheckbox
              label={t('storageOrganizeScrape')}
              checked={draft.scrape}
              disabled={busy}
              onChange={(checked) => update('scrape', checked)}
            />
          )}
          {draft.organize && (
            <MdCheckbox
              label={t('storageOrganizeSkipOrganized')}
              checked={draft.skipOrganized}
              disabled={busy}
              onChange={(checked) => update('skipOrganized', checked)}
            />
          )}
        </div>
      )}
      {draft.organize && (
        <MdTextField
          label={t('organizeMinimumSize')}
          type="number"
          min={0}
          max={4294967295}
          value={draft.minimumSize}
          disabled={busy}
          onValueChange={(value) => update('minimumSize', value)}
        />
      )}
      {draft.organize && (
        <div className="storage-transfer-fields">
          {(
            [
              ['mediaTypeFolder', 'storageOrganizeMediaTypeFolder'],
              ['categoryFolders', 'storageOrganizeCategoryFolders'],
            ] as const
          ).map(([key, label]) => (
            <MdSelect
              key={key}
              label={t(label)}
              value={draft[key]}
              disabled={busy}
              onValueChange={(value) => update(key, value as Draft[typeof key])}
            >
              <option value="settings">{t('storageOrganizeUseSettings')}</option>
              <option value="include">{t('storageOrganizeIncludeFolders')}</option>
              <option value="omit">{t('storageOrganizeOmitFolders')}</option>
            </MdSelect>
          ))}
        </div>
      )}
      {choosing && (
        <>
          <MdSelect
            label={t('workflowMediaType')}
            value={draft.kind}
            disabled={busy}
            onValueChange={(value) => update('kind', value as Draft['kind'])}
          >
            <option value="movie">{t('movies')}</option>
            <option value="tv">{t('tv')}</option>
          </MdSelect>
          <div className="storage-title-search">
            <MdTextField
              label={t('searchMedia')}
              type="search"
              value={draft.query}
              disabled={busy}
              maxLength={200}
              onValueChange={(value) => update('query', value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (canFind) find()
                }
              }}
            />
            <MdButton type="button" variant="tonal" icon={<Search size={16} />} disabled={!canFind} onClick={find}>
              {t('searchAction')}
            </MdButton>
          </div>
          {matches?.length ? (
            <MdSelect
              label={t('storageOrganizeTitle')}
              value={String(draft.mediaId ?? '')}
              disabled={busy}
              onValueChange={(value) => update('mediaId', Number(value))}
            >
              <option value="" disabled>
                {t('storageOrganizeChooseTitle')}
              </option>
              {matches.map((media) => (
                <option key={media.id} value={media.id}>
                  {media.year ? `${media.title} (${media.year})` : media.title}
                </option>
              ))}
            </MdSelect>
          ) : (
            matches && <p role="status">{t('noResults')}</p>
          )}
        </>
      )}
      {tvTitle && (
        <TransferEpisodeOrder
          key={tvTitle.id}
          media={tvTitle}
          selected={draft.episodeGroup}
          choose={(value) => update('episodeGroup', value)}
          disabled={busy}
          t={t}
        />
      )}
      {choosing && draft.kind === 'tv' && draft.mediaId !== null && (
        <div className="storage-episode-mapping">
          <MdTextField
            label={t('season')}
            type="number"
            min={0}
            max={999}
            value={draft.season}
            disabled={busy}
            onValueChange={(value) => update('season', value)}
          />
          <div className="storage-title-search">
            <MdTextField
              label={t('storageEpisodePattern')}
              value={draft.episodePattern}
              maxLength={1024}
              disabled={busy}
              placeholder={t('storageEpisodePatternExample')}
              onValueChange={(value) => update('episodePattern', value)}
            />
            <MdButton type="button" variant="outlined" disabled={busy} onClick={suggestEpisodePattern}>
              {t('storageEpisodeSuggestPattern')}
            </MdButton>
          </div>
          <MdTextField
            label={t('storageEpisodeOffset')}
            value={draft.episodeOffset}
            maxLength={128}
            disabled={busy}
            onValueChange={(value) => update('episodeOffset', value)}
          />
        </div>
      )}
      {choosing && draft.kind === 'tv' && draft.mediaId !== null && (
        <div className="storage-transfer-fields">
          <MdTextField
            label={t('storageEpisodeRange')}
            value={draft.episodeRange}
            maxLength={32}
            placeholder={t('storageEpisodeRangeExample')}
            disabled={busy}
            onValueChange={(value) => update('episodeRange', value)}
          />
          <MdTextField
            label={t('storageEpisodePart')}
            value={draft.episodePart}
            maxLength={40}
            disabled={busy}
            onValueChange={(value) => update('episodePart', value)}
          />
        </div>
      )}
      {result && (
        <p className="storage-operation-path" role="status">
          {result}
        </p>
      )}
      {organization && (
        <div ref={review} className="storage-transfer-review" role="status">
          {organization.entries.length ? (
            <ul>
              {organization.entries.map(({ id, source, target }) => (
                <li key={id} className="storage-operation-path">
                  {source} → {target}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('storageOrganizeEmpty')}</p>
          )}
          {!!organization.skipped.length && (
            <details>
              <summary>{t('storageOrganizeSkipped', { count: organization.skipped.length })}</summary>
              <ul>
                {organization.skipped.map((path) => (
                  <li key={path} className="storage-operation-path">
                    {path}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </StorageOperation>
  )
}
