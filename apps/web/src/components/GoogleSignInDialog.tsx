import { AlertCircle, ShieldCheck } from 'lucide-react'
import * as React from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/context/auth-context'
import { ApiError } from '@/lib/api'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleIdApi {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black'
      size?: 'large' | 'medium' | 'small'
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
      shape?: 'rectangular' | 'pill'
      width?: number
    },
  ) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdApi
      }
    }
  }
}

const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client'

function isConfiguredClientId(clientId: string | undefined): clientId is string {
  return Boolean(
    clientId &&
      clientId.trim().length > 0 &&
      !clientId.includes('your_google_client_id'),
  )
}

export function GoogleSignInDialog() {
  const { signInModalOpen, signInReason, closeSignInModal, signInWithCredential } = useAuth()
  const buttonContainerRef = React.useRef<HTMLDivElement | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const [scriptLoaded, setScriptLoaded] = React.useState(() =>
    Boolean(typeof window !== 'undefined' && window.google?.accounts?.id),
  )

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
  const hasValidClientId = isConfiguredClientId(clientId)

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setErrorMessage(null)
      setSubmitting(false)
      closeSignInModal()
    }
  }

  React.useEffect(() => {
    if (!signInModalOpen || !hasValidClientId || window.google?.accounts?.id) {
      return
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_GSI_SRC}"]`,
    )
    if (existing) {
      const onLoad = () => setScriptLoaded(true)
      existing.addEventListener('load', onLoad)
      return () => existing.removeEventListener('load', onLoad)
    }

    const script = document.createElement('script')
    script.src = GOOGLE_GSI_SRC
    script.async = true
    script.defer = true
    script.onload = () => setScriptLoaded(true)
    script.onerror = () => {
      setErrorMessage('Unable to load Google Sign-In. Please check your network connection.')
    }
    document.head.appendChild(script)
  }, [signInModalOpen, hasValidClientId])

  React.useEffect(() => {
    if (!signInModalOpen || !hasValidClientId || !scriptLoaded) {
      return
    }
    const googleId = window.google?.accounts?.id
    const container = buttonContainerRef.current
    if (!googleId || !container) {
      return
    }

    container.innerHTML = ''
    googleId.initialize({
      client_id: clientId,
      callback: async (response: GoogleCredentialResponse) => {
        if (!response.credential) {
          setErrorMessage('Google did not return a sign-in credential.')
          return
        }
        setSubmitting(true)
        setErrorMessage(null)
        try {
          await signInWithCredential(response.credential)
        } catch (err) {
          if (err instanceof ApiError) {
            setErrorMessage(err.message)
          } else {
            setErrorMessage('Sign-in failed. Please try again.')
          }
          setSubmitting(false)
        }
      },
    })

    googleId.renderButton(container, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: 320,
    })
  }, [signInModalOpen, hasValidClientId, scriptLoaded, clientId, signInWithCredential])

  return (
    <Dialog open={signInModalOpen} onOpenChange={handleOpenChange}>
      <DialogContent aria-describedby="google-signin-description">
        <DialogHeader>
          <DialogTitle>Sign in to ArticleDesk</DialogTitle>
          <DialogDescription id="google-signin-description">
            {signInReason ??
              'Sign in with Google to save your generation history, unlock daily authenticated quotas, and publish articles to the public gallery.'}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 flex flex-col gap-4">
          {errorMessage && (
            <Alert variant="danger">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {hasValidClientId ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-rule bg-ledger/60 p-6">
              <div ref={buttonContainerRef} className="min-h-[44px]" />
              {submitting && (
                <p className="mt-3 text-xs text-ink-muted">Completing sign-in...</p>
              )}
            </div>
          ) : (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Google Sign-In is unavailable because <code>VITE_GOOGLE_CLIENT_ID</code> is not
                configured in this environment.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex items-start gap-2.5 text-xs text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-verified" />
            <p>
              ArticleDesk requests only your basic Google profile identity. Any draft you created
              anonymously in this browser will be claimed automatically to your account.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
