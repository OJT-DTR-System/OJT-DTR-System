import { type ReactElement, type ReactNode, useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

export interface TooltipProps {
  /** Short, clear label shown on hover and keyboard focus. */
  content: ReactNode
  /** Interactive trigger element (e.g. an icon-only button). */
  children: ReactElement
  /** Preferred side relative to the trigger. */
  side?: 'top' | 'bottom' | 'left' | 'right'
  /** Distance in pixels between trigger and tooltip. */
  sideOffset?: number
  /** Optional extra classes for the tooltip popup. */
  className?: string
  /** Optional classes for the trigger wrapper span. */
  wrapperClassName?: string
  /** Disable tooltip rendering when needed. */
  disabled?: boolean
}

/**
 * Reusable portal-based tooltip using Tailwind CSS.
 * Works with any interactive element (including Base UI triggers) on hover and keyboard focus.
 */
export function Tooltip({
  content,
  children,
  side = 'top',
  sideOffset = 6,
  className,
  wrapperClassName,
  disabled = false,
}: TooltipProps) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 })
  const triggerRef = useRef<HTMLSpanElement>(null)

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()

    switch (side) {
      case 'bottom':
        setCoords({ top: rect.bottom + sideOffset, left: rect.left + rect.width / 2 })
        break
      case 'left':
        setCoords({ top: rect.top + rect.height / 2, left: rect.left - sideOffset })
        break
      case 'right':
        setCoords({ top: rect.top + rect.height / 2, left: rect.right + sideOffset })
        break
      case 'top':
      default:
        setCoords({ top: rect.top - sideOffset, left: rect.left + rect.width / 2 })
        break
    }
  }, [side, sideOffset])

  const show = useCallback(() => {
    if (disabled || !content) return
    updatePosition()
    setOpen(true)
  }, [disabled, content, updatePosition])

  const hide = useCallback(() => {
    setOpen(false)
  }, [])

  if (disabled || !content) {
    return children
  }

  const transformClass =
    side === 'bottom'
      ? '-translate-x-1/2'
      : side === 'left'
        ? '-translate-x-full -translate-y-1/2'
        : side === 'right'
          ? '-translate-y-1/2'
          : '-translate-x-1/2 -translate-y-full'

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        className={cn('inline-flex shrink-0', wrapperClassName)}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className={cn(
              'pointer-events-none fixed z-[9999] select-none whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white shadow-md',
              transformClass,
              className,
            )}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  )
}
