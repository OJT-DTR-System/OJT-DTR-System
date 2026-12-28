import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  align?: 'start' | 'end'
  className?: string
}

/* Anchored page header with bottom divider and optional right-side metadata/actions slot */
export function PageHeader({
  title,
  description,
  actions,
  align = 'end',
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-wrap justify-between gap-4 border-b border-border/80 pb-4',
        align === 'start' ? 'items-start' : 'items-end',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {title}
        </h1>
        {description && (
          <div className="text-sm text-muted-foreground">{description}</div>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  )
}
