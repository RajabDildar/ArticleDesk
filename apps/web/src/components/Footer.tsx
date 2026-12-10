import { Link } from 'react-router-dom'

export function Footer() {
  return (
    <footer className="mt-auto border-t border-rule bg-paper">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex flex-col gap-1">
          <p className="font-serif font-semibold text-ink">ArticleDesk</p>
          <p className="text-xs text-ink-subtle">
            Researched, citation-verified, and illustrated technical publishing powered by LangGraph.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs">
          <Link to="/" className="hover:text-ink transition-colors">
            Create Article
          </Link>
          <Link to="/gallery" className="hover:text-ink transition-colors">
            Public Gallery
          </Link>
          <a
            href="https://github.com/RajabDildar/ArticleDesk"
            target="_blank"
            rel="noreferrer"
            className="hover:text-ink transition-colors"
          >
            Project Repository
          </a>
        </div>
      </div>
    </footer>
  )
}
