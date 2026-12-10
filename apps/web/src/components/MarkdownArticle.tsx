import { Check, Copy } from 'lucide-react'
import * as React from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'

import { apiUrl } from '@/lib/api'

function safeMarkdownUrlTransform(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) {
    return ''
  }
  if (trimmed.startsWith('/articles/')) {
    return apiUrl(trimmed)
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return defaultUrlTransform(trimmed)
  }
  if (trimmed.startsWith('#')) {
    return trimmed
  }
  return ''
}

function stripDuplicateLeadingH1(markdown: string, articleTitle: string | null): string {
  if (!articleTitle) {
    return markdown
  }
  const lines = markdown.split(/\r?\n/)
  const firstNonEmptyIdx = lines.findIndex((line) => line.trim().length > 0)
  if (firstNonEmptyIdx === -1) {
    return markdown
  }
  const firstLine = lines[firstNonEmptyIdx].trim()
  if (firstLine.startsWith('# ')) {
    const headingText = firstLine.slice(2).trim().toLowerCase()
    if (headingText === articleTitle.trim().toLowerCase()) {
      const remaining = [...lines.slice(0, firstNonEmptyIdx), ...lines.slice(firstNonEmptyIdx + 1)]
      return remaining.join('\n').replace(/^\s*\n/, '')
    }
  }
  return markdown
}

function CodeBlock({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const [copied, setCopied] = React.useState(false)
  const languageMatch = /language-([a-zA-Z0-9_-]+)/.exec(className ?? '')
  const language = languageMatch?.[1] ?? 'code'
  const rawText = extractTextContent(children).replace(/\n$/, '')

  const handleCopy = async () => {
    if (!navigator.clipboard) {
      return
    }
    try {
      await navigator.clipboard.writeText(rawText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard access may be blocked in restricted browser contexts.
    }
  }

  return (
    <div className="my-6 overflow-hidden rounded-xl border border-rule bg-[#1E1D1B] text-[#F5F2EB]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-[#BEB8AD]">
        <span className="font-mono uppercase tracking-wider">{language}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy code snippet"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs text-[#D8D3C8] transition-colors hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#7AC8A4]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-[0.875rem] leading-relaxed">
        <code className={className}>{children}</code>
      </pre>
    </div>
  )
}

function extractTextContent(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractTextContent).join('')
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextContent(node.props.children)
  }
  return ''
}

export function MarkdownArticle({
  markdown,
  articleTitle,
}: {
  markdown: string
  articleTitle: string | null
}) {
  const preparedMarkdown = React.useMemo(
    () => stripDuplicateLeadingH1(markdown, articleTitle),
    [markdown, articleTitle],
  )

  const components = React.useMemo<Components>(
    () => ({
      p({ node, children, ...props }) {
        const containsImage =
          node?.children?.some(
            (child) => child.type === 'element' && child.tagName === 'img',
          ) ?? false
        if (containsImage) {
          return (
            <div className="my-6" {...props}>
              {children}
            </div>
          )
        }
        return <p {...props}>{children}</p>
      },
      a({ href, children, ...props }) {
        const isExternal = href ? /^https?:\/\//i.test(href) : false
        return (
          <a
            href={href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noreferrer noopener' : undefined}
            className="font-medium text-accent underline decoration-[#E2A99B] underline-offset-4 transition-colors hover:text-accent-hover hover:decoration-accent"
            {...props}
          >
            {children}
          </a>
        )
      },
      img({ src, alt, title }) {
        if (!src) {
          return null
        }
        const caption = title || alt
        return (
          <figure className="my-8">
            <img
              src={src}
              alt={alt || 'Generated technical illustration'}
              loading="lazy"
              className="w-full rounded-xl border border-rule bg-ledger object-contain"
            />
            {caption && (
              <figcaption className="mt-2.5 text-center text-xs leading-relaxed text-ink-subtle">
                {caption}
              </figcaption>
            )}
          </figure>
        )
      },
      pre({ children }) {
        if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(children)) {
          return (
            <CodeBlock className={children.props.className}>{children.props.children}</CodeBlock>
          )
        }
        return <pre className="my-6 overflow-x-auto rounded-xl bg-[#1E1D1B] p-4 text-sm text-[#F5F2EB]">{children}</pre>
      },
      code({ className, children, ...props }) {
        return (
          <code
            className={
              className ??
              'rounded bg-ledger px-1.5 py-0.5 text-[0.875em] text-ink border border-rule/80'
            }
            {...props}
          >
            {children}
          </code>
        )
      },
    }),
    [],
  )

  return (
    <div className="article-prose">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        urlTransform={safeMarkdownUrlTransform}
        components={components}
      >
        {preparedMarkdown}
      </Markdown>
    </div>
  )
}
