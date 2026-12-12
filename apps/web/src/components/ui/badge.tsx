import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-rule bg-ledger text-ink-muted',
        accent: 'border-[#E8B8AC] bg-accent-soft text-[#9B3B24]',
        verified: 'border-[#B9DBC9] bg-verified-soft text-verified',
        amber: 'border-[#EAD2B5] bg-amber-soft text-amber',
        danger: 'border-[#ECC0BD] bg-danger-soft text-danger',
        outline: 'border-rule-strong bg-transparent text-ink-muted',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
