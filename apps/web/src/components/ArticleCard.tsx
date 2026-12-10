import { ArrowUpRight, Star } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { formatPublicationDate } from '@/lib/date'
import type { GalleryItemResponse } from '@/types/api'

export function ArticleCard({ article }: { article: GalleryItemResponse }) {
  const title = article.article_title || article.topic || 'Untitled Technical Article'
  const showTopic =
    Boolean(article.topic) &&
    article.topic?.trim().toLowerCase() !== title.trim().toLowerCase()

  return (
    <Link
      to={`/articles/${article.id}`}
      className="group flex h-full flex-col justify-between rounded-xl border border-rule bg-surface p-6 transition-colors hover:border-rule-strong hover:bg-ledger/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2 text-xs text-ink-subtle">
          <time dateTime={article.completed_at ?? undefined}>
            {formatPublicationDate(article.completed_at)}
          </time>
          {article.featured && (
            <Badge variant="accent">
              <Star className="h-3 w-3" />
              Featured
            </Badge>
          )}
        </div>

        <h3 className="font-serif text-xl font-semibold leading-snug text-ink group-hover:text-accent transition-colors">
          {title}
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

      <div className="mt-5 flex items-center gap-1 text-xs font-medium text-ink group-hover:text-accent transition-colors">
        <span>Read article</span>
        <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>
    </Link>
  )
}
