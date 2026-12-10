export const TOPIC_POOL: readonly string[] = [
  'Vector Database Indexing',
  'RAG in Production',
  'Zero-Trust APIs',
  'WebAssembly on the Server',
  'PostgreSQL MVCC Internals',
  'Idempotent Distributed Queues',
  'Rust Ownership & Lifetimes',
  'Sliding-Window Rate Limiters',
  'OpenTelemetry Pipelines',
  'SSE vs WebSockets for AI',
  'Consistent Hashing at Scale',
  'Container CI/CD Security',
  'SQL Composite Index Design',
  'Policy-as-Code Authorization',
  'Workflow State Machines',
  'Edge Caching Strategies',
]

export function pickRandomTopics(count = 4, pool: readonly string[] = TOPIC_POOL): string[] {
  const unique = Array.from(new Set(pool))
  for (let i = unique.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const current = unique[i]
    unique[i] = unique[j]
    unique[j] = current
  }
  return unique.slice(0, Math.min(count, unique.length))
}
