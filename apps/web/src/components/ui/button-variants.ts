import { cva } from 'class-variance-authority'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-ink text-paper hover:bg-[#2F2D2B]',
        accent: 'bg-accent text-white hover:bg-accent-hover',
        outline:
          'border border-rule-strong bg-surface text-ink hover:bg-ledger hover:border-ink-subtle',
        secondary: 'bg-ledger text-ink hover:bg-ledger-hover border border-rule',
        ghost: 'text-ink-muted hover:text-ink hover:bg-ledger',
        destructive: 'bg-danger text-white hover:bg-[#992721]',
        link: 'text-accent underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-lg px-6 text-base',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)
