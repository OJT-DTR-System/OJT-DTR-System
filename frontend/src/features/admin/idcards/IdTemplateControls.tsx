import { ImagePlus, Trash2 } from 'lucide-react'
import { useRef, type ChangeEvent } from 'react'
import { cn } from '@/lib/utils'
import {
  type IdTemplateColors,
  type IdTemplateSettings,
  type IdTemplateTypography,
  type TemplateFontFamily,
} from '@/types/idTemplate'

interface IdTemplateControlsProps {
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

const COLOR_FIELDS: Array<{ key: keyof IdTemplateColors; label: string }> = [
  { key: 'header_bg', label: 'Backdrop & Ribbon' },
  { key: 'accent_primary', label: 'Primary Accent' },
  { key: 'accent_secondary', label: 'Secondary Accent' },
  { key: 'background', label: 'Card Surface' },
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

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/

function activeTextScaleId(namePt: number): 'compact' | 'standard' | 'large' {
  if (namePt <= 7.25) return 'compact'
  if (namePt >= 9.0) return 'large'
  return 'standard'
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003DA5] focus:outline-none'

const SELECT_CLASS =
  'w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#003DA5] focus:outline-none'

/* Streamlined single-panel controls for the fixed lanyard ID layout (name, logo, colors, typography) */
export function IdTemplateControls({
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

  const currentScale = activeTextScaleId(settings.typography.name_pt)

  return (
    <div className="flex flex-col space-y-4 py-3 text-slate-900">
      {/* Template name */}
      <div>
        <label
          htmlFor="template-name"
          className="mb-1 block text-xs font-semibold text-slate-800"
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

      {/* Agency logo controls */}
      <div className="space-y-2.5 border-t border-slate-200/90 pt-3.5">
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

      {/* Lanyard brand color swatches */}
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

      {/* Font family and 3-step text scale */}
      <div className="space-y-3 border-t border-slate-200/90 pt-3.5">
        <p className="text-xs font-semibold text-slate-800">Typography</p>

        <div>
          <label
            htmlFor="font-family"
            className="mb-1 block text-[11px] font-medium text-slate-600"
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
          <p className="mb-1.5 text-[11px] font-medium text-slate-600">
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
    </div>
  )
}
