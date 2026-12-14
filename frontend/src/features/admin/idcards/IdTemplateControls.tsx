import { ImagePlus, LayoutTemplate, Palette, Trash2 } from 'lucide-react'
import { useRef, type ChangeEvent } from 'react'
import { cn } from '@/lib/utils'
import {
  ID_CARD_PRESETS,
  type HorizontalPosition,
  type IdTemplateColors,
  type IdTemplateSettings,
  type IdTemplateTypography,
  type TemplateFontFamily,
} from '@/types/idTemplate'

export type EditorTab = 'layout' | 'branding' | 'style'

interface IdTemplateControlsProps {
  activeTab: EditorTab
  onTabChange: (tab: EditorTab) => void
  templateName: string
  onTemplateNameChange: (name: string) => void
  settings: IdTemplateSettings
  onSettingsChange: (next: IdTemplateSettings) => void
  customLogoUrl: string | null
  isUploadingLogo: boolean
  isRemovingLogo: boolean
  onUploadLogo: (file: File) => void
  onRemoveLogo: () => void
}

const TABS: Array<{ id: EditorTab; label: string; icon: typeof LayoutTemplate }> = [
  { id: 'layout', label: 'Layout', icon: LayoutTemplate },
  { id: 'branding', label: 'Branding', icon: ImagePlus },
  { id: 'style', label: 'Style', icon: Palette },
]

const COLOR_FIELDS: Array<{ key: keyof IdTemplateColors; label: string }> = [
  { key: 'header_bg', label: 'Header' },
  { key: 'accent_primary', label: 'Accent' },
  { key: 'background', label: 'Background' },
  { key: 'text_primary', label: 'Text' },
]

const FONT_FAMILIES: TemplateFontFamily[] = [
  'Inter',
  'Arial',
  'Roboto',
  'Georgia',
  'System',
]

const TEXT_SCALES: Array<{
  id: 'compact' | 'standard' | 'large'
  label: string
  values: Omit<IdTemplateTypography, 'font_family'>
}> = [
  {
    id: 'compact',
    label: 'Compact',
    values: {
      header_title_pt: 6.0,
      header_subtitle_pt: 5.0,
      name_pt: 7.0,
      intern_code_pt: 5.5,
      details_pt: 5.5,
      footer_pt: 5.0,
    },
  },
  {
    id: 'standard',
    label: 'Standard',
    values: {
      header_title_pt: 6.5,
      header_subtitle_pt: 5.5,
      name_pt: 8.0,
      intern_code_pt: 6.0,
      details_pt: 6.0,
      footer_pt: 5.5,
    },
  },
  {
    id: 'large',
    label: 'Large',
    values: {
      header_title_pt: 7.5,
      header_subtitle_pt: 6.0,
      name_pt: 9.5,
      intern_code_pt: 7.0,
      details_pt: 7.0,
      footer_pt: 6.0,
    },
  },
]

const QR_ALIGNMENTS: Array<{ value: HorizontalPosition; label: string }> = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
]

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function activeTextScaleId(namePt: number): 'compact' | 'standard' | 'large' {
  if (namePt <= 7.25) return 'compact'
  if (namePt >= 9.0) return 'large'
  return 'standard'
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003DA5] focus:outline-none'

const SELECT_CLASS =
  'w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#003DA5] focus:outline-none'

