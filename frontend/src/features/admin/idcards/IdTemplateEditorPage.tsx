import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { InternIdCardPreview } from '@/components/common/InternIdCardPreview'
import { Button } from '@/components/ui/button'
import {
  IdTemplateControls,
  type EditorTab,
} from '@/features/admin/idcards/IdTemplateControls'
import { idTemplateApi } from '@/lib/api/endpoints/idTemplate'
import { internsApi } from '@/lib/api/endpoints/interns'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDateTime } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import {
  DEFAULT_ID_TEMPLATE_SETTINGS,
  type IdTemplateSettings,
} from '@/types/idTemplate'
import type { IdCardData } from '@/types/qr'

const FALLBACK_SAMPLE_CARD: IdCardData = {
  user_id: 0,
  intern_code: 'DSWD-2026-0001',
  full_name: 'Juan Dela Cruz',
  first_name: 'Juan',
  middle_name: null,
  last_name: 'Dela Cruz',
  school: 'Polytechnic University of the Philippines',
  course: 'BS Information Technology',
  account_status: 'active',
  qr_code: {
    id: 0,
    token: 'DSWD-OJT-PREVIEW-SAMPLE-TOKEN-00000000000000000000000000000000',
    is_active: true,
    issued_at: null,
    revoked_at: null,
    revoke_reason: null,
  },
}

const ZOOM_LEVELS = [1, 1.35, 1.65, 2]

