import { CalendarController } from '@fullcalendar/react'
import { EventCalendarNextIcon, EventCalendarPrevIcon } from '@/components/event-calendar-icons'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

export interface EventCalendarToolbarProps {
  className?: string
  controller: CalendarController
  availableViews: string[]
  addButton?: {
    isPrimary?: boolean
    text?: string
    hint?: string
    click?: (ev: MouseEvent) => void
  }
}

export function EventCalendarToolbar({
  className,
  controller,
  availableViews,
  addButton,
}: EventCalendarToolbarProps) {
  const buttons = controller.getButtonState()

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2', className)}>
      <div className="flex shrink-0 items-center gap-2">
        {addButton && (
          <Button
            type="button"
            size="sm"
            onClick={(ev) => addButton.click?.(ev.nativeEvent)}
            aria-label={addButton.hint}
            className={cn(
              'h-8 cursor-pointer px-3 text-xs font-medium disabled:cursor-not-allowed',
              addButton.isPrimary && 'bg-[#003DA5] text-white hover:bg-[#002D7A]',
            )}
          >
            {addButton.text}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          onClick={() => controller.today()}
          aria-label={buttons.today.hint}
          variant="outline"
          className="h-8 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
        >
          {buttons.today.text}
        </Button>
        <div className="flex items-center">
          <Button
            type="button"
            onClick={() => controller.prev()}
            disabled={buttons.prev.isDisabled}
            aria-label={buttons.prev.hint}
            variant="ghost"
            size="icon"
            className="h-8 w-8 cursor-pointer disabled:cursor-not-allowed"
          >
            <EventCalendarPrevIcon />
          </Button>
          <Button
            type="button"
            onClick={() => controller.next()}
            disabled={buttons.next.isDisabled}
            aria-label={buttons.next.hint}
            variant="ghost"
            size="icon"
            className="h-8 w-8 cursor-pointer disabled:cursor-not-allowed"
          >
            <EventCalendarNextIcon />
          </Button>
        </div>
        <div className="text-base font-semibold tracking-tight text-[#172554]">
          {controller.view?.title}
        </div>
      </div>
      <Tabs value={controller.view?.type ?? availableViews[0]}>
        <TabsList className="h-8 p-0.5">
          {availableViews.map((availableView) => (
            <TabsTrigger
              key={availableView}
              value={availableView}
              onClick={() => controller.changeView(availableView)}
              aria-label={buttons[availableView]?.hint}
              className="cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
            >
              {buttons[availableView]?.text}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  )
}
