import * as React from 'react'

import { Footer } from '@/components/Footer'
import { GoogleSignInDialog } from '@/components/GoogleSignInDialog'
import { Navbar } from '@/components/Navbar'

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
      <GoogleSignInDialog />
    </div>
  )
}
