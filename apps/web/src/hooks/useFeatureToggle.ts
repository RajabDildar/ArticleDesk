import * as React from 'react'

import { useAuth } from '@/context/auth-context'
import { runsApi } from '@/lib/api'
import type { GalleryItemResponse } from '@/types/api'

export function useFeatureToggle(
  onUpdated: (article: GalleryItemResponse, featured: boolean) => void | Promise<void>,
) {
  const { user } = useAuth()
  const [togglingId, setTogglingId] = React.useState<string | null>(null)
  const [featureError, setFeatureError] = React.useState<string | null>(null)

  const canToggleFeatured = Boolean(user?.is_admin)

  const toggleFeatured = React.useCallback(
    async (article: GalleryItemResponse) => {
      if (!canToggleFeatured || togglingId !== null) {
        return
      }
      setTogglingId(article.id)
      setFeatureError(null)
      try {
        const updated = await runsApi.updateFeatured(article.id, !article.featured)
        await onUpdated(article, updated.featured)
      } catch (err) {
        setFeatureError(
          err instanceof Error ? err.message : 'Could not update featured status.',
        )
      } finally {
        setTogglingId(null)
      }
    },
    [canToggleFeatured, togglingId, onUpdated],
  )

  return {
    canToggleFeatured,
    togglingId,
    featureError,
    toggleFeatured,
  }
}
