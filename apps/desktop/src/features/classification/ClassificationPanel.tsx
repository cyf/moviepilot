import { api, desktop, errorMessage } from '@/shared/api/client'
import type {
  ClassificationEvaluation,
  ClassificationField,
  ClassificationLibrary,
  ClassificationPolicy,
  Media,
  MusicClassificationSubject,
} from '@/shared/api/generated'
import { component, derived, desktopStrings, state as observableState } from '@/shared/controller'
import { checkboxSelection } from '@/shared/form-controls'
import { MdBanner, MdButton, MdCard, MdCheckbox, MdSelect, MdSwitch, MdTextField } from '@/shared/material'
import ClassificationImpactPanel from './ClassificationImpactPanel'
import ClassificationSummary from './ClassificationSummary'
import ConditionEditor from './ConditionEditor'
import { emptyFacts, fieldKey, splitValues } from './facts'
import './ClassificationPanel.css'

const ClassificationPanel = component((scope) => {
  const { t } = desktopStrings()
  const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
  const library = observableState<ClassificationLibrary | null>(null),
    draft = observableState<ClassificationPolicy | null>(null)
  const error = observableState<unknown>(null),
    saved = observableState(false),
    saving = observableState(false),
    loadingDefaults = observableState(false),
    previewing = observableState(false),
    result = observableState<ClassificationEvaluation | null>(null)
  const aliases = observableState<{ field: ClassificationField; from: string; to: string }[]>([])
  const history = observableState(''),
    sample = observableState<Media>({
      id: 42,
      kind: 'movie',
      title: 'Example',
      original_title: 'Example',
      aliases: [],
      original_language: null,
      imdb_id: null,
      year: '2026',
      overview: '',
      poster: null,
      backdrop: null,
      rating: 0,
      facts: emptyFacts(),
    })
  const music = observableState<MusicClassificationSubject>({
    source: 'musicbrainz',
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Example album',
    entity_type: 'album',
    album_type: 'Album',
    secondary_types: [],
    genres: ['rock'],
    tags: [],
    artists: ['Example artist'],
    artist_country: 'GB',
    release_status: 'Official',
  })
  const genres = observableState('animation'),
    countries = observableState(''),
    fetchMetadata = observableState(false),
    manual = observableState<string | null>(null)
  let generation = 0
  function invalidate() {
    generation++
    result.value = null
    saved.value = false
    previewing.value = false
  }
  scope.watch(
    [draft, aliases, sample, music, genres, countries, fetchMetadata, manual],
    () => {
      generation++
      result.value = null
      previewing.value = false
      saved.value = false
    },
    { deep: true, flush: 'sync' },
  )
  const fields = derived(() => library.value?.fields ?? [])
  const impactDraft = derived(() => {
    try {
      return draft.value ? policy() : null
    } catch {
      return null
    }
  })
  const aliasFields = derived(() => fields.value.filter((f) => ['string', 'string_list'].includes(f.value_type)))
  function policyAliases(policy: ClassificationPolicy) {
    return Object.entries(policy.aliases).flatMap(([field, pairs]) =>
      Object.entries(pairs ?? {}).map(([from, to]) => ({ field: field as ClassificationField, from, to: to ?? '' })),
    )
  }
  function useDraft(policy: ClassificationPolicy) {
    draft.value = copy(policy)
    aliases.value = policyAliases(policy)
  }
  async function load() {
    error.value = null
    try {
      const response = await api({ type: 'classification_library' })
      if (response?.state?.policy) {
        library.value = response
        useDraft(response.state.policy)
        history.value = ''
      }
    } catch (failure) {
      error.value = failure
    }
  }
  async function restoreDefaults() {
    const published = library.value?.state.policy
    if (!published || saving.value || loadingDefaults.value) return
    const hasEdits =
      JSON.stringify(draft.value) !== JSON.stringify(published) ||
      JSON.stringify(aliases.value) !== JSON.stringify(policyAliases(published))
    if (hasEdits && !window.confirm(t('classificationRestoreDefaultsConfirm'))) return
    loadingDefaults.value = true
    error.value = null
    const draftGeneration = generation
    try {
      const defaults = await api({ type: 'default_classification_policy' })
      if (generation === draftGeneration && library.value?.state.policy === published) {
        useDraft({ ...defaults, revision: published.revision })
        history.value = ''
      }
    } catch (failure) {
      error.value = failure
    } finally {
      loadingDefaults.value = false
    }
  }
  function policy(): ClassificationPolicy {
    if (!draft.value) throw { code: 'classification_policy', message: '' }
    const value = copy(draft.value)
    value.aliases = {}
    for (const alias of aliases.value) {
      const pairs = value.aliases[alias.field] ?? {}
      value.aliases[alias.field] = pairs
      if (Object.hasOwn(pairs, alias.from)) throw { code: 'classification_policy' }
      Object.defineProperty(pairs, alias.from, {
        value: alias.to,
        enumerable: true,
        configurable: true,
        writable: true,
      })
    }
    return value
  }
  async function publish() {
    if (!draft.value || saving.value) return
    error.value = null
    saving.value = true
    try {
      const state = await api({ type: 'save_classification_policy', args: { policy: policy() } })
      if (library.value) library.value.state = state
      useDraft(state.policy)
      saved.value = true
      history.value = ''
      window.dispatchEvent(new Event('classification-published'))
    } catch (failure) {
      error.value = failure
    } finally {
      saving.value = false
    }
  }
  function restore() {
    const old = library.value?.state.history.find((p) => p.revision === history.value)
    if (old && library.value) useDraft({ ...copy(old), revision: library.value.state.policy.revision })
  }
  function addCategory() {
    const id = `category-${crypto.randomUUID().slice(0, 8)}`
    draft.value?.categories.push({
      id,
      name: t('classificationCategoryRule'),
      media_kind: 'movie',
      path: [id],
      enabled: true,
      labels: [],
    })
  }
  function addRule() {
    const category = draft.value?.categories.find((c) => c.enabled)
    const kind = category?.media_kind ?? 'movie'
    draft.value?.rules.push({
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      name: t('classificationCategoryRule'),
      kind: category ? 'category' : 'label',
      enabled: true,
      media_kinds: category ? [category.media_kind] : ['movie', 'tv', 'music'],
      sources: [kind === 'music' ? 'musicbrainz' : 'tmdb'],
      category_id: category?.id ?? null,
      labels: category ? [] : ['favorite'],
      when: { kind: 'compare', field: 'media.genre_keys', operator: 'contains_any', value: ['animation'] },
    })
  }
  function move(index: number, offset: number) {
    if (draft.value) {
      const [rule] = draft.value.rules.splice(index, 1)
      if (rule) draft.value.rules.splice(index + offset, 0, rule)
    }
  }
  function setFallback(kind: string, id: string) {
    if (!draft.value) return
    if (id) draft.value.fallbacks[kind] = id
    else delete draft.value.fallbacks[kind]
  }
  async function preview() {
    if (!draft.value) return
    const ticket = ++generation
    previewing.value = true
    error.value = null
    result.value = null
    try {
      const isMusic = sample.value.kind === 'music'
      const media = copy(sample.value)
      media.original_title = media.title
      media.facts.genre_keys = genres.value.trim() ? splitValues(genres.value) : null
      media.facts.countries = countries.value.trim() ? splitValues(countries.value) : null
      const response = await api({
        type: 'preview_classification',
        args: {
          request: {
            policy: policy(),
            media: isMusic ? null : media,
            music: isMusic ? copy(music.value) : null,
            category_id: manual.value,
            fetch_metadata: fetchMetadata.value && !isMusic,
          },
        },
      })
      if (generation === ticket) result.value = response
    } catch (failure) {
      if (generation === ticket) error.value = failure
    } finally {
      if (generation === ticket) previewing.value = false
    }
  }
  scope.mount(() => {
    if (desktop) void load()
  })
  return () => {
    const renderedSaving = saving.value
    const renderedError = error.value
    const renderedSaved = saved.value
    const renderedDraft = draft.value
    const renderedFields = fields.value
    const renderedAliases = aliases.value
    const renderedAliasFields = aliasFields.value
    const renderedLibrary = library.value
    const renderedHistory = history.value
    const renderedLoadingDefaults = loadingDefaults.value
    const renderedImpactDraft = impactDraft.value
    const renderedSample = sample.value
    const renderedGenres = genres.value
    const renderedCountries = countries.value
    const renderedMusic = music.value
    const renderedManual = manual.value
    const renderedFetchMetadata = fetchMetadata.value
    const renderedPreviewing = previewing.value
    const renderedResult = result.value
    return (
      <MdCard variant="outlined" padding="lg">
        <section
          aria-label={t('classification')}
          className="settings-section classification-panel"
          data-screen-classification-panel=""
        >
          <div className="section-heading" data-screen-classification-panel="">
            <div data-screen-classification-panel="">
              <h2 data-screen-classification-panel="">{t('classification')}</h2>
              <p className="helper" data-screen-classification-panel="">
                {t('classificationHint')}
              </p>
            </div>
            <MdButton type="button" variant="text" disabled={renderedSaving || !desktop} onClick={() => void load()}>
              {t('classificationReload')}
            </MdButton>
          </div>
          {renderedError ? <MdBanner tone="error">{errorMessage(renderedError)}</MdBanner> : null}
          {renderedSaved ? <MdBanner tone="success">{t('classificationSaved')}</MdBanner> : null}
          {renderedDraft ? (
            <fieldset disabled={renderedSaving} className="classification-draft" data-screen-classification-panel="">
              <MdSwitch
                label={t('classificationEnabled')}
                checked={!!renderedDraft.enabled}
                onChange={(checked) => {
                  renderedDraft.enabled = checked
                }}
              />
              <MdSwitch
                label={t('classificationFolders')}
                checked={!!renderedDraft.category_folders}
                onChange={(checked) => {
                  renderedDraft.category_folders = checked
                }}
              />
              <p className="helper" data-screen-classification-panel="">
                {t('classificationFolderHint')}
              </p>
              <MdCheckbox
                label={t('classificationFetch')}
                checked={!!renderedDraft.fetch_missing_metadata}
                onChange={(checked) => {
                  renderedDraft.fetch_missing_metadata = checked
                }}
              />
              {renderedDraft.fetch_missing_metadata ? (
                <MdCheckbox
                  label={t('classificationFetchOtherSources')}
                  checked={!!renderedDraft.enrich_missing}
                  onChange={(checked) => {
                    renderedDraft.enrich_missing = checked
                  }}
                />
              ) : null}
              <h3 data-screen-classification-panel="">{t('classificationCategories')}</h3>
              {renderedDraft.categories.map((category, index) => (
                <fieldset key={index} className="classification-card" data-screen-classification-panel="">
                  <legend data-screen-classification-panel="">{category.name}</legend>
                  <div className="form-grid" data-screen-classification-panel="">
                    <MdTextField
                      label={t('classificationId')}
                      maxLength={64}
                      value={category.id ?? ''}
                      onValueChange={(value) => {
                        category.id = value
                      }}
                    />
                    <MdTextField
                      label={t('classificationName')}
                      maxLength={200}
                      value={category.name ?? ''}
                      onValueChange={(value) => {
                        category.name = value
                      }}
                    />
                    <MdSelect
                      label={t('classificationType')}
                      value={category.media_kind ?? ''}
                      onValueChange={(value) => {
                        category.media_kind = value as typeof category.media_kind
                      }}
                    >
                      <option value="movie">{t('movies')}</option>
                      <option value="tv">{t('tv')}</option>
                      <option value="music">{t('sourceMusic')}</option>
                    </MdSelect>
                    <MdTextField
                      label={t('classificationPath')}
                      value={category.path.join('/')}
                      placeholder="Animation/Family"
                      onValueChange={(value) => {
                        category.path = value.split('/')
                      }}
                    />
                    <MdTextField
                      label={t('classificationLabels')}
                      value={category.labels.join(', ')}
                      onValueChange={(value) => {
                        invalidate()
                        category.labels = splitValues(value)
                      }}
                    />
                  </div>
                  <div className="classification-actions" data-screen-classification-panel="">
                    <MdCheckbox
                      label={t('classificationActive')}
                      checked={!!category.enabled}
                      onChange={(checked) => {
                        category.enabled = checked
                      }}
                    />
                    <MdButton
                      type="button"
                      variant="text"
                      onClick={() => {
                        renderedDraft.categories.splice(index, 1)
                      }}
                    >
                      {t('remove')}
                    </MdButton>
                  </div>
                </fieldset>
              ))}
              <div>
                <MdButton
                  type="button"
                  variant="tonal"
                  disabled={renderedDraft.categories.length >= 64}
                  onClick={addCategory}
                >
                  {t('classificationAddCategory')}
                </MdButton>
              </div>
              <div className="form-grid" data-screen-classification-panel="">
                {['movie', 'tv', 'music'].map((kind) => (
                  <MdSelect
                    key={kind}
                    label={`${t('classificationFallback')} · ${t(
                      kind === 'tv' ? 'tv' : kind === 'music' ? 'sourceMusic' : 'movies',
                    )}`}
                    value={renderedDraft.fallbacks[kind] ?? ''}
                    onValueChange={(value) => setFallback(kind, value)}
                  >
                    <option value="">{t('classificationNone')}</option>
                    {renderedDraft.fallbacks[kind] &&
                    !renderedDraft.categories.some(
                      (c) => c.id === renderedDraft?.fallbacks[kind] && c.enabled && c.media_kind === kind,
                    ) ? (
                      <option disabled value={renderedDraft.fallbacks[kind]}>
                        {t('classificationUnavailable')}
                      </option>
                    ) : null}
                    {renderedDraft.categories
                      .filter((c) => c.enabled && c.media_kind === kind)
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </MdSelect>
                ))}
              </div>
              <h3 data-screen-classification-panel="">{t('classificationRules')}</h3>
              {renderedDraft.rules.map((rule, index) => (
                <fieldset key={index} className="classification-card" data-screen-classification-panel="">
                  <legend data-screen-classification-panel="">
                    {index + 1}
                    {' · '}
                    {rule.name}
                  </legend>
                  <div className="form-grid" data-screen-classification-panel="">
                    <MdTextField
                      label={t('classificationId')}
                      maxLength={64}
                      value={rule.id ?? ''}
                      onValueChange={(value) => {
                        rule.id = value
                      }}
                    />
                    <MdTextField
                      label={t('classificationName')}
                      maxLength={200}
                      value={rule.name ?? ''}
                      onValueChange={(value) => {
                        rule.name = value
                      }}
                    />
                    <MdSelect
                      label={t('classificationRuleKind')}
                      value={rule.kind ?? ''}
                      onValueChange={(value) => {
                        rule.kind = value as typeof rule.kind
                        if (rule.kind === 'label') rule.category_id = null
                      }}
                    >
                      <option value="category">{t('classificationCategoryRule')}</option>
                      <option value="label">{t('classificationLabelRule')}</option>
                    </MdSelect>
                    {rule.kind === 'category' ? (
                      <MdSelect
                        label={t('classificationCategoryRule')}
                        value={rule.category_id ?? ''}
                        onValueChange={(value) => {
                          rule.category_id = value || null
                        }}
                      >
                        <option disabled value="">
                          {t('classificationNone')}
                        </option>
                        {rule.category_id &&
                        !renderedDraft.categories.some((c) => c.id === rule.category_id && c.enabled) ? (
                          <option disabled value={rule.category_id}>
                            {t('classificationUnavailable')}
                            {' · '}
                            {rule.category_id}
                          </option>
                        ) : null}
                        {renderedDraft.categories
                          .filter((c) => c.enabled)
                          .map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                              {' · '}
                              {t(
                                category.media_kind === 'tv'
                                  ? 'tv'
                                  : category.media_kind === 'music'
                                    ? 'sourceMusic'
                                    : 'movies',
                              )}
                            </option>
                          ))}
                      </MdSelect>
                    ) : null}
                    <MdTextField
                      label={t('classificationLabels')}
                      value={rule.labels.join(', ')}
                      onValueChange={(value) => {
                        invalidate()
                        rule.labels = splitValues(value)
                      }}
                    />
                  </div>
                  <div className="classification-actions" data-screen-classification-panel="">
                    <MdCheckbox
                      label={t('classificationActive')}
                      checked={!!rule.enabled}
                      onChange={(checked) => {
                        rule.enabled = checked
                      }}
                    />
                    {['movie', 'tv', 'music'].map((kind) => (
                      <MdCheckbox
                        key={kind}
                        label={t(kind === 'tv' ? 'tv' : kind === 'music' ? 'sourceMusic' : 'movies')}
                        checked={checkboxSelection(rule.media_kinds, kind)}
                        onChange={(checked) => {
                          rule.media_kinds = checkboxSelection(rule.media_kinds, kind, checked)
                        }}
                      />
                    ))}
                  </div>
                  <ConditionEditor
                    fields={renderedFields}
                    modelValue={rule.when}
                    onModelValueChange={(value) => {
                      rule.when = value
                    }}
                  />
                  <div className="classification-actions" data-screen-classification-panel="">
                    <MdButton type="button" variant="text" disabled={index === 0} onClick={() => move(index, -1)}>
                      {t('classificationUp')}
                    </MdButton>
                    <MdButton
                      type="button"
                      variant="text"
                      disabled={index === renderedDraft.rules.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      {t('classificationDown')}
                    </MdButton>
                    <MdButton
                      type="button"
                      variant="text"
                      onClick={() => {
                        renderedDraft.rules.splice(index, 1)
                      }}
                    >
                      {t('remove')}
                    </MdButton>
                  </div>
                </fieldset>
              ))}
              <div>
                <MdButton type="button" variant="tonal" disabled={renderedDraft.rules.length >= 128} onClick={addRule}>
                  {t('classificationAddRule')}
                </MdButton>
              </div>
              <details data-screen-classification-panel="">
                <summary data-screen-classification-panel="">{t('classificationAliases')}</summary>
                {renderedAliases.map((alias, index) => (
                  <div key={index} className="classification-card form-grid" data-screen-classification-panel="">
                    <MdSelect
                      label={t('classificationField')}
                      value={alias.field ?? ''}
                      onValueChange={(value) => {
                        alias.field = value as ClassificationField
                      }}
                    >
                      {renderedAliasFields.map((field) => (
                        <option key={field.id} value={field.id}>
                          {t(fieldKey(field.id))}
                        </option>
                      ))}
                    </MdSelect>
                    <MdTextField
                      label={t('classificationAliasFrom')}
                      maxLength={200}
                      value={alias.from ?? ''}
                      onValueChange={(value) => {
                        alias.from = value
                      }}
                    />
                    <MdTextField
                      label={t('classificationAliasTo')}
                      maxLength={200}
                      value={alias.to ?? ''}
                      onValueChange={(value) => {
                        alias.to = value
                      }}
                    />
                    <div>
                      <MdButton
                        type="button"
                        variant="text"
                        onClick={() => {
                          renderedAliases.splice(index, 1)
                        }}
                      >
                        {t('remove')}
                      </MdButton>
                    </div>
                  </div>
                ))}
                <div>
                  <MdButton
                    type="button"
                    variant="tonal"
                    disabled={renderedAliases.length >= 256}
                    onClick={() => {
                      renderedAliases.push({ field: 'media.genre_keys', from: '', to: '' })
                    }}
                  >
                    {t('classificationAddAlias')}
                  </MdButton>
                </div>
              </details>
              {renderedLibrary?.state.history.length ? (
                <details data-screen-classification-panel="">
                  <summary data-screen-classification-panel="">{t('classificationHistory')}</summary>
                  <p className="helper" data-screen-classification-panel="">
                    {t('classificationHistoryHint')}
                  </p>
                  <MdSelect
                    aria-label={t('classificationHistory')}
                    value={renderedHistory ?? ''}
                    onValueChange={(value) => {
                      history.value = value
                      restore()
                    }}
                  >
                    <option value="" disabled>
                      {'—'}
                    </option>
                    {renderedLibrary.state.history.map((previous) => (
                      <option key={previous.revision} value={previous.revision}>
                        {previous.revision}
                      </option>
                    ))}
                  </MdSelect>
                </details>
              ) : null}
              <div className="classification-actions" data-screen-classification-panel="">
                <MdButton
                  type="button"
                  variant="outlined"
                  disabled={renderedLoadingDefaults || renderedSaving}
                  onClick={() => void restoreDefaults()}
                >
                  {t('classificationRestoreDefaults')}
                </MdButton>
                <MdButton
                  type="button"
                  variant="filled"
                  disabled={renderedLoadingDefaults || renderedSaving}
                  onClick={() => void publish()}
                >
                  {t(renderedSaving ? 'saving' : 'classificationSave')}
                </MdButton>
              </div>
              <ClassificationImpactPanel policy={renderedImpactDraft} />
              <details className="classification-preview" data-screen-classification-panel="">
                <summary data-screen-classification-panel="">{t('classificationPreview')}</summary>
                <p className="helper" data-screen-classification-panel="">
                  {t('classificationPreviewHint')}
                </p>
                <div className="form-grid" data-screen-classification-panel="">
                  <MdSelect
                    label={t('classificationType')}
                    value={renderedSample.kind ?? ''}
                    onValueChange={(value) => {
                      renderedSample.kind = value as typeof renderedSample.kind
                      manual.value = null
                    }}
                  >
                    <option value="movie">{t('movies')}</option>
                    <option value="tv">{t('tv')}</option>
                    <option value="music">{t('sourceMusic')}</option>
                  </MdSelect>
                  {renderedSample.kind !== 'music' ? (
                    <>
                      <MdTextField
                        label={t('classificationMediaId')}
                        type="number"
                        min={1}
                        value={renderedSample.id ?? ''}
                        onValueChange={(value) => {
                          renderedSample.id = Number(value)
                        }}
                      />
                      <MdTextField
                        label={t('classificationTitle')}
                        maxLength={200}
                        value={renderedSample.title ?? ''}
                        onValueChange={(value) => {
                          renderedSample.title = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationYear')}
                        maxLength={4}
                        value={renderedSample.year ?? ''}
                        onValueChange={(value) => {
                          renderedSample.year = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationLanguage')}
                        maxLength={10}
                        value={renderedSample.original_language ?? ''}
                        onValueChange={(value) => {
                          renderedSample.original_language = value || null
                        }}
                      />
                      <MdTextField
                        label={t('classificationGenres')}
                        value={renderedGenres ?? ''}
                        onValueChange={(value) => {
                          genres.value = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationCountries')}
                        value={renderedCountries ?? ''}
                        onValueChange={(value) => {
                          countries.value = value
                        }}
                      />
                    </>
                  ) : (
                    <>
                      <MdSelect
                        label={t('classificationMusicEntity')}
                        value={renderedMusic.entity_type ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.entity_type = value as typeof renderedMusic.entity_type
                        }}
                      >
                        <option value="album">{t('classificationMusicAlbum')}</option>
                        <option value="recording">{t('classificationMusicRecording')}</option>
                        <option value="artist">{t('classificationMusicArtist')}</option>
                      </MdSelect>
                      <MdTextField
                        label={t('classificationMusicId')}
                        maxLength={128}
                        value={renderedMusic.id ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.id = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationTitle')}
                        maxLength={200}
                        value={renderedMusic.title ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.title = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicAlbumType')}
                        maxLength={100}
                        value={renderedMusic.album_type ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.album_type = value
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicSecondary')}
                        value={renderedMusic.secondary_types.join(', ')}
                        onValueChange={(value) => {
                          renderedMusic.secondary_types = splitValues(value)
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicGenres')}
                        value={renderedMusic.genres.join(', ')}
                        onValueChange={(value) => {
                          renderedMusic.genres = splitValues(value)
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicTags')}
                        value={renderedMusic.tags.join(', ')}
                        onValueChange={(value) => {
                          renderedMusic.tags = splitValues(value)
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicArtists')}
                        value={renderedMusic.artists.join(', ')}
                        onValueChange={(value) => {
                          renderedMusic.artists = splitValues(value)
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicArtistCountry')}
                        maxLength={2}
                        value={renderedMusic.artist_country ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.artist_country = value || null
                        }}
                      />
                      <MdTextField
                        label={t('classificationMusicReleaseStatus')}
                        maxLength={100}
                        value={renderedMusic.release_status ?? ''}
                        onValueChange={(value) => {
                          renderedMusic.release_status = value || null
                        }}
                      />
                    </>
                  )}
                  <MdSelect
                    label={t('classificationOverride')}
                    value={renderedManual ?? ''}
                    onValueChange={(value) => {
                      manual.value = value || null
                    }}
                  >
                    <option value="">{t('classificationAutomatic')}</option>
                    {renderedDraft.categories
                      .filter((c) => c.enabled && c.media_kind === renderedSample.kind)
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </MdSelect>
                </div>
                <MdCheckbox
                  label={t('classificationMetadata')}
                  checked={!!renderedFetchMetadata}
                  onChange={(checked) => {
                    fetchMetadata.value = checked
                  }}
                />
                <div>
                  <MdButton type="button" variant="tonal" disabled={renderedPreviewing} onClick={() => void preview()}>
                    {t(renderedPreviewing ? 'working' : 'classificationPreview')}
                  </MdButton>
                </div>
                {renderedResult ? (
                  <output aria-live="polite" className="classification-result" data-screen-classification-panel="">
                    <ClassificationSummary snapshot={renderedResult.snapshot} />
                    <p data-screen-classification-panel="">
                      {t('classificationMissing')}
                      {': '}
                      {renderedResult.snapshot.missing_fields.map((field) => t(fieldKey(field))).join(', ') || '—'}
                    </p>
                    <details data-screen-classification-panel="">
                      <summary data-screen-classification-panel="">{t('classificationTrace')}</summary>
                      {renderedResult.trace.map((trace) => (
                        <div key={trace.rule_id} className="classification-card" data-screen-classification-panel="">
                          <strong data-screen-classification-panel="">
                            {renderedDraft.rules.find((r) => r.id === trace.rule_id)?.name ?? trace.rule_id}
                            {' · '}
                            {t(trace.matched ? 'classificationMatched' : 'classificationUnmatched')}
                          </strong>
                          {trace.conditions.map((condition, index) => (
                            <p key={index} data-screen-classification-panel="">
                              {t(fieldKey(condition.field))}
                              {' · '}
                              {t(`classificationOp_${condition.operator}`)}
                              {' · '}
                              {t(condition.matched ? 'classificationMatched' : 'classificationUnmatched')}
                              <code data-screen-classification-panel="">
                                {JSON.stringify(condition.actual)}
                                {' → '}
                                {JSON.stringify(condition.expected)}
                              </code>
                            </p>
                          ))}
                        </div>
                      ))}
                    </details>
                  </output>
                ) : null}
              </details>
            </fieldset>
          ) : null}
        </section>
      </MdCard>
    )
  }
})
export default ClassificationPanel