/* Full-screen Admin ID Template Editor matching ScannerPage's deep-blue studio layout */
export function IdTemplateEditorPage() {
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<EditorTab>('layout')
  const [zoom, setZoom] = useState<number>(1.35)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; panX: number; panY: number } | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [draftSettings, setDraftSettings] = useState<IdTemplateSettings>(
    DEFAULT_ID_TEMPLATE_SETTINGS,
  )
  const [changeReason, setChangeReason] = useState('')
  const [isDirty, setIsDirty] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [previewInternId, setPreviewInternId] = useState<number | null>(null)

  const templateQuery = useQuery({
    queryKey: ['admin', 'id-template'],
    queryFn: () => idTemplateApi.get(),
  })

  const activeInternsQuery = useQuery({
    queryKey: ['admin', 'interns', 'active-for-id-preview'],
    queryFn: () =>
      internsApi.list({ account_status: 'active', per_page: 50 }),
  })

  const requestedPreviewIds = useMemo(
    () => (previewInternId ? [previewInternId] : []),
    [previewInternId],
  )

  const previewQuery = useQuery({
    queryKey: ['admin', 'id-template', 'preview', requestedPreviewIds],
    queryFn: () => idTemplateApi.preview(requestedPreviewIds),
  })

  // Hydrate local draft state from server when template loads and there are no unsaved edits.
  useEffect(() => {
    if (templateQuery.data && !isDirty) {
      setTemplateName(templateQuery.data.name)
      setDraftSettings(templateQuery.data.settings)
    }
  }, [templateQuery.data, isDirty])

  const saveMutation = useMutation({
    mutationFn: () =>
      idTemplateApi.update({
        name: templateName.trim(),
        reason: changeReason.trim() || null,
        settings: draftSettings,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'id-template'], updated)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'id-template'] })
      setTemplateName(updated.name)
      setDraftSettings(updated.settings)
      setChangeReason('')
      setIsDirty(false)
      setErrorMessage(null)
      setNotice('ID template saved and recorded in the audit log.')
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Failed to save ID template.',
      )
    },
  })

  const uploadLogoMutation = useMutation({
    mutationFn: (file: File) => idTemplateApi.uploadLogo(file),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'id-template'], updated)
      setDraftSettings((prev) => ({
        ...prev,
        logo: {
          ...prev.logo,
          visible: true,
          source: 'custom',
          custom_path: updated.settings.logo.custom_path,
        },
      }))
      setErrorMessage(null)
      setNotice('Custom logo uploaded and applied to the active template.')
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to upload logo. Use PNG, JPG, or SVG under 512 KB.',
      )
    },
  })

  const removeLogoMutation = useMutation({
    mutationFn: () => idTemplateApi.removeLogo(),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'id-template'], updated)
      setDraftSettings((prev) => ({
        ...prev,
        logo: {
          ...prev.logo,
          source: 'default',
          custom_path: null,
        },
      }))
      setErrorMessage(null)
      setNotice('Custom logo removed. Reverted to built-in DSWD branding.')
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Failed to remove custom logo.',
      )
    },
  })

  const resetMutation = useMutation({
    mutationFn: () => idTemplateApi.reset(),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'id-template'], updated)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'id-template'] })
      setTemplateName(updated.name)
      setDraftSettings(updated.settings)
      setChangeReason('')
      setIsDirty(false)
      setResetDialogOpen(false)
      setErrorMessage(null)
      setNotice('ID template reset to DSWD CR80 portrait defaults.')
    },
    onError: (err) => {
      setResetDialogOpen(false)
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Failed to reset ID template.',
      )
    },
  })

  const activeInterns = activeInternsQuery.data?.data ?? []
  const sampleCard = previewQuery.data?.sample_card ?? FALLBACK_SAMPLE_CARD
  const activeCard: IdCardData =
    previewInternId && previewQuery.data?.cards[0]
      ? previewQuery.data.cards[0]
      : sampleCard
  const customLogoUrl = templateQuery.data?.custom_logo_url ?? null

  const handleCanvasPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (target?.closest('[data-inline-editable="true"]')) return

    event.currentTarget.setPointerCapture(event.pointerId)
    dragOriginRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    }
    setIsDragging(true)
  }

  const handleCanvasPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin) return
    setPan({
      x: origin.panX + (event.clientX - origin.pointerX),
      y: origin.panY + (event.clientY - origin.pointerY),
    })
  }

  const handleCanvasPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragOriginRef.current = null
    setIsDragging(false)
  }

  const handleInlineFieldChange = (field: 'header_title' | 'footer_text', value: string) => {
    setDraftSettings((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [field]: value,
      },
    }))
    setIsDirty(true)
  }

  const handleSave = () => {
    const trimmedName = templateName.trim()
    if (trimmedName.length < 2) {
      setErrorMessage('Template name must be at least 2 characters.')
      return
    }
    if (!draftSettings.fields.header_title.trim()) {
      setErrorMessage('Header title is required.')
      return
    }
    const hexRe = /^#[0-9A-Fa-f]{6}$/
    const invalidColor = Object.entries(draftSettings.colors).find(
      ([, value]) => !hexRe.test(value),
    )
    if (invalidColor) {
      setErrorMessage(
        `Color "${invalidColor[0]}" must be a valid 6-digit hex code (e.g. #172554).`,
      )
      return
    }
    if (
      draftSettings.dimensions.width_mm < 40 ||
      draftSettings.dimensions.width_mm > 150 ||
      draftSettings.dimensions.height_mm < 40 ||
      draftSettings.dimensions.height_mm > 150
    ) {
      setErrorMessage('Card width and height must be between 40 mm and 150 mm.')
      return
    }
    setErrorMessage(null)
    saveMutation.mutate()
  }

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#071738] bg-[radial-gradient(rgba(155,181,223,0.16)_1px,transparent_1px)] bg-[size:20px_20px] text-white">
      {/* Open header floating directly on the full-page dot-grid canvas */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            to="/admin"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-white/25"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back</span>
          </Link>

          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-tight text-white">
              ID Template Editor
            </h1>
            {isDirty && (
              <span className="rounded-full border border-amber-400/30 bg-amber-400/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                Unsaved
              </span>
            )}
          </div>
        </div>

        {/* Center preview controls: intern picker + zoom */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Preview intern"
            value={previewInternId ?? ''}
            onChange={(e) =>
              setPreviewInternId(e.target.value ? Number(e.target.value) : null)
            }
            className="h-8 max-w-[230px] cursor-pointer truncate rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-white/25"
          >
            <option value="" className="bg-[#071738] text-white">
              Sample Intern (Juan Dela Cruz)
            </option>
            {activeInterns.map((intern) => (
              <option
                key={intern.id}
                value={intern.id}
                className="bg-[#071738] text-white"
              >
                {intern.name}
                {intern.intern_profile?.intern_code
                  ? ` (${intern.intern_profile.intern_code})`
                  : ''}
              </option>
            ))}
          </select>

          <div className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.06] p-0.5">
            {ZOOM_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={zoom === level}
                onClick={() => setZoom(level)}
                className={cn(
                  'h-full cursor-pointer rounded-md px-2 text-[11px] font-medium tabular-nums transition-colors',
                  zoom === level
                    ? 'bg-white text-[#071738]'
                    : 'text-[#9BB5DF] hover:text-white',
                )}
              >
                {Math.round(level * 100)}%
              </button>
            ))}
          </div>
        </div>

        {/* Right actions: Reset, Print Card, Save */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={resetMutation.isPending || templateQuery.isPending}
            onClick={() => setResetDialogOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-3 text-xs font-medium text-white transition-colors hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-white/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="size-3.5" />
            <span className="hidden sm:inline">Reset Defaults</span>
          </button>

          <button
            type="button"
            disabled={templateQuery.isPending || templateQuery.isError}
            onClick={() => window.print()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-3 text-xs font-medium text-white transition-colors hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-white/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Printer className="size-3.5" />
            <span>Print Card</span>
          </button>

          <button
            type="button"
            disabled={
              saveMutation.isPending ||
              templateQuery.isPending ||
              templateName.trim().length < 2
            }
            onClick={handleSave}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-[#071738] transition-colors hover:bg-[#E8F0FF] focus:outline-none focus:ring-2 focus:ring-white/30 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="size-3.5" />
            <span>{saveMutation.isPending ? 'Saving...' : 'Save Template'}</span>
          </button>
        </div>
      </header>

      {/* Inline status banners */}
      {(notice || errorMessage) && (
        <div className="shrink-0 space-y-2 px-4 pb-3 sm:px-6">
          {notice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-100"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-300" />
                {notice}
              </span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
                className="cursor-pointer rounded p-1 text-emerald-200 hover:bg-emerald-500/20"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-red-400/30 bg-red-500/15 px-4 py-2.5 text-xs text-red-100"
            >
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0 text-red-300" />
                {errorMessage}
              </span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss error"
                className="cursor-pointer rounded p-1 text-red-200 hover:bg-red-500/20"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main workspace: flat uncontainerized left inspector + open full-page dot-grid canvas */}
      {templateQuery.isPending ? (
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_1fr]">
          <div className="animate-pulse border-r border-white/10 bg-[#071738]/60" />
          <div className="animate-pulse" />
        </main>
      ) : templateQuery.isError ? (
        <main className="flex min-h-0 flex-1 items-center justify-center px-4 pb-6">
          <div className="max-w-md text-center">
            <AlertCircle className="mx-auto size-8 text-red-300" />
            <h2 className="mt-3 text-sm font-semibold text-white">
              Unable to load ID template
            </h2>
            <p className="mt-1 text-xs text-[#9BB5DF]">
              {templateQuery.error instanceof ApiError
                ? templateQuery.error.message
                : 'The active ID template could not be retrieved.'}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void templateQuery.refetch()}
              className="mt-4 cursor-pointer border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          </div>
        </main>
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_1fr]">
          {/* Left flat off-white inspector column flush to the edge */}
          <aside className="flex min-h-0 flex-col overflow-y-auto bg-[#F4F7FC] px-4 pb-4 pt-2 text-[#0F172A]">
            <IdTemplateControls
              activeTab={activeTab}
              onTabChange={setActiveTab}
              templateName={templateName}
              onTemplateNameChange={(name) => {
                setTemplateName(name)
                setIsDirty(true)
              }}
              settings={draftSettings}
              onSettingsChange={(next) => {
                setDraftSettings(next)
                setIsDirty(true)
              }}
              customLogoUrl={customLogoUrl}
              isUploadingLogo={uploadLogoMutation.isPending}
              isRemovingLogo={removeLogoMutation.isPending}
              onUploadLogo={(file) => uploadLogoMutation.mutate(file)}
              onRemoveLogo={() => removeLogoMutation.mutate()}
            />

            {/* Flat audit note section separated only by a hairline divider */}
            <div className="mt-auto border-t border-slate-200/90 pt-4">
              <label
                htmlFor="template-change-reason"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Change Note (optional, saved to Audit Log)
              </label>
              <input
                id="template-change-reason"
                type="text"
                maxLength={500}
                placeholder="e.g. Updated header color for Q4 batch IDs"
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003DA5] focus:outline-none"
              />
              {templateQuery.data?.updated_at && (
                <p className="mt-2.5 text-[11px] text-slate-500">
                  Last saved {formatManilaDateTime(templateQuery.data.updated_at)}
                  {templateQuery.data.updated_by
                    ? ` by ${templateQuery.data.updated_by.name}`
                    : ''}
                </p>
              )}
            </div>
          </aside>

          {/* Open, uncontainerized draggable live card stage on the full-page dot-grid canvas */}
          <section
            aria-label="Live ID Card Preview"
            className="relative flex min-h-[380px] flex-col items-center justify-center overflow-hidden p-8"
          >
            <div
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerEnd}
              onPointerCancel={handleCanvasPointerEnd}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
              className={cn(
                'print-zoom-wrapper origin-center touch-none select-none',
                isDragging
                  ? 'cursor-grabbing transition-none'
                  : 'cursor-grab transition-transform duration-150',
              )}
            >
              <InternIdCardPreview
                card={activeCard}
                template={draftSettings}
                customLogoUrl={customLogoUrl}
                printable
                physicalSize
                editable
                onFieldChange={handleInlineFieldChange}
              />
            </div>

            {/* Bottom floating physical dimension pill + recenter action */}
            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center">
              <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#071738]/85 px-3.5 py-1.5 text-xs font-medium text-[#CBD5E1] tabular-nums backdrop-blur-xs">
                <span>
                  {draftSettings.dimensions.width_mm} mm ×{' '}
                  {draftSettings.dimensions.height_mm} mm (
                  {draftSettings.dimensions.orientation})
                </span>
                {(pan.x !== 0 || pan.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => setPan({ x: 0, y: 0 })}
                    className="cursor-pointer rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-white/20"
                  >
                    Recenter
                  </button>
                )}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Confirm reset dialog */}
      <ConfirmDialog
        open={resetDialogOpen}
        title="Reset ID Template to Defaults?"
        description="This will restore DSWD CR80 portrait dimensions (54 × 86 mm), default colors, fonts, built-in DSWD logo, and remove any uploaded custom logo. The reset will be audit-logged."
        confirmLabel="Reset Template"
        variant="destructive"
        isPending={resetMutation.isPending}
        onConfirm={() => resetMutation.mutate()}
        onCancel={() => setResetDialogOpen(false)}
      />
    </div>
  )
}
