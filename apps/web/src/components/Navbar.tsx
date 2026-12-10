import { ChevronDown, LogOut, Menu, User as UserIcon, X } from 'lucide-react'
import * as React from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/context/auth-context'
import { cn } from '@/lib/utils'

function BrandMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-accent"
    >
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M7.5 8.5H16.5M7.5 12H14M7.5 15.5H11.5"
        stroke="#1A1918"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Navbar() {
  const { user, loading, openSignInModal, logout } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  const handleSectionLink = (sectionId: 'featured' | 'latest') => {
    setMobileMenuOpen(false)
    if (location.pathname === '/') {
      const target = document.getElementById(sectionId)
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' })
        return
      }
    }
    navigate(`/#${sectionId}`)
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'text-sm transition-colors px-2.5 py-1.5 rounded-md',
      isActive ? 'text-ink font-medium bg-ledger' : 'text-ink-muted hover:text-ink',
    )

  const displayName = user?.display_name || user?.email?.split('@')[0] || 'Account'

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-serif text-lg font-semibold tracking-tight text-ink"
          >
            <BrandMark />
            <span>ArticleDesk</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <button
              type="button"
              onClick={() => handleSectionLink('featured')}
              className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm text-ink-muted transition-colors hover:text-ink"
            >
              Featured
            </button>
            <button
              type="button"
              onClick={() => handleSectionLink('latest')}
              className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm text-ink-muted transition-colors hover:text-ink"
            >
              Latest
            </button>
            <NavLink to="/gallery" className={navLinkClass}>
              Gallery
            </NavLink>
            {user && (
              <NavLink to="/my-generations" className={navLinkClass}>
                My Generations
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:block">
            {loading ? (
              <div className="h-9 w-28 animate-pulse rounded-lg bg-ledger" />
            ) : user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2 pl-2 pr-2.5">
                    {user.avatar_url ? (
                      <img
                        src={user.avatar_url}
                        alt={displayName}
                        className="h-5 w-5 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <UserIcon className="h-4 w-4 text-ink-muted" />
                    )}
                    <span className="max-w-[140px] truncate">{displayName}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <div className="px-2.5 py-1.5 text-xs text-ink-muted">
                    <p className="truncate font-medium text-ink">{displayName}</p>
                    <p className="truncate">{user.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/my-generations">My Generations</Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      void logout()
                    }}
                    className="text-danger focus:text-danger"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button variant="outline" size="sm" onClick={() => openSignInModal()}>
                Continue with Google
              </Button>
            )}
          </div>

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rule text-ink hover:bg-ledger md:hidden"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-rule bg-paper px-4 py-4 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            <NavLink
              to="/"
              end
              className={navLinkClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              Home
            </NavLink>
            <button
              type="button"
              onClick={() => handleSectionLink('featured')}
              className="rounded-md px-2.5 py-2 text-left text-sm text-ink-muted hover:bg-ledger hover:text-ink"
            >
              Featured
            </button>
            <button
              type="button"
              onClick={() => handleSectionLink('latest')}
              className="rounded-md px-2.5 py-2 text-left text-sm text-ink-muted hover:bg-ledger hover:text-ink"
            >
              Latest
            </button>
            <NavLink
              to="/gallery"
              className={navLinkClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              Gallery
            </NavLink>
            {user && (
              <NavLink
                to="/my-generations"
                className={navLinkClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                My Generations
              </NavLink>
            )}
          </nav>

          <div className="mt-4 border-t border-rule pt-4">
            {user ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{displayName}</p>
                  <p className="truncate text-xs text-ink-muted">{user.email}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false)
                    void logout()
                  }}
                >
                  Sign out
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setMobileMenuOpen(false)
                  openSignInModal()
                }}
              >
                Continue with Google
              </Button>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
