import { useState, type CSSProperties } from 'react'
import dswdLogo from '@/assets/dswd-ojt-dtr-horizontal-logo.svg'
import { QrCodeDisplay } from '@/components/common/QrCodeDisplay'
import { cn } from '@/lib/utils'
import {
  DEFAULT_ID_TEMPLATE_SETTINGS,
  type HorizontalPosition,
  type IdTemplateSettings,
  type TemplateFontFamily,
} from '@/types/idTemplate'
import type { IdCardData } from '@/types/qr'

const MM_TO_PX = 3.7795275591

const FONT_STACKS: Record<TemplateFontFamily, string> = {
  Inter: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  Arial: 'Arial, Helvetica, sans-serif',
  Georgia: 'Georgia, Cambria, serif',
  Roboto: 'Roboto, ui-sans-serif, system-ui, sans-serif',
  System: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
}

function alignClass(position: HorizontalPosition): string {
  if (position === 'left') return 'items-start text-left'
  if (position === 'right') return 'items-end text-right'
  return 'items-center text-center'
}

function justifyClass(position: HorizontalPosition): string {
  if (position === 'left') return 'justify-start'
  if (position === 'right') return 'justify-end'
  return 'justify-center'
}

interface InternIdCardPreviewProps {
  card: IdCardData
  template?: IdTemplateSettings
  customLogoUrl?: string | null
  printable?: boolean
  physicalSize?: boolean
  editable?: boolean
  onFieldChange?: (field: 'header_title' | 'footer_text', value: string) => void
  className?: string
}

