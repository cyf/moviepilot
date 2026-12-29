import type { Site, WorkflowResourceSearch } from '@/shared/api/generated'
import { MdBanner, MdButton, MdCheckbox, MdSelect, MdTextarea, MdTextField } from '@/shared/material'
import type { Translate } from './WorkflowList'

export function WorkflowResourceQuery({
  request,
  mediaMode,
  mediaBound,
  source,
  producers,
  dataJson,
  sites,
  error,
  setMode,
  chooseSource,
  setData,
  change,
  retry,
  t,
}: {
  request: WorkflowResourceSearch
  mediaMode: boolean
  mediaBound: boolean
  source: string
  producers: { id: string; name: string }[]
  dataJson: string
  sites: Site[]
  error: string
  setMode: (mode: string) => void
  chooseSource: (source: string) => void
  setData: (json: string) => void
  change: (patch: Partial<WorkflowResourceSearch>) => void
  retry: () => void
  t: Translate
}) {
  return (
    <div className="workflow-node-fields">
      <MdSelect label={t('workflowResourceMode')} value={mediaMode ? 'media' : 'keyword'} onValueChange={setMode}>
        <option value="keyword">{t('workflowResourceKeyword')}</option>
        <option value="media">{t('workflowResourceMedia')}</option>
      </MdSelect>
      {mediaMode ? (
        <>
          <MdSelect label={t('workflowMediaSource')} value={source} onValueChange={chooseSource}>
            <option value="">{t('workflowMediaInline')}</option>
            {producers.map(({ id, name }) => (
              <option value={id} key={id}>
                {name || id}
              </option>
            ))}
          </MdSelect>
          {!mediaBound && (
            <MdTextarea
              containerClassName="workflow-field-wide"
              label={t('workflowMediaJson')}
              value={dataJson}
              rows={4}
              spellCheck={false}
              onValueChange={setData}
            />
          )}
          <MdCheckbox
            label={t('workflowResourceMatch')}
            checked={request.match_media}
            onChange={(checked) => change({ match_media: checked })}
          />
        </>
      ) : (
        <>
          <MdTextField
            label={t('query')}
            required
            value={request.query}
            maxLength={500}
            onValueChange={(value) => change({ query: value })}
          />
          <MdTextField
            label={t('year')}
            type="number"
            min={1000}
            max={9999}
            value={request.year == null ? '' : String(request.year)}
            onChange={(event) =>
              change({ year: event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber })
            }
          />
          <MdSelect
            label={t('workflowMediaType')}
            value={request.kind ?? ''}
            onValueChange={(value) => change({ kind: value || undefined })}
          >
            <option value="">{t('workflowAnyType')}</option>
            <option value="movie">{t('movies')}</option>
            <option value="tv">{t('tv')}</option>
          </MdSelect>
          <MdCheckbox
            label={t('workflowResourceMatch')}
            checked={request.match_keyword_media}
            onChange={(checked) => change({ match_keyword_media: checked })}
          />
        </>
      )}
      <MdTextField
        label={t('workflowTvSeason')}
        type="number"
        min={0}
        max={99}
        value={request.season == null ? '' : String(request.season)}
        onChange={(event) =>
          change({ season: event.currentTarget.value === '' ? null : event.currentTarget.valueAsNumber })
        }
      />
      <MdTextField
        label={t('workflowResourceMax')}
        required
        type="number"
        min={1}
        max={100}
        value={Number.isNaN(request.max_items) ? '' : String(request.max_items)}
        onChange={(event) => change({ max_items: event.currentTarget.valueAsNumber })}
      />
      <div className="workflow-field-wide workflow-query-sources">
        <MdCheckbox
          label={t('workflowResourceAllSites')}
          checked={request.site_ids === null}
          onChange={(checked) => change({ site_ids: checked ? null : [] })}
        />
        {request.site_ids !== null && (
          <fieldset className="workflow-control-group workflow-query-sites">
            <legend>{t('workflowResourceSites')}</legend>
            {sites.map(({ config }) => {
              const ids = request.site_ids ?? []
              const selected = ids.includes(config.id)
              const label = config.enabled ? config.name : `${config.name} (${t('statusPaused')})`
              return (
                <MdCheckbox
                  key={config.id}
                  label={label}
                  checked={selected}
                  disabled={!config.enabled && !selected}
                  onChange={(checked) =>
                    change({
                      site_ids: checked ? [...ids, config.id] : ids.filter((id) => id !== config.id),
                    })
                  }
                />
              )
            })}
            {!sites.length && !error && <p className="workflow-muted">{t('workflowResourceNoSites')}</p>}
          </fieldset>
        )}
        {error && (
          <MdBanner
            tone="error"
            actions={
              <MdButton variant="text" onClick={retry}>
                {t('browseRetry')}
              </MdButton>
            }
          >
            {error}
          </MdBanner>
        )}
        <MdCheckbox
          label={t('workflowResourceProwlarr')}
          checked={request.include_prowlarr}
          onChange={(checked) => change({ include_prowlarr: checked })}
        />
        <MdCheckbox
          label={t('workflowResourcePartial')}
          checked={request.allow_partial}
          onChange={(checked) => change({ allow_partial: checked })}
        />
      </div>
    </div>
  )
}
