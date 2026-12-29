import { Save, Search } from 'lucide-react'
import type {
  MusicLyricsBatchResult,
  MusicLyricsLookup,
  MusicLyricsPolicy,
  MusicLyricsQuery,
  MusicLyricsScrapeResult,
} from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  EmptyIllustration,
  MdBadge,
  MdBanner,
  MdButton,
  MdDialog,
  MdSelect,
  MdSpinner,
  MdTextField,
} from '@/shared/material'
import { MusicFeedback, type TranslateMusic } from './DetailControls'
import './lyrics.css'

const policies: MusicLyricsPolicy[] = ['upgrade', 'missing_only', 'overwrite', 'skip']
const lookupFields = [
  { key: 'title', label: 'musicLyricsTitleField', required: true, limit: 200 },
  { key: 'artist', label: 'musicLyricsArtist', required: true, limit: 200 },
  { key: 'album', label: 'musicLyricsAlbum', required: false, limit: 200 },
  { key: 'version', label: 'musicLyricsVersion', required: false, limit: 200 },
  { key: 'isrc', label: 'musicLyricsIsrc', required: false, limit: 32 },
] as const

function PolicyField({
  value,
  disabled,
  change,
  t,
}: {
  value: MusicLyricsPolicy
  disabled: boolean
  change: (policy: MusicLyricsPolicy) => void
  t: TranslateMusic
}) {
  return (
    <MdSelect
      label={t('musicLyricsScrapePolicy')}
      value={value}
      disabled={disabled}
      onValueChange={(next) => change(next as MusicLyricsPolicy)}
    >
      {policies.map((policy) => (
        <option key={policy} value={policy}>
          {t(`musicLyricsScrapePolicy_${policy}`)}
        </option>
      ))}
    </MdSelect>
  )
}

export function LyricsLookup({
  draft,
  audioPath,
  policy,
  result,
  scrapeResult,
  error,
  enabled,
  busy,
  writing,
  change,
  changePath,
  changePolicy,
  lookup,
  save,
  t,
}: {
  draft: MusicLyricsQuery
  audioPath: string
  policy: MusicLyricsPolicy
  result: MusicLyricsLookup | null
  scrapeResult: MusicLyricsScrapeResult | null
  error: string
  enabled: boolean
  busy: boolean
  writing: boolean
  change: (patch: Partial<MusicLyricsQuery>) => void
  changePath: (path: string) => void
  changePolicy: (policy: MusicLyricsPolicy) => void
  lookup: () => void
  save: () => void
  t: TranslateMusic
}) {
  const disabled = !enabled || busy || writing
  const lyrics = result?.lyrics
  const text = lyrics?.synced_lyrics?.trim() || lyrics?.plain_lyrics?.trim()
  return (
    <section className="lyrics-lookup" aria-label={t('musicLyricsTitle')}>
      <h2>{t('musicLyricsTitle')}</h2>
      <form
        className="lyrics-form"
        onSubmit={(event) => {
          event.preventDefault()
          lookup()
        }}
      >
        <div className="lyrics-fields">
          {lookupFields.map(({ key, label, required, limit }) => (
            <MdTextField
              key={key}
              label={t(label)}
              required={required}
              value={draft[key]}
              maxLength={limit}
              disabled={disabled}
              onValueChange={(value) => change({ [key]: value })}
            />
          ))}
          <MdTextField
            label={t('musicLyricsDuration')}
            type="number"
            min={0}
            max={86400}
            value={draft.duration_seconds?.toString() ?? ''}
            disabled={disabled}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              change({ duration_seconds: Number.isFinite(value) ? value : null })
            }}
          />
        </div>
        <MdButton
          type="submit"
          variant="filled"
          icon={busy ? <MdSpinner /> : <Search size={16} />}
          disabled={disabled || !draft.title.trim() || !draft.artist.trim()}
        >
          {t('musicLyricsLookup')}
        </MdButton>
      </form>
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {result && (
        <section className="lyrics-section" aria-label={t('musicLyricsResult')}>
          {lyrics ? (
            <>
              <div className="lyrics-meta">
                <span>{lyrics.provider}</span>
                <span>{t('musicLyricsScore', { score: Math.round(lyrics.match_score) })}</span>
                {lyrics.instrumental && <MdBadge tone="secondary">{t('musicLyricsInstrumental')}</MdBadge>}
              </div>
              {text ? <pre>{text}</pre> : <p>{t('musicLyricsNoText')}</p>}
              {lyrics.lyricsfile && <p className="lyrics-path">{lyrics.lyricsfile}</p>}
            </>
          ) : (
            <EmptyIllustration kind="music" title={t('musicLyricsEmpty')} />
          )}
        </section>
      )}
      <section className="lyrics-section" aria-label={t('musicLyricsScrapeTitle')}>
        <h3>{t('musicLyricsScrapeTitle')}</h3>
        <div className="lyrics-save-fields">
          <MdTextField
            label={t('musicLyricsAudioPath')}
            value={audioPath}
            maxLength={4096}
            placeholder={t('musicLyricsAudioPathExample')}
            spellCheck={false}
            disabled={disabled}
            onValueChange={changePath}
          />
          <PolicyField value={policy} disabled={disabled} change={changePolicy} t={t} />
          <MdButton
            variant="filled"
            icon={writing ? <MdSpinner /> : <Save size={16} />}
            disabled={disabled || !lyrics || !audioPath.trim()}
            onClick={save}
          >
            {t(writing ? 'musicLyricsScrapeSaving' : 'musicLyricsScrapeSave')}
          </MdButton>
        </div>
        {!lyrics && <p className="lyrics-path">{t('musicLyricsScrapeLookupFirst')}</p>}
        {scrapeResult && (
          <div role="status">
            <strong>{t(`musicLyricsScrapeStatus_${scrapeResult.status}` as TranslationKey)}</strong>
            {scrapeResult.path && <p className="lyrics-path">{scrapeResult.path}</p>}
          </div>
        )}
      </section>
    </section>
  )
}

