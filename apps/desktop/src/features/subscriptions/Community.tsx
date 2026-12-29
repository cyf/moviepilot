import { RefreshCw, Search as SearchIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TranslateEpisodes } from '@/features/discovery/EpisodeOrder'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { CommunitySubscription, CommunitySubscriptionFilters, Subscription } from '@/shared/api/generated'
import { EmptyIllustration, MdBanner, MdButton, MdCard, MdSelect, MdTextField, PosterArtwork } from '@/shared/material'
import { SubscriptionLoading } from './SubscriptionDialog'
import './subscription-community.css'

const genres = [
  [28, 'Action', '动作'],
  [10759, 'Action & Adventure', '动作冒险'],
  [12, 'Adventure', '冒险'],
  [16, 'Animation', '动画'],
  [35, 'Comedy', '喜剧'],
  [80, 'Crime', '犯罪'],
  [99, 'Documentary', '纪录片'],
  [18, 'Drama', '剧情'],
  [10751, 'Family', '家庭'],
  [14, 'Fantasy', '奇幻'],
  [36, 'History', '历史'],
  [27, 'Horror', '恐怖'],
  [10762, 'Kids', '儿童'],
  [10402, 'Music', '音乐'],
  [9648, 'Mystery', '悬疑'],
  [10763, 'News', '新闻'],
  [10764, 'Reality', '真人秀'],
  [10749, 'Romance', '爱情'],
  [878, 'Science Fiction', '科幻'],
  [10765, 'Sci-Fi & Fantasy', '科幻奇幻'],
  [10766, 'Soap', '肥皂剧'],
  [10767, 'Talk', '脱口秀'],
  [10770, 'TV Movie', '电视电影'],
  [53, 'Thriller', '惊悚'],
  [10752, 'War', '战争'],
  [10768, 'War & Politics', '战争政治'],
  [37, 'Western', '西部'],
] as const

type Search = { query: string; filters?: CommunitySubscriptionFilters }

