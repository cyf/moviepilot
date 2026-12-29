import { Plus, RefreshCw, Settings, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { TranslateEpisodes } from '@/features/discovery/EpisodeOrder'
import { api, errorMessage } from '@/shared/api/client'
import type { RssFeed } from '@/shared/api/generated'
import { EmptyIllustration, MdBadge, MdButton, MdCard, MdCheckbox, MdIconButton, MdTextField } from '@/shared/material'
import './subscription-records.css'

type Draft = { feed: RssFeed; interval: string; url: string; cookie: string; authorization: string; clearAuth: boolean }

export function Feeds({
  feeds,
  busy,
  task,
  date,
  t,
}: {
  feeds: RssFeed[]
  busy: boolean
  task: (action: () => Promise<unknown>) => Promise<void>
  date: (value: string) => string
  t: TranslateEpisodes
}) {
  const [draft, setDraft] = useState<Draft | null>(null)

  function edit(
    feed: RssFeed = {
      id: '',
      revision: '',
      name: '',
      enabled: true,
      interval_minutes: 15,
      last_run: null,
      last_error: null,
      auth_saved: false,
    },
  ) {
    setDraft({
      feed: { ...feed },
      interval: String(feed.interval_minutes),
      url: '',
      cookie: '',
      authorization: '',
      clearAuth: false,
    })
  }

  async function save(draft: Draft) {
    const { feed, interval, url, cookie, authorization, clearAuth } = draft
    let auth: { cookie: string | null; authorization: string | null } | null = null
    if (clearAuth) auth = { cookie: '', authorization: '' }
    else if (cookie || authorization) auth = { cookie: cookie || null, authorization: authorization || null }
    await task(async () => {
      await api({
        type: 'save_rss_feed',
        args: { feed: { ...feed, interval_minutes: Number(interval) }, url: url || null, auth },
      })
      setDraft(null)
    })
  }

  return (
    <div className="subscription-records">
      <div className="subscription-records-heading">
        <p>{t('rssHint')}</p>
        <div className="subscription-dialog-actions">
          <MdButton
            type="button"
            variant="tonal"
            disabled={busy}
            icon={<RefreshCw size={16} />}
            onClick={() => void task(() => api({ type: 'run_rss' }))}
          >
            {t('processRss')}
          </MdButton>
          <MdButton type="button" variant="filled" disabled={busy} icon={<Plus size={16} />} onClick={() => edit()}>
            {t('addFeed')}
          </MdButton>
        </div>
      </div>
      {draft && (
        <MdCard variant="outlined" padding="md">
          <form
            className="subscription-feed-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy) void save(draft)
            }}
          >
            <fieldset className="form-grid" disabled={busy}>
              <MdTextField
                label={t('feedName')}
                required
                value={draft.feed.name}
                onValueChange={(value) => setDraft({ ...draft, feed: { ...draft.feed, name: value } })}
              />
              <MdTextField
                label={t('feedInterval')}
                required
                type="number"
                min={5}
                max={10080}
                value={draft.interval}
                onValueChange={(value) => setDraft({ ...draft, interval: value })}
              />
              <MdTextField
                containerClassName="full-width"
                label={t('feedUrl')}
                required={!draft.feed.id}
                type="password"
                aria-label={t('feedUrl')}
                autoComplete="new-password"
                value={draft.url}
                placeholder={draft.feed.id ? t('keepFeedUrl') : t('feedUrlExample')}
                onValueChange={(value) => setDraft({ ...draft, url: value })}
              />
              <MdTextField
                label={t('feedCookie')}
                type="password"
                autoComplete="new-password"
                value={draft.cookie}
                disabled={draft.clearAuth}
                placeholder={draft.feed.auth_saved ? '••••••••' : t('feedCookieExample')}
                onValueChange={(value) => setDraft({ ...draft, cookie: value })}
              />
              <MdTextField
                label={t('feedAuthorization')}
                hint={draft.feed.auth_saved && !draft.clearAuth ? t('feedAuthPrivacy') : undefined}
                type="password"
                autoComplete="new-password"
                value={draft.authorization}
                disabled={draft.clearAuth}
                placeholder={draft.feed.auth_saved ? '••••••••' : t('feedAuthorizationExample')}
                onValueChange={(value) => setDraft({ ...draft, authorization: value })}
              />
            </fieldset>
            <div className="subscription-feed-options">
              <MdCheckbox
                label={t('enabled')}
                disabled={busy}
                checked={draft.feed.enabled}
                onChange={(checked) => setDraft({ ...draft, feed: { ...draft.feed, enabled: checked } })}
              />
              {draft.feed.auth_saved && (
                <MdCheckbox
                  label={t('clearFeedAuth')}
                  disabled={busy}
                  checked={draft.clearAuth}
                  onChange={(checked) => setDraft({ ...draft, clearAuth: checked })}
                />
              )}
            </div>
            <div className="subscription-dialog-actions">
              <MdButton type="submit" variant="filled" disabled={busy}>
                {t('save')}
              </MdButton>
              <MdButton type="button" variant="outlined" disabled={busy} onClick={() => setDraft(null)}>
                {t('cancel')}
              </MdButton>
            </div>
          </form>
        </MdCard>
      )}
      {feeds.length > 0 ? (
        <div className="subscription-list">
          {feeds.map((feed) => (
            <MdCard variant="outlined" padding="md" className="subscription-record" key={feed.id}>
              <article>
                <div className="subscription-copy">
                  <div className="subscription-heading">
                    <h3>{feed.name}</h3>
                    <MdBadge tone={feed.enabled ? 'primary' : 'neutral'}>
                      {t(feed.enabled ? 'enabled' : 'disabled')}
                    </MdBadge>
                  </div>
                  <p>
                    {feed.interval_minutes} {t('minutesShort')} · {t('lastRun')}
                    {': '}
                    {feed.last_run ? date(feed.last_run) : t('never')}
                  </p>
                  {feed.auth_saved && <p>{t('feedAuthSaved')}</p>}
                  {feed.last_error && (
                    <p className="subscription-record-error">
                      {errorMessage({ code: feed.last_error, message: feed.last_error })}
                    </p>
                  )}
                </div>
                <div className="subscription-row-buttons">
                  <MdIconButton
                    variant="tonal"
                    icon={<Settings size={16} />}
                    aria-label={t('settings')}
                    disabled={busy}
                    onClick={() => edit(feed)}
                  />
                  <MdIconButton
                    variant="standard"
                    icon={<Trash2 size={16} />}
                    aria-label={t('remove')}
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(t('confirmRemove')))
                        void task(() => api({ type: 'delete_rss_feed', args: { id: feed.id } }))
                    }}
                  />
                </div>
              </article>
            </MdCard>
          ))}
        </div>
      ) : (
        !draft && (
          <div className="subscription-list-empty">
            <EmptyIllustration kind="subscriptions" title={t('noFeeds')} />
          </div>
        )
      )}
    </div>
  )
}
