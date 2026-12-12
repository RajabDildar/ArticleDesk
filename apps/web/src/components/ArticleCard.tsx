import { ArrowUpRight, Star } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { formatPublicationDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import type { GalleryItemResponse } from '@/types/api'

interface ArticleCardProps {
  article: GalleryItemResponse
  canToggleFeatured?: boolean
  togglingFeatured?: boolean
  onToggleFeatured?: (article: GalleryItemResponse) => void
}

export function ArticleCard({
  article,
  canToggleFeatured = false,
  togglingFeatured = false,
  onToggleFeatured,
}: ArticleCardProps) {
  const title = article.article_title || article.topic || 'Untitled Technical Article'
  const showTopic =
    Boolean(article.topic) &&
    article.topic?.trim().toLowerCase() !== title.trim().toLowerCase()

  return (
    <article className="group relative flex h-full flex-col justify-between rounded-xl border border-rule bg-surface p-6 transition-colors hover:border-rule-strong hover:bg-ledger/35 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-accent">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2 text-xs text-ink-subtle">
          <time dateTime={article.completed_at ?? undefined}>
            {formatPublicationDate(article.completed_at)}
          </time>

          {canToggleFeatured && onToggleFeatured ? (
            <button
              type="button"
              disabled={togglingFeatured}
              aria-pressed={article.featured}
              aria-label={
                article.featured
                  ? `Unfeature ${title}`
                  : `Feature ${title}`
              }
              onClick={() => onToggleFeatured(article)}
              className={cn(
                'relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
                article.featured
                  ? 'border-[#E8B8AC] bg-accent-soft text-[#9B3B24] hover:bg-[#F3DDD7]'
                  : 'border-rule bg-ledger/80 text-ink-muted hover:border-rule-strong hover:bg-ledger-hover hover:text-ink',
              )}
            >
              <Star className={cn('h-3 w-3', article.featured && 'fill-current')} />
              <span>
                {togglingFeatured
                  ? 'Saving...'
                  : article.featured
                    ? 'Featured'
                    : 'Feature'}
              </span>
            </button>
          ) : (
            article.featured && (
              <Badge variant="accent">
                <Star className="h-3 w-3 fill-current" />
                Featured
              </Badge>
            )
          )}
        </div>

        <h3 className="font-serif text-xl font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
          <Link
            to={`/articles/${article.id}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {title}
          </Link>
        </h3>

        {showTopic && (
          <p className="mt-1.5 text-xs font-medium text-ink-subtle line-clamp-1">
            {article.topic}
          </p>
        )}

        {article.article_excerpt && (
          <p className="mt-3 text-sm leading-relaxed text-ink-muted line-clamp-3">
            {article.article_excerpt}
          </p>
        )}
      </div>

      <div
        aria-hidden="true"
        className="mt-5 flex items-center gap-1 text-xs font-medium text-ink transition-colors group-hover:text-accent"
      >
        <span>Read article</span>
        <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>
    </article>
  )
}
