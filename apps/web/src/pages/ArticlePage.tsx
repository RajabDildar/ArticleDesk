import { ArrowLeft, Globe, Lock, Star } from 'lucide-react'
import * as React from 'react'
import { Link, useParams } from 'react-router-dom'

import { MarkdownArticle } from '@/components/MarkdownArticle'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/context/auth-context'
import { ApiError, articlesApi, runsApi } from '@/lib/api'
import { formatPublicationDate } from '@/lib/date'
import type { ArticleResponse } from '@/types/api'

export function ArticlePage() {
  const { articleId } = useParams<{ articleId: string }>()
  const { user, openSignInModal } = useAuth()

  const [article, setArticle] = React.useState<ArticleResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [notFound, setNotFound] = React.useState(false)
  const [updatingVisibility, setUpdatingVisibility] = React.useState(false)
  const [updatingFeatured, setUpdatingFeatured] = React.useState(false)
  const [statusError, setStatusError] = React.useState<string | null>(null)

  const loadArticle = React.useCallback(async () => {
    if (!articleId) {
      setNotFound(true)
      setLoading(false)
      return
    }
    try {
      const data = await articlesApi.get(articleId)
      setArticle(data)
      setNotFound(false)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true)
      } else {
        setStatusError(err instanceof Error ? err.message : 'Unable to load article.')
      }
    } finally {
      setLoading(false)
    }
  }, [articleId])

  React.useEffect(() => {
    let active = true
    if (!articleId) {
      return
    }
    articlesApi
      .get(articleId)
      .then((data) => {
        if (!active) return
        setArticle(data)
        setNotFound(false)
      })
      .catch((err) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true)
        } else {
          setStatusError(err instanceof Error ? err.message : 'Unable to load article.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [articleId])

  const performVisibilityChange = async (nextVisibility: 'public' | 'private') => {
    if (!article || updatingVisibility) return
    setUpdatingVisibility(true)
    setStatusError(null)
    try {
      const updated = await runsApi.updateVisibility(article.id, nextVisibility)
      setArticle((prev) =>
        prev
          ? {
              ...prev,
              visibility: updated.visibility,
              featured: updated.featured,
              owner_requires_signin: false,
            }
          : prev,
      )
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not update article visibility.')
    } finally {
      setUpdatingVisibility(false)
    }
  }

  const handlePublishClick = () => {
    if (!article) return
    if (article.visibility === 'public') {
      void performVisibilityChange('private')
      return
    }
    if (article.owner_requires_signin) {
      openSignInModal({
        reason:
          'Sign in with Google to claim this draft to your account before publishing it to the public gallery.',
        onSuccess: async () => {
          await loadArticle()
        },
      })
      return
    }
    void performVisibilityChange('public')
  }

  const handleToggleFeatured = async () => {
    if (!article || updatingFeatured || !user?.is_admin || article.visibility !== 'public') {
      return
    }
    setUpdatingFeatured(true)
    setStatusError(null)
    try {
      const updated = await runsApi.updateFeatured(article.id, !article.featured)
      setArticle((prev) =>
        prev
          ? {
              ...prev,
              featured: updated.featured,
            }
          : prev,
      )
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not update featured status.')
    } finally {
      setUpdatingFeatured(false)
    }
  }

  if (loading) {
    return (
      <article className="mx-auto max-w-[68ch] px-4 py-14 sm:px-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="mt-4 h-12 w-full" />
        <Skeleton className="mt-3 h-12 w-3/4" />
        <Skeleton className="mt-8 h-64 w-full rounded-xl" />
      </article>
    )
  }

  if (notFound || !article) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <h1 className="font-serif text-3xl font-semibold text-ink">Article not found</h1>
        <p className="mt-3 text-sm text-ink-muted">
          This article is unavailable, private, or has expired.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild variant="accent">
            <Link to="/">Generate a new article</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/gallery">Browse public gallery</Link>
          </Button>
        </div>
      </div>
    )
  }

  const title = article.article_title || article.topic || 'Technical Article'
  const showTopicLine =
    Boolean(article.topic) &&
    article.topic?.trim().toLowerCase() !== title.trim().toLowerCase()

  return (
    <article className="mx-auto max-w-[68ch] px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-8">
        <Link
          to="/gallery"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to gallery</span>
        </Link>
      </div>

      <header className="border-b border-rule pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-ink-subtle">
            <time dateTime={article.completed_at ?? undefined}>
              {formatPublicationDate(article.completed_at)}
            </time>
            {article.is_owner && (
              <Badge variant={article.visibility === 'public' ? 'verified' : 'default'}>
                {article.visibility === 'public' ? (
                  <>
                    <Globe className="h-3 w-3" />
                    Public
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    Private draft
                  </>
                )}
              </Badge>
            )}
            {article.visibility === 'public' && article.featured && (
              <Badge variant="accent">
                <Star className="h-3 w-3 fill-current" />
                Featured
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user?.is_admin && article.visibility === 'public' && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={updatingFeatured}
                aria-pressed={article.featured}
                onClick={() => void handleToggleFeatured()}
                className="gap-1.5"
              >
                <Star className={article.featured ? 'h-3.5 w-3.5 fill-current text-accent' : 'h-3.5 w-3.5'} />
                <span>
                  {updatingFeatured
                    ? 'Saving...'
                    : article.featured
                      ? 'Unfeature'
                      : 'Feature'}
                </span>
              </Button>
            )}

            {article.is_owner && (
              <Button
                type="button"
                size="sm"
                variant={article.visibility === 'public' ? 'outline' : 'accent'}
                disabled={updatingVisibility}
                onClick={handlePublishClick}
              >
                {updatingVisibility
                  ? 'Updating...'
                  : article.visibility === 'public'
                    ? 'Unpublish'
                    : article.owner_requires_signin
                      ? 'Sign in to Publish'
                      : 'Publish to Gallery'}
              </Button>
            )}
          </div>
        </div>

        <h1 className="mt-5 font-serif text-3xl font-semibold leading-[1.15] tracking-tight text-ink sm:text-4xl">
          {title}
        </h1>

        {showTopicLine && (
          <p className="mt-3 text-sm text-ink-muted">Topic: {article.topic}</p>
        )}

        {statusError && (
          <Alert variant="danger" className="mt-5">
            <AlertDescription>{statusError}</AlertDescription>
          </Alert>
        )}
      </header>

      <div className="mt-10">
        {article.article_markdown ? (
          <MarkdownArticle markdown={article.article_markdown} articleTitle={title} />
        ) : (
          <p className="text-sm text-ink-muted">Article body is unavailable.</p>
        )}
      </div>
    </article>
  )
}
