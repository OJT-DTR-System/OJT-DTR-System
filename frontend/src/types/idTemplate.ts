import type { IdCardData } from '@/types/qr'

export type CardOrientation = 'portrait' | 'landscape'
export type HorizontalPosition = 'left' | 'center' | 'right'
export type LogoSource = 'default' | 'custom'
export type PrintPaperSize = 'a4' | 'letter'
export type TemplateFontFamily = 'Inter' | 'Arial' | 'Georgia' | 'Roboto' | 'System'

export interface IdTemplateDimensions {
  width_mm: number
  height_mm: number
  orientation: CardOrientation
  border_radius_mm: number
}

export interface IdTemplateColors {
  background: string
  header_bg: string
  header_text: string
  accent_primary: string
  accent_secondary: string
  text_primary: string
  text_secondary: string
  border: string
  footer_bg: string
  footer_text: string
}

export interface IdTemplateTypography {
  font_family: TemplateFontFamily
  header_title_pt: number
  header_subtitle_pt: number
  name_pt: number
  intern_code_pt: number
  details_pt: number
  footer_pt: number
}

export interface IdTemplateLogo {
  visible: boolean
  source: LogoSource
  custom_path?: string | null
  position: HorizontalPosition
  size_mm: number
}

export interface IdTemplateQr {
  size_mm: number
  position: HorizontalPosition
  offset_y_mm: number
}

export interface IdTemplateFields {
  show_intern_code: boolean
  show_school: boolean
  show_course: boolean
  show_footer: boolean
  header_title: string
  header_subtitle: string | null
  footer_text: string | null
}

export interface IdTemplatePrint {
  paper_size: PrintPaperSize
  show_cut_guides: boolean
  gap_mm: number
  margin_mm: number
}

export interface IdTemplateSettings {
  dimensions: IdTemplateDimensions
  colors: IdTemplateColors
  typography: IdTemplateTypography
  logo: IdTemplateLogo
  qr: IdTemplateQr
  fields: IdTemplateFields
  print: IdTemplatePrint
}

export interface IdTemplate {
  id: number
  name: string
  is_active: boolean
  settings: IdTemplateSettings
  custom_logo_url: string | null
  updated_by?: {
    id: number
    name: string
    email: string
  } | null
  created_at: string | null
  updated_at: string | null
}

export interface IdTemplatePreviewResponse {
  data: {
    template: IdTemplate
    sample_card: IdCardData
    cards: IdCardData[]
  }
}

export interface UpdateIdTemplatePayload {
  name: string
  reason?: string | null
  settings: IdTemplateSettings
}

/* Authoritative DSWD CR80 portrait defaults (Decision D7) mirrored from backend IdTemplateService */
export const DEFAULT_ID_TEMPLATE_SETTINGS: IdTemplateSettings = {
  dimensions: {
    width_mm: 54,
    height_mm: 86,
    orientation: 'portrait',
    border_radius_mm: 3,
  },
  colors: {
    background: '#FFFFFF',
    header_bg: '#172554',
    header_text: '#FFFFFF',
    accent_primary: '#003DA5',
    accent_secondary: '#CE1126',
    text_primary: '#172554',
    text_secondary: '#526075',
    border: '#DCE3EE',
    footer_bg: '#F8FAFC',
    footer_text: '#526075',
  },
  typography: {
    font_family: 'Inter',
    header_title_pt: 6.5,
    header_subtitle_pt: 5.5,
    name_pt: 8.0,
    intern_code_pt: 6.0,
    details_pt: 6.0,
    footer_pt: 5.5,
  },
  logo: {
    visible: true,
    source: 'default',
    custom_path: null,
    position: 'center',
    size_mm: 8,
  },
  qr: {
    size_mm: 26,
    position: 'center',
    offset_y_mm: 0,
  },
  fields: {
    show_intern_code: true,
    show_school: true,
    show_course: true,
    show_footer: true,
    header_title: 'DSWD OJT Intern ID',
    header_subtitle: '',
    footer_text: 'Active QR Pass',
  },
  print: {
    paper_size: 'a4',
    show_cut_guides: true,
    gap_mm: 6,
    margin_mm: 10,
  },
}

/* Standard physical card presets in millimeters */
export const ID_CARD_PRESETS: Array<{
  id: string
  label: string
  description: string
  width_mm: number
  height_mm: number
  orientation: CardOrientation
  qr_size_mm: number
}> = [
  {
    id: 'cr80-portrait',
    label: 'CR80 Portrait',
    description: '54 × 86 mm (Standard ID)',
    width_mm: 54,
    height_mm: 86,
    orientation: 'portrait',
    qr_size_mm: 26,
  },
  {
    id: 'cr80-landscape',
    label: 'CR80 Landscape',
    description: '86 × 54 mm (Horizontal)',
    width_mm: 86,
    height_mm: 54,
    orientation: 'landscape',
    qr_size_mm: 24,
  },
  {
    id: 'lanyard-badge',
    label: 'Lanyard Badge',
    description: '70 × 105 mm (Large)',
    width_mm: 70,
    height_mm: 105,
    orientation: 'portrait',
    qr_size_mm: 34,
  },
]

/* Physical sheet dimensions in millimeters for multi-card grid layout */
export const PAPER_DIMENSIONS_MM: Record<
  PrintPaperSize,
  { width: number; height: number; label: string }
> = {
  a4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  letter: { width: 216, height: 279, label: 'Letter (8.5 × 11 in)' },
}