/* Printable DSWD OJT Intern ID card driven by active IdTemplateSettings (supports portrait & landscape) */
export function InternIdCardPreview({
  card,
  template = DEFAULT_ID_TEMPLATE_SETTINGS,
  customLogoUrl = null,
  printable = false,
  physicalSize = false,
  editable = false,
  onFieldChange,
  className,
}: InternIdCardPreviewProps) {
  const [editingField, setEditingField] = useState<'header_title' | 'footer_text' | null>(null)
  const [draftValue, setDraftValue] = useState('')

  const activeToken = card.qr_code?.is_active ? card.qr_code.token : null
  const { dimensions, colors, typography, logo, qr, fields } = template

  const startInlineEdit = (field: 'header_title' | 'footer_text', currentValue: string) => {
    if (!editable || !onFieldChange) return
    setEditingField(field)
    setDraftValue(currentValue)
  }

  const commitInlineEdit = (field: 'header_title' | 'footer_text') => {
    if (!onFieldChange) return
    const next = draftValue.trim()
    // Keep header_title non-empty so required template validation never breaks.
    if (field === 'header_title' && !next) {
      setEditingField(null)
      return
    }
    onFieldChange(field, field === 'header_title' ? next : draftValue)
    setEditingField(null)
  }

  const isLandscape = dimensions.orientation === 'landscape'
  const logoSrc =
    logo.source === 'custom' && customLogoUrl ? customLogoUrl : dswdLogo

  // Convert physical QR size (mm) to CSS pixels, clamped so it never overflows the card width.
  const maxQrMm = Math.max(16, Math.min(dimensions.width_mm, dimensions.height_mm) - 14)
  const effectiveQrMm = Math.min(qr.size_mm, maxQrMm)
  const qrSizePx = Math.round(effectiveQrMm * MM_TO_PX)

  const cardStyle: CSSProperties = {
    width: physicalSize ? `${dimensions.width_mm}mm` : `${Math.round(dimensions.width_mm * MM_TO_PX)}px`,
    height: physicalSize ? `${dimensions.height_mm}mm` : `${Math.round(dimensions.height_mm * MM_TO_PX)}px`,
    borderRadius: `${dimensions.border_radius_mm}mm`,
    backgroundColor: colors.background,
    borderColor: colors.border,
    fontFamily: FONT_STACKS[typography.font_family] ?? FONT_STACKS.Inter,
  }

  return (
    <article
      id={printable ? 'printable-id-card' : undefined}
      aria-label={`DSWD OJT ID Card for ${card.full_name}`}
      style={cardStyle}
      className={cn(
        'flex shrink-0 flex-col overflow-hidden border shadow-surface select-none',
        className,
      )}
    >
      {/* Agency header band matching InternLanyardIdCard front face */}
      <div
        style={{
          backgroundColor: colors.header_bg,
          color: colors.header_text,
        }}
        className="shrink-0 px-3 py-2.5"
      >
        <div
          className={cn(
            'flex items-center gap-1.5',
            logo.position === 'center' && 'flex-col text-center',
            logo.position === 'right' && 'flex-row-reverse text-right',
          )}
        >
          {logo.visible && (
            <div
              style={{ height: `${logo.size_mm}mm` }}
              className="flex shrink-0 items-center justify-center rounded-md bg-white px-2 py-1 shadow-xs"
            >
              <img
                src={logoSrc}
                alt="DSWD Logo"
                className="h-full w-auto max-w-[30mm] object-contain"
              />
            </div>
          )}
          <div className={cn('min-w-0', logo.position !== 'center' && 'flex-1')}>
            {editable && editingField === 'header_title' ? (
              <input
                type="text"
                aria-label="Header Title"
                data-inline-editable="true"
                autoFocus
                maxLength={80}
                value={draftValue}
                onChange={(e) => {
                  setDraftValue(e.target.value)
                  onFieldChange?.('header_title', e.target.value)
                }}
                onBlur={() => commitInlineEdit('header_title')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitInlineEdit('header_title')
                  if (e.key === 'Escape') setEditingField(null)
                }}
                style={{ fontSize: `${typography.header_title_pt}pt`, lineHeight: 1.2 }}
                className={cn(
                  'w-full rounded bg-white/15 px-1 font-semibold tracking-wide text-current outline-none ring-1 ring-white/50',
                  logo.position === 'center' && 'text-center',
                  logo.position === 'right' && 'text-right',
                )}
              />
            ) : editable ? (
              <button
                type="button"
                data-inline-editable="true"
                title="Click to edit header title"
                aria-label="Edit Header Title"
                onClick={() => startInlineEdit('header_title', fields.header_title)}
                style={{ fontSize: `${typography.header_title_pt}pt`, lineHeight: 1.2 }}
                className="max-w-full cursor-text truncate rounded px-1 font-semibold tracking-wide transition-colors hover:bg-white/10 hover:ring-1 hover:ring-dashed hover:ring-white/40 focus:outline-none focus:ring-1 focus:ring-white/60"
              >
                {fields.header_title}
              </button>
            ) : (
              <p
                style={{ fontSize: `${typography.header_title_pt}pt`, lineHeight: 1.2 }}
                className="truncate font-semibold tracking-wide"
              >
                {fields.header_title}
              </p>
            )}
            {fields.header_subtitle && (
              <p
                style={{ fontSize: `${typography.header_subtitle_pt}pt`, lineHeight: 1.2 }}
                className="truncate opacity-85"
              >
                {fields.header_subtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Official DSWD tricolor accent bar */}
      <div className="flex h-[1mm] w-full shrink-0">
        <div className="flex-1" style={{ backgroundColor: colors.accent_primary }} />
        <div className="w-[17%]" style={{ backgroundColor: colors.accent_secondary }} />
        <div className="w-[9%] bg-[#FCD116]" />
      </div>

      {/* Card body: vertical stack in portrait matching InternLanyardIdCard, split columns in landscape */}
      <div
        className={cn(
          'flex min-h-0 flex-1 overflow-hidden px-3 py-2.5',
          isLandscape ? 'flex-row items-center gap-2.5' : 'flex-col justify-center gap-2.5',
          isLandscape && qr.position === 'right' && 'flex-row-reverse',
        )}
      >
        {/* QR code block */}
        <div
          style={{ transform: `translateY(${qr.offset_y_mm}mm)` }}
          className={cn(
            'flex shrink-0',
            isLandscape ? 'items-center justify-center' : justifyClass(qr.position),
          )}
        >
          <QrCodeDisplay
            value={activeToken}
            size={qrSizePx}
            label={`Attendance QR code for ${card.full_name}`}
            emptyMessage="QR revoked"
            className="rounded-lg border-[#DCE3EE] p-1.5 shadow-xs"
          />
        </div>

        {/* Intern identity block */}
        <div
          className={cn(
            'flex min-w-0 flex-col gap-0.5',
            isLandscape ? 'flex-1 items-start text-left' : cn('w-full', alignClass(qr.position)),
          )}
        >
          {/* Intern photo with initials fallback */}
          <div
            aria-label={`${card.full_name} photo`}
            style={{ borderColor: colors.border }}
            className="mb-1 flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-slate-100 text-xs font-semibold text-slate-600"
          >
            {card.photo_url ? (
              <img
                src={card.photo_url}
                alt={card.full_name}
                className="size-full object-cover"
              />
            ) : (
              card.full_name
                .trim()
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0])
                .join('')
                .toUpperCase() || '?'
            )}
          </div>
          {fields.show_intern_code && card.intern_code && (
            <p
              style={{
                fontSize: `${typography.intern_code_pt}pt`,
                color: colors.text_primary,
                borderColor: colors.border,
              }}
              className="mb-0.5 inline-block rounded-md border bg-slate-50 px-1.5 py-0.5 font-mono font-semibold tabular-nums leading-tight"
            >
              {card.intern_code}
            </p>
          )}
          <h2
            style={{
              fontSize: `${typography.name_pt}pt`,
              color: colors.text_primary,
              lineHeight: 1.2,
            }}
            className="w-full break-words font-semibold tracking-tight"
          >
            {card.full_name}
          </h2>
          {fields.show_school && (
            <p
              style={{
                fontSize: `${typography.details_pt}pt`,
                color: colors.text_secondary,
                lineHeight: 1.25,
              }}
              className="w-full break-words font-medium"
            >
              {card.school}
            </p>
          )}
          {fields.show_course && (
            <p
              style={{
                fontSize: `${Math.max(4.5, typography.details_pt - 0.5)}pt`,
                color: colors.text_secondary,
                lineHeight: 1.25,
              }}
              className="w-full break-words opacity-85"
            >
              {card.course}
            </p>
          )}
        </div>
      </div>

      {/* Optional card footer matching InternLanyardIdCard status strip */}
      {fields.show_footer && (fields.footer_text || editable) && (
        <div
          style={{
            backgroundColor: colors.footer_bg,
            color: colors.footer_text,
            borderColor: colors.border,
          }}
          className="flex shrink-0 items-center gap-1.5 border-t px-2.5 py-1.5"
        >
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              activeToken ? 'bg-emerald-500' : 'bg-amber-500',
            )}
          />
          {editable && editingField === 'footer_text' ? (
            <input
              type="text"
              aria-label="Footer Text"
              data-inline-editable="true"
              autoFocus
              maxLength={120}
              placeholder="Add footer text..."
              value={draftValue}
              onChange={(e) => {
                setDraftValue(e.target.value)
                onFieldChange?.('footer_text', e.target.value)
              }}
              onBlur={() => commitInlineEdit('footer_text')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitInlineEdit('footer_text')
                if (e.key === 'Escape') setEditingField(null)
              }}
              style={{ fontSize: `${typography.footer_pt}pt`, lineHeight: 1.2 }}
              className="min-w-0 flex-1 rounded bg-slate-200/70 px-1 font-medium text-current outline-none ring-1 ring-[#003DA5]/50"
            />
          ) : editable ? (
            <button
              type="button"
              data-inline-editable="true"
              title="Click to edit footer text"
              aria-label="Edit Footer Text"
              onClick={() => startInlineEdit('footer_text', fields.footer_text ?? '')}
              style={{ fontSize: `${typography.footer_pt}pt`, lineHeight: 1.2 }}
              className={cn(
                'min-w-0 flex-1 cursor-text truncate rounded px-1 text-left font-medium transition-colors hover:bg-slate-200/60 hover:ring-1 hover:ring-dashed hover:ring-slate-400/60 focus:outline-none focus:ring-1 focus:ring-[#003DA5]/50',
                !fields.footer_text && 'italic opacity-60',
              )}
            >
              {fields.footer_text || 'Add footer text...'}
            </button>
          ) : (
            <p
              style={{ fontSize: `${typography.footer_pt}pt`, lineHeight: 1.2 }}
              className="truncate font-medium"
            >
              {fields.footer_text}
            </p>
          )}
        </div>
      )}
    </article>
  )
}
