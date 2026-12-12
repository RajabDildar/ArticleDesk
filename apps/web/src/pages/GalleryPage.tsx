import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { Link } from 'react-router-dom'

import { ArticleCard } from '@/components/ArticleCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFeatureToggle } from '@/hooks/useFeatureToggle'
import { galleryApi } from '@/lib/api'
import type { GalleryItemResponse } from '@/types/api'

const PAGE_SIZE = 12

export function GalleryPage() {
  const [page, setPage] = React.useState(1)
  const [items, setItems] = React.useState<GalleryItemResponse[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const handleFeatureUpdated = React.useCallback(
    (target: GalleryItemResponse, nextFeatured: boolean) => {
      setItems((prev) =>
        prev.map((item) => (item.id === target.id ? { ...item, featured: nextFeatured } : item)),
      )
    },
    [],
  )

  const { canToggleFeatured, togglingId, featureError, toggleFeatured } =
    useFeatureToggle(handleFeatureUpdated)

  const displayError = featureError || error

  const changePage = (nextPage: number) => {
    setLoading(true)
    setError(null)
    setPage(nextPage)
  }

  React.useEffect(() => {
    let active = true
    galleryApi
      .list(page, PAGE_SIZE)
      .then((data) => {
        if (!active) return
        setItems(data)
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Unable to load public gallery.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page])

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Public Gallery
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Completed, publicly shared technical articles ordered newest first.
          </p>
        </div>
        <Button asChild variant="accent" size="sm">
          <Link to="/">Generate an article</Link>
        </Button>
      </div>

      {displayError && (
        <Alert variant="danger" className="mb-6">
          <AlertDescription>{displayError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <Skeleton key={idx} className="h-52 rounded-xl" />
          ))}
        </div>
      ) : items.length > 0 ? (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                canToggleFeatured={canToggleFeatured}
                togglingFeatured={togglingId === article.id}
                onToggleFeatured={(target) => void toggleFeatured(target)}
              />
            ))}
          </div>

          <div className="mt-10 flex items-center justify-between border-t border-rule pt-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => changePage(Math.max(1, page - 1))}
              className="gap-1.5"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Previous</span>
            </Button>

            <span className="font-mono text-xs text-ink-muted tabular-nums">Page {page}</span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={items.length < PAGE_SIZE}
              onClick={() => changePage(page + 1)}
              className="gap-1.5"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-rule bg-ledger/45 p-10 text-center">
          <p className="text-sm text-ink-muted">
            {page > 1
              ? 'No more articles on this page.'
              : 'No public articles have been published yet.'}
          </p>
          {page > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => changePage(1)}
              className="mt-4"
            >
              Back to page 1
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
