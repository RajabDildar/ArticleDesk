import * as React from 'react'

import { AuthContext, type AuthContextValue, type SignInModalOptions } from '@/context/auth-context'
import { ApiError, authApi } from '@/lib/api'
import type { UserResponse } from '@/types/api'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [signInModalOpen, setSignInModalOpen] = React.useState(false)
  const [signInReason, setSignInReason] = React.useState<string | null>(null)
  const onSuccessRef = React.useRef<((user: UserResponse) => void | Promise<void>) | null>(null)

  const refreshAuth = React.useCallback(async (): Promise<UserResponse | null> => {
    try {
      const profile = await authApi.me()
      setUser(profile)
      return profile
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null)
        return null
      }
      setUser(null)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let active = true
    authApi
      .me()
      .then((profile) => {
        if (active) setUser(profile)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const openSignInModal = React.useCallback((options?: SignInModalOptions) => {
    setSignInReason(options?.reason ?? null)
    onSuccessRef.current = options?.onSuccess ?? null
    setSignInModalOpen(true)
  }, [])

  const closeSignInModal = React.useCallback(() => {
    setSignInModalOpen(false)
    setSignInReason(null)
    onSuccessRef.current = null
  }, [])

  const signInWithCredential = React.useCallback(async (credential: string) => {
    const loggedInUser = await authApi.loginWithGoogle(credential)
    setUser(loggedInUser)
    setSignInModalOpen(false)
    setSignInReason(null)
    const callback = onSuccessRef.current
    onSuccessRef.current = null
    if (callback) {
      await callback(loggedInUser)
    }
    return loggedInUser
  }, [])

  const logout = React.useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      signInModalOpen,
      signInReason,
      openSignInModal,
      closeSignInModal,
      signInWithCredential,
      logout,
      refreshAuth,
    }),
    [
      user,
      loading,
      signInModalOpen,
      signInReason,
      openSignInModal,
      closeSignInModal,
      signInWithCredential,
      logout,
      refreshAuth,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