export function Community({
  subscriptions,
  review,
  refresh,
  t,
  locale,
}: {
  subscriptions: Subscription[]
  review: (subscription: Subscription, shareId: number) => void
  refresh: () => void
  t: TranslateEpisodes
  locale: string
}) {
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('')
  const [minRating, setMinRating] = useState('0')
  const [maxRating, setMaxRating] = useState('10')
  const [sort, setSort] = useState('time')
  const [applied, setApplied] = useState<Search>({ query: '' })
  const [items, setItems] = useState<CommunitySubscription[]>([])
  const [page, setPage] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const [publishDraft, setPublishDraft] = useState({ id: '', title: '', author: '', comment: '' })
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState(false)
  const [publishError, setPublishError] = useState<unknown>(null)
  const [refreshingFollowed, setRefreshingFollowed] = useState(false)
  const [followedCount, setFollowedCount] = useState<number>()
  const mounted = useRef(false)
  const browsing = useRef(false)
  const publishingJob = useRef(false)
  const refreshing = useRef(false)
  const shareable = subscriptions.filter(
    ({ media }) => (media.provider ?? 'tmdb') === 'tmdb' && ['movie', 'tv'].includes(media.kind),
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function run<T>(action: () => Promise<T>, complete: (result: T) => void) {
    if (!desktop || browsing.current) return
    browsing.current = true
    setLoading(true)
    setFailure(null)
    try {
      const result = await action()
      if (mounted.current) complete(result)
    } catch (error) {
      if (mounted.current) setFailure(error)
    } finally {
      browsing.current = false
      if (mounted.current) setLoading(false)
    }
  }

  function load(target: number, search = applied) {
    return run(
      () => api({ type: 'community_subscriptions', args: { ...search, page: target } }),
      (result) => {
        setItems(result)
        setApplied(search)
        setPage(target)
        setLoaded(true)
      },
    )
  }

  function search() {
    if (!desktop || browsing.current) return
    void load(1, {
      query: query.trim(),
      filters: {
        genre_id: genre ? Number(genre) : null,
        min_rating: Number(minRating) > 0 ? Number(minRating) : null,
        max_rating: Number(maxRating) < 10 ? Number(maxRating) : null,
        sort_type: sort,
      },
    })
  }

  async function refreshFollowed() {
    if (!desktop || refreshing.current) return
    refreshing.current = true
    setRefreshingFollowed(true)
    setFollowedCount(undefined)
    setFailure(null)
    try {
      const result = await api({ type: 'refresh_followed_community_subscriptions' })
      if (result.added) refresh()
      if (mounted.current) setFollowedCount(result.added)
    } catch (error) {
      if (mounted.current) setFailure(error)
    } finally {
      refreshing.current = false
      if (mounted.current) setRefreshingFollowed(false)
    }
  }

  async function publish() {
    const subscription = shareable.find(({ id }) => id === publishDraft.id)
    if (!desktop || !subscription || publishingJob.current) return
    publishingJob.current = true
    setPublishing(true)
    setPublished(false)
    setPublishError(null)
    try {
      const { title, author, comment } = publishDraft
      await api({
        type: 'publish_community_subscription',
        args: { id: subscription.id, revision: subscription.revision, title, author, comment },
      })
      if (!mounted.current) return
      setPublished(true)
      await load(1)
    } catch (error) {
      if (mounted.current) setPublishError(error)
    } finally {
      publishingJob.current = false
      if (mounted.current) setPublishing(false)
    }
  }

  return (
    <details
      className="community"
      onToggle={(event) => {
        if (event.currentTarget.open && !loaded) search()
      }}
    >
      <summary>{t('subscriptionCommunity')}</summary>
      <form
        className="community-form"
        onSubmit={(event) => {
          event.preventDefault()
          search()
        }}
      >
        <MdTextField
          label={t('subscriptionCommunityQuery')}
          value={query}
          type="search"
          maxLength={100}
          disabled={loading}
          onValueChange={setQuery}
        />
        <MdSelect label={t('subscriptionCommunityGenre')} value={genre} disabled={loading} onValueChange={setGenre}>
          <option value="">{t('allGenres')}</option>
          {genres.map(([id, en, zh]) => (
            <option value={id} key={id}>
              {locale.startsWith('zh') ? zh : en}
            </option>
          ))}
        </MdSelect>
        <MdTextField
          label={t('subscriptionCommunityMinRating')}
          required
          type="number"
          value={minRating}
          min={0}
          max={maxRating || 10}
          step={0.1}
          disabled={loading}
          onValueChange={setMinRating}
        />
        <MdTextField
          label={t('subscriptionCommunityMaxRating')}
          required
          type="number"
          value={maxRating}
          min={minRating || 0}
          max={10}
          step={0.1}
          disabled={loading}
          onValueChange={setMaxRating}
        />
        <MdSelect label={t('resourceSortBy')} value={sort} disabled={loading} onValueChange={setSort}>
          <option value="time">{t('subscriptionCommunitySortTime')}</option>
          <option value="count">{t('subscriptionCommunitySortCount')}</option>
          <option value="rating">{t('subscriptionCommunitySortRating')}</option>
        </MdSelect>
        <div className="subscription-dialog-actions">
          <MdButton type="submit" variant="filled" icon={<SearchIcon size={16} />} disabled={loading || !desktop}>
            {t('searchAction')}
          </MdButton>
          <MdButton
            type="button"
            variant="tonal"
            icon={<RefreshCw size={16} />}
            disabled={loading || refreshingFollowed || !desktop}
            onClick={() => void refreshFollowed()}
          >
            {t(refreshingFollowed ? 'loading' : 'subscriptionRefreshFollowed')}
          </MdButton>
        </div>
      </form>
      {followedCount !== undefined && (
        <p role="status">{t('subscriptionFollowedRefreshResult', { count: followedCount })}</p>
      )}
      {loading && <SubscriptionLoading label={t('loading')} />}
      {failure != null && <MdBanner tone="error">{errorMessage(failure)}</MdBanner>}
      {loaded && !items.length && !loading && failure == null && (
        <EmptyIllustration kind="subscriptions" title={t('noResults')} />
      )}
      {!!items.length && (
        <div className="subscription-list">
          {items.map((item) => {
            const { template, author_id } = item
            const poster = (template as { media?: { poster?: string | null } } | null | undefined)?.media?.poster
            return (
              <MdCard variant="outlined" padding="md" key={item.id} className="subscription-record">
                <article className="subscription-identity">
                  <div style={{ width: 56, flexShrink: 0 }}>
                    <PosterArtwork src={poster} title={item.title} />
                  </div>
                  <div className="subscription-copy">
                    <h3>{item.title}</h3>
                    {item.name && item.name !== item.title && <p>{item.name}</p>}
                    <p>
                      {item.author && `${t('subscriptionCommunityAuthor', { author: item.author })} · `}
                      {t('subscriptionCommunityUses', { count: item.uses })}
                    </p>
                    {item.comment && <p>{item.comment}</p>}
                  </div>
                  <div className="subscription-row-buttons">
                    {template && (
                      <MdButton
                        type="button"
                        variant="tonal"
                        disabled={loading}
                        onClick={() =>
                          void run(
                            () => api({ type: 'community_subscription_draft', args: { template } }),
                            (draft) => review(draft, item.id),
                          )
                        }
                      >
                        {t('subscriptionCommunityReview')}
                      </MdButton>
                    )}
                    {author_id && !item.owned && (
                      <MdButton
                        type="button"
                        variant="outlined"
                        disabled={loading}
                        onClick={() =>
                          void run(
                            () =>
                              api({ type: 'follow_community_author', args: { author_id, following: !item.following } }),
                            () =>
                              setItems((current) =>
                                current.map((share) =>
                                  share.author_id === author_id ? { ...share, following: !item.following } : share,
                                ),
                              ),
                          )
                        }
                      >
                        {t(item.following ? 'subscriptionUnfollowAuthor' : 'subscriptionFollowAuthor')}
                      </MdButton>
                    )}
                    {item.owned && (
                      <MdButton
                        type="button"
                        variant="text"
                        disabled={loading}
                        onClick={() => {
                          if (window.confirm(t('subscriptionWithdrawConfirm', { title: item.title }))) {
                            void run(
                              () => api({ type: 'withdraw_community_subscription', args: { id: item.id } }),
                              () => setItems((current) => current.filter(({ id }) => id !== item.id)),
                            )
                          }
                        }}
                      >
                        {t('subscriptionWithdraw')}
                      </MdButton>
                    )}
                  </div>
                </article>
              </MdCard>
            )
          })}
        </div>
      )}
      {loaded && (page > 1 || items.length === 30) && (
        <div className="community-paging">
          <MdButton
            type="button"
            variant="outlined"
            disabled={loading || page <= 1}
            onClick={() => void load(page - 1)}
          >
            {t('previousPage')}
          </MdButton>
          <MdButton
            type="button"
            variant="outlined"
            disabled={loading || page >= 500 || items.length < 30}
            onClick={() => void load(page + 1)}
          >
            {t('nextPage')}
          </MdButton>
        </div>
      )}
      {!!shareable.length && (
        <details className="community-publish">
          <summary>{t('subscriptionPublish')}</summary>
          <form
            className="community-form"
            onSubmit={(event) => {
              event.preventDefault()
              void publish()
            }}
          >
            <MdSelect
              label={t('subscriptionCommunityQuery')}
              required
              value={publishDraft.id}
              disabled={publishing}
              onValueChange={(value) => {
                const title = shareable.find(({ id }) => id === value)?.media.title.slice(0, 200) ?? ''
                setPublishDraft({ ...publishDraft, id: value, title })
                setPublished(false)
              }}
            >
              <option value="" disabled>
                {t('subscriptionPublishChoose')}
              </option>
              {shareable.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.media.title}
                  {item.season == null ? '' : ` · S${item.season}`}
                </option>
              ))}
            </MdSelect>
            <MdTextField
              label={t('subscriptionPublishTitle')}
              required
              value={publishDraft.title}
              maxLength={200}
              disabled={publishing}
              onValueChange={(value) => setPublishDraft({ ...publishDraft, title: value })}
            />
            <MdTextField
              label={t('subscriptionPublishAuthor')}
              required
              value={publishDraft.author}
              maxLength={100}
              disabled={publishing}
              onValueChange={(value) => setPublishDraft({ ...publishDraft, author: value })}
            />
            <MdTextField
              label={t('subscriptionPublishComment')}
              value={publishDraft.comment}
              maxLength={1000}
              disabled={publishing}
              onValueChange={(value) => setPublishDraft({ ...publishDraft, comment: value })}
            />
            <p className="community-publish-note">{t('subscriptionPublishNotice')}</p>
            <MdButton type="submit" variant="filled" disabled={publishing || !desktop}>
              {t(publishing ? 'loading' : 'subscriptionPublish')}
            </MdButton>
          </form>
          {published && <p role="status">{t('subscriptionPublished')}</p>}
          {publishError != null && <MdBanner tone="error">{errorMessage(publishError)}</MdBanner>}
        </details>
      )}
    </details>
  )
}