/* Compact, essential-only inspector controls for ID card layout, branding, and style */
export function IdTemplateControls({
  activeTab,
  onTabChange,
  templateName,
  onTemplateNameChange,
  settings,
  onSettingsChange,
  customLogoUrl,
  isUploadingLogo,
  isRemovingLogo,
  onUploadLogo,
  onRemoveLogo,
}: IdTemplateControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      onUploadLogo(file)
    }
    event.target.value = ''
  }

  const updateDimensions = (patch: Partial<IdTemplateSettings['dimensions']>) => {
    const next = { ...settings.dimensions, ...patch }
    onSettingsChange({
      ...settings,
      dimensions: {
        ...next,
        orientation: next.width_mm > next.height_mm ? 'landscape' : 'portrait',
      },
    })
  }

  const updateColors = (patch: Partial<IdTemplateSettings['colors']>) => {
    onSettingsChange({
      ...settings,
      colors: { ...settings.colors, ...patch },
    })
  }

  const updateTypography = (patch: Partial<IdTemplateSettings['typography']>) => {
    onSettingsChange({
      ...settings,
      typography: { ...settings.typography, ...patch },
    })
  }

  const updateLogo = (patch: Partial<IdTemplateSettings['logo']>) => {
    onSettingsChange({
      ...settings,
      logo: { ...settings.logo, ...patch },
    })
  }

  const updateQr = (patch: Partial<IdTemplateSettings['qr']>) => {
    onSettingsChange({
      ...settings,
      qr: { ...settings.qr, ...patch },
    })
  }

  const updateFields = (patch: Partial<IdTemplateSettings['fields']>) => {
    onSettingsChange({
      ...settings,
      fields: { ...settings.fields, ...patch },
    })
  }

  const currentScale = activeTextScaleId(settings.typography.name_pt)

  return (
    <div className="flex flex-col text-slate-900">
      {/* Compact underline tab bar */}
      <div
        role="tablist"
        aria-label="ID template sections"
        className="grid grid-cols-3 border-b border-slate-200/90"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-1.5 border-b-2 px-2 py-2 text-xs font-medium transition-colors',
                isActive
                  ? 'border-[#003DA5] text-[#003DA5]'
                  : 'border-transparent text-slate-500 hover:text-slate-900',
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Active tab controls */}
      <div className="space-y-4 py-3.5">
        {activeTab === 'layout' && (
          <>
            <div>
              <label
                htmlFor="template-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Template Name
              </label>
              <input
                id="template-name"
                type="text"
                value={templateName}
                onChange={(e) => onTemplateNameChange(e.target.value)}
                maxLength={100}
                className={INPUT_CLASS}
              />
            </div>

            {/* Physical size presets + custom mm */}
            <div className="space-y-2.5 border-t border-slate-200/90 pt-3.5">
              <p className="text-xs font-semibold text-slate-800">Card Size</p>
              <div className="grid grid-cols-3 gap-1.5">
                {ID_CARD_PRESETS.map((preset) => {
                  const isSelected =
                    settings.dimensions.width_mm === preset.width_mm &&
                    settings.dimensions.height_mm === preset.height_mm &&
                    settings.dimensions.orientation === preset.orientation
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          dimensions: {
                            ...settings.dimensions,
                            width_mm: preset.width_mm,
                            height_mm: preset.height_mm,
                            orientation: preset.orientation,
                          },
                          qr: {
                            ...settings.qr,
                            size_mm: preset.qr_size_mm,
                          },
                        })
                      }
                      className={cn(
                        'cursor-pointer rounded-lg border px-2 py-2 text-left transition-colors',
                        isSelected
                          ? 'border-[#003DA5] bg-[#E8F0FF] text-[#003DA5]'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      <p className="truncate text-[11px] font-semibold">
                        {preset.label}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-slate-500">
                        {preset.width_mm} × {preset.height_mm} mm
                      </p>
                    </button>
                  )
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="card-width-mm"
                    className="mb-1 block text-[11px] font-medium text-slate-600"
                  >
                    Width (mm)
                  </label>
                  <input
                    id="card-width-mm"
                    type="number"
                    min={40}
                    max={150}
                    value={settings.dimensions.width_mm}
                    onChange={(e) => {
                      const parsed = Number(e.target.value)
                      if (Number.isFinite(parsed)) {
                        updateDimensions({ width_mm: parsed })
                      }
                    }}
                    onBlur={() =>
                      updateDimensions({
                        width_mm: clampNumber(settings.dimensions.width_mm, 40, 150, 54),
                      })
                    }
                    className={cn(INPUT_CLASS, 'tabular-nums')}
                  />
                </div>
                <div>
                  <label
                    htmlFor="card-height-mm"
                    className="mb-1 block text-[11px] font-medium text-slate-600"
                  >
                    Height (mm)
                  </label>
                  <input
                    id="card-height-mm"
                    type="number"
                    min={40}
                    max={150}
                    value={settings.dimensions.height_mm}
                    onChange={(e) => {
                      const parsed = Number(e.target.value)
                      if (Number.isFinite(parsed)) {
                        updateDimensions({ height_mm: parsed })
                      }
                    }}
                    onBlur={() =>
                      updateDimensions({
                        height_mm: clampNumber(settings.dimensions.height_mm, 40, 150, 86),
                      })
                    }
                    className={cn(INPUT_CLASS, 'tabular-nums')}
                  />
                </div>
              </div>
            </div>

            {/* QR code size and alignment */}
            <div className="space-y-2.5 border-t border-slate-200/90 pt-3.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="qr-size-mm"
                  className="text-xs font-semibold text-slate-800"
                >
                  QR Size
                </label>
                <span className="text-[11px] font-medium tabular-nums text-slate-500">
                  {settings.qr.size_mm} mm
                </span>
              </div>
              <input
                id="qr-size-mm"
                type="range"
                min={16}
                max={50}
                value={settings.qr.size_mm}
                onChange={(e) => updateQr({ size_mm: Number(e.target.value) })}
                className="w-full cursor-pointer accent-[#003DA5]"
              />

              <div>
                <p className="mb-1.5 text-[11px] font-medium text-slate-600">
                  QR Alignment
                </p>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
                  {QR_ALIGNMENTS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={settings.qr.position === opt.value}
                      onClick={() => updateQr({ position: opt.value })}
                      className={cn(
                        'cursor-pointer rounded-md py-1 text-[11px] font-medium transition-colors',
                        settings.qr.position === opt.value
                          ? 'bg-[#003DA5] text-white'
                          : 'text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'branding' && (
          <>
            {/* Logo controls */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">Agency Logo</p>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={settings.logo.visible}
                    onChange={(e) => updateLogo({ visible: e.target.checked })}
                    className="size-3.5 cursor-pointer rounded accent-[#003DA5]"
                  />
                  Show
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Upload custom logo file"
                />
                <button
                  type="button"
                  disabled={isUploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ImagePlus className="size-3.5" />
                  {isUploadingLogo ? 'Uploading...' : 'Upload Logo'}
                </button>

                {customLogoUrl && (
                  <>
                    <button
                      type="button"
                      aria-pressed={settings.logo.source === 'default'}
                      onClick={() => updateLogo({ source: 'default' })}
                      className={cn(
                        'inline-flex h-7 cursor-pointer items-center rounded-lg border px-2 text-[11px] font-medium transition-colors',
                        settings.logo.source === 'default'
                          ? 'border-[#003DA5] bg-[#003DA5] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                      )}
                    >
                      Built-in
                    </button>
                    <button
                      type="button"
                      aria-pressed={settings.logo.source === 'custom'}
                      onClick={() => updateLogo({ source: 'custom' })}
                      className={cn(
                        'inline-flex h-7 cursor-pointer items-center rounded-lg border px-2 text-[11px] font-medium transition-colors',
                        settings.logo.source === 'custom'
                          ? 'border-[#003DA5] bg-[#003DA5] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                      )}
                    >
                      Custom
                    </button>
                    <button
                      type="button"
                      disabled={isRemovingLogo}
                      onClick={onRemoveLogo}
                      aria-label="Remove custom logo"
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 text-[11px] font-medium text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="size-3" />
                      {isRemovingLogo ? '...' : 'Remove'}
                    </button>
                  </>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="logo-size-mm"
                    className="text-[11px] font-medium text-slate-600"
                  >
                    Logo Height
                  </label>
                  <span className="text-[11px] tabular-nums text-slate-500">
                    {settings.logo.size_mm} mm
                  </span>
                </div>
                <input
                  id="logo-size-mm"
                  type="range"
                  min={6}
                  max={20}
                  value={settings.logo.size_mm}
                  onChange={(e) => updateLogo({ size_mm: Number(e.target.value) })}
                  className="w-full cursor-pointer accent-[#003DA5]"
                />
              </div>
            </div>

            {/* Visible fields */}
            <div className="space-y-2 border-t border-slate-200/90 pt-3.5">
              <p className="text-xs font-semibold text-slate-800">Visible Fields</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { key: 'show_intern_code' as const, label: 'Intern ID' },
                  { key: 'show_school' as const, label: 'School' },
                  { key: 'show_course' as const, label: 'Course' },
                  { key: 'show_footer' as const, label: 'Footer' },
                ].map((field) => (
                  <label
                    key={field.key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={settings.fields[field.key]}
                      onChange={(e) =>
                        updateFields({ [field.key]: e.target.checked })
                      }
                      className="size-3.5 cursor-pointer rounded accent-[#003DA5]"
                    />
                    {field.label}
                  </label>
                ))}
              </div>
              <p className="pt-1 text-[11px] text-slate-500">
                Click the header or footer text on the ID preview to edit directly.
              </p>
            </div>
          </>
        )}

        {activeTab === 'style' && (
          <>
            {/* Font family and simple 3-step text scale */}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="font-family"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Font Family
                </label>
                <select
                  id="font-family"
                  value={settings.typography.font_family}
                  onChange={(e) =>
                    updateTypography({
                      font_family: e.target.value as TemplateFontFamily,
                    })
                  }
                  className={SELECT_CLASS}
                >
                  {FONT_FAMILIES.map((family) => (
                    <option key={family} value={family}>
                      {family}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700">
                  Text Size
                </p>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
                  {TEXT_SCALES.map((scale) => (
                    <button
                      key={scale.id}
                      type="button"
                      aria-pressed={currentScale === scale.id}
                      onClick={() => updateTypography(scale.values)}
                      className={cn(
                        'cursor-pointer rounded-md py-1 text-xs font-medium transition-colors',
                        currentScale === scale.id
                          ? 'bg-[#003DA5] text-white'
                          : 'text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {scale.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4 essential brand color swatches */}
            <div className="space-y-2.5 border-t border-slate-200/90 pt-3.5">
              <p className="text-xs font-semibold text-slate-800">Card Colors</p>
              <div className="grid grid-cols-2 gap-2">
                {COLOR_FIELDS.map((item) => (
                  <label
                    key={item.key}
                    htmlFor={`color-${item.key}`}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 transition-colors hover:bg-slate-50"
                  >
                    <input
                      id={`color-${item.key}`}
                      type="color"
                      value={
                        HEX_COLOR_RE.test(settings.colors[item.key])
                          ? settings.colors[item.key]
                          : '#000000'
                      }
                      onChange={(e) =>
                        updateColors({
                          [item.key]: e.target.value.toUpperCase(),
                        })
                      }
                      className="size-6 shrink-0 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-800">
                        {item.label}
                      </span>
                      <span className="block font-mono text-[10px] uppercase text-slate-500">
                        {settings.colors[item.key]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
