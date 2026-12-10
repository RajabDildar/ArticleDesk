import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom'

import { Layout } from '@/components/Layout'
import { AuthProvider } from '@/context/AuthContext'
import { ArticlePage } from '@/pages/ArticlePage'
import { GalleryPage } from '@/pages/GalleryPage'
import { HomePage } from '@/pages/HomePage'
import { MyGenerationsPage } from '@/pages/MyGenerationsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RunPage } from '@/pages/RunPage'

function KeyedRunPage() {
  const { runId } = useParams<{ runId: string }>()
  return <RunPage key={runId} />
}

function KeyedArticlePage() {
  const { articleId } = useParams<{ articleId: string }>()
  return <ArticlePage key={articleId} />
}

export function AppRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/runs/:runId" element={<KeyedRunPage />} />
        <Route path="/articles/:articleId" element={<KeyedArticlePage />} />
        <Route path="/my-generations" element={<MyGenerationsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
