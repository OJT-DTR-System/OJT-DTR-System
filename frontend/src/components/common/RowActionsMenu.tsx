import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { Fragment } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface RowActionItem {
  key: string
  label: string
  icon?: LucideIcon
  to?: string
  onClick?: () => void
  positive?: boolean
  destructive?: boolean
  disabled?: boolean
}

export interface RowActionGroup {
  key: string
  label?: string
  items: RowActionItem[]
}

interface RowActionsMenuProps {
  groups: RowActionGroup[]
  label?: string
}

/* Categorized three-dot row action dropdown powered by shadcn DropdownMenu */
export function RowActionsMenu({ groups, label = 'Row actions' }: RowActionsMenuProps) {
  const navigate = useNavigate()
  const nonEmptyGroups = groups.filter((group) => group.items.length > 0)

  if (nonEmptyGroups.length === 0) {
    return <span className="text-xs text-muted-foreground">—</span>
  }

  return (
    <div className="inline-flex justify-end" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={label}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-muted data-popup-open:text-foreground"
        >
          <MoreHorizontal className="size-4.5" aria-hidden="true" />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-48">
          {nonEmptyGroups.map((group, groupIndex) => (
            <Fragment key={group.key}>
              {groupIndex > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {group.label && <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
                {group.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <DropdownMenuItem
                      key={item.key}
                      disabled={item.disabled}
                      variant={item.destructive ? 'destructive' : 'default'}
                      className={cn(
                        item.positive &&
                          'font-medium text-emerald-700 focus:bg-emerald-50 focus:text-emerald-800 [&_svg]:text-emerald-600',
                      )}
                      onClick={() => {
                        if (item.to) {
                          navigate(item.to)
                        } else {
                          item.onClick?.()
                        }
                      }}
                    >
                      {Icon && <Icon aria-hidden="true" />}
                      <span className="truncate">{item.label}</span>
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
