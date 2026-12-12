import * as React from 'react'

import type { UserResponse } from '@/types/api'

export interface SignInModalOptions {
  reason?: string
  onSuccess?: (user: UserResponse) => void | Promise<void>
}

export interface AuthContextValue {
  user: UserResponse | null
  loading: boolean
  signInModalOpen: boolean
  signInReason: string | null
  openSignInModal: (options?: SignInModalOptions) => void
  closeSignInModal: () => void
  signInWithCredential: (credential: string) => Promise<UserResponse>
  logout: () => Promise<void>
  refreshAuth: () => Promise<UserResponse | null>
}

export const AuthContext = React.createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