export function LyricsBatch({
  files,
  policy,
  running,
  valid,
  error,
  result,
  noWrite,
  changePolicy,
  run,
  close,
  t,
}: {
  files: readonly { id: string; name: string }[]
  policy: MusicLyricsPolicy
  running: boolean
  valid: boolean
  error: string
  result: MusicLyricsBatchResult | null
  noWrite: number
  changePolicy: (policy: MusicLyricsPolicy) => void
  run: () => void
  close: () => void
  t: TranslateMusic
}) {
  const title = t('musicLyricsBatchTitle')
  const fileNames = new Map(files.map(({ id, name }) => [id, name]))
  return (
    <MdDialog
      open
      onClose={() => {
        if (!running) close()
      }}
      title={title}
      size="lg"
      closeLabel={t('close')}
      className="lyrics-batch-dialog"
    >
      <div className="lyrics-batch-content">
        <section className="lyrics-batch-selection" aria-label={t('musicLyricsBatchSelection')}>
          <strong>{t('musicLyricsBatchSelected', { count: files.length })}</strong>
          <p className="lyrics-path">
            {t(files.length > 50 ? 'musicLyricsBatchOverLimit' : 'musicLyricsBatchLimit', { count: files.length })}
          </p>
          {files.length > 0 && (
            <ul className="lyrics-batch-files">
              {files.map((file) => (
                <li key={file.id}>{file.name}</li>
              ))}
            </ul>
          )}
        </section>
        <div className="lyrics-batch-controls">
          <PolicyField value={policy} disabled={running} change={changePolicy} t={t} />
          <MdButton
            variant="filled"
            icon={running ? <MdSpinner /> : <Search size={16} />}
            disabled={!valid || running}
            onClick={run}
          >
            {t(running ? 'musicLyricsBatchRunning' : 'musicLyricsBatchRun')}
          </MdButton>
        </div>
        <MusicFeedback loading={running} error={error} retry={run} disabled={running} t={t} />
        {result && (
          <section className="lyrics-section" aria-label={t('musicLyricsBatchResult')}>
            <dl className="lyrics-batch-summary">
              <div>
                <dt>{t('musicLyricsBatchSaved')}</dt>
                <dd>{result.saved}</dd>
              </div>
              <div>
                <dt>{t('musicLyricsBatchNoWrite')}</dt>
                <dd>{noWrite}</dd>
              </div>
              <div>
                <dt>{t('musicLyricsBatchFailed')}</dt>
                <dd>{result.failed}</dd>
              </div>
            </dl>
            <ol className="lyrics-batch-outcomes">
              {result.items.map((item) => (
                <li key={item.file_id} data-file-id={item.file_id}>
                  <div>
                    <strong>{fileNames.get(item.file_id) ?? item.file_id}</strong>
                    <p>{t(`musicLyricsBatchStatus_${item.status}` as TranslationKey)}</p>
                    {item.path && <p className="lyrics-path">{item.path}</p>}
                  </div>
                  <MdBadge
                    tone={
                      item.status === 'saved' || item.status === 'upgraded'
                        ? 'success'
                        : ['failed', 'timeout', 'unavailable', 'missing_query'].includes(item.status)
                          ? 'warning'
                          : 'primary'
                    }
                  >
                    {t(`musicLyricsBatchState_${item.status}` as TranslationKey)}
                  </MdBadge>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </MdDialog>
  )
}
