import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <p className="font-mono text-sm font-medium text-accent">404</p>
      <h1 className="mt-3 font-serif text-4xl font-semibold text-ink">Page not found</h1>
      <p className="mt-4 text-base text-ink-muted">
        The page you are looking for does not exist or may have moved.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild variant="accent">
          <Link to="/">Return to homepage</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/gallery">Browse gallery</Link>
        </Button>
      </div>
    </div>
  )
}
