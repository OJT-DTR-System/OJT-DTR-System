import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  CalendarClock,
  Clock,
  DatabaseBackup,
  Download,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/common/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { backupsApi } from '@/lib/api/endpoints/backups'
import { triggerBlobDownload } from '@/lib/api/endpoints/reports'
import { ApiError } from '@/lib/api/errors'
import { formatManilaDateTime } from '@/lib/date/manila'
import type { BackupItem } from '@/types/backup'

/* Format byte sizes into readable B / KB / MB strings */
function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

/* Convert 24-hour HH:MM schedule config into 12-hour display time (e.g., 17:15 -> 5:15 PM) */
function formatScheduleTime(value: string | undefined): string {
  if (!value) return '5:15 PM'
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return value
  const hours24 = Number(match[1])
  const minutes = match[2]
  if (hours24 < 0 || hours24 > 23) return value
  const period = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${minutes} ${period}`
}

export function BackupsPage() {
  const queryClient = useQueryClient()
  const [downloadingFilename, setDownloadingFilename] = useState<string | null>(null)

  const {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'backups'],
    queryFn: () => backupsApi.list(),
  })

  const createMutation = useMutation({
    mutationFn: () => backupsApi.create(),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'backups'] })
      toast.success(`Backup created: ${response.data.filename}`)
    },
    onError: (err) => {
      const message =
        err instanceof ApiError ? err.message : 'Unable to create database backup.'
      toast.error(message)
    },
  })

  /* Stream private ZIP archive from backend and trigger browser file download */
  const handleDownload = async (backup: BackupItem) => {
    setDownloadingFilename(backup.filename)
    try {
      const result = await backupsApi.download(backup.filename)
      triggerBlobDownload(result.blob, result.filename ?? backup.filename)
      toast.success(`Downloaded ${result.filename ?? backup.filename}`)
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to download backup archive.'
      toast.error(message)
    } finally {
      setDownloadingFilename(null)
    }
  }

  const backups = data?.data ?? []
  const meta = data?.meta
  const maxBackups = meta?.max_backups ?? 5
  const totalCount = meta?.total_count ?? backups.length
  const scheduleDisplay = formatScheduleTime(meta?.schedule_time)

  return (
    <div className="flex flex-col gap-3">
      {/* Compact page header aligned with Offices and Audit Log pages */}
      <div className="shrink-0">
        <PageHeader
          className="items-center pb-3"
          title="Database Backups"
          description={`Daily weekday local database backups (max ${maxBackups} archives).`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                disabled={isFetching || createMutation.isPending}
                className="h-8 cursor-pointer disabled:cursor-not-allowed"
              >
                <RefreshCw
                  className={`size-3.5 ${isFetching ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending}
                className="h-8 cursor-pointer disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-3.5" aria-hidden="true" />
                )}
                {createMutation.isPending ? 'Creating...' : 'Backup Now'}
              </Button>
            </div>
          }
        />
      </div>

      {/* Compact summary strip: retention count, latest backup timestamp, and daily schedule */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-surface">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Stored Backups
            </span>
            <HardDrive className="size-3.5 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1 text-base font-semibold tracking-tight text-foreground tabular-nums">
            {isLoading ? '—' : `${totalCount} / ${maxBackups}`}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Oldest auto-removed above {maxBackups}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-surface">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Last Backup
            </span>
            <Clock className="size-3.5 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1 truncate text-sm font-semibold text-foreground tabular-nums">
            {isLoading
              ? '—'
              : meta?.last_backup_at
                ? formatManilaDateTime(meta.last_backup_at)
                : 'No backups yet'}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {meta && meta.total_size_bytes > 0
              ? `Total stored: ${formatFileSize(meta.total_size_bytes)}`
              : 'Asia/Manila (UTC+8)'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-surface">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Daily Schedule
            </span>
            <CalendarClock className="size-3.5 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
            {scheduleDisplay} (Mon–Fri)
          </p>
          <p className="text-[11px] text-muted-foreground">
            {meta?.schedule_timezone ?? 'Asia/Manila'} · Local ZIP
          </p>
        </div>
      </div>

      {/* Stored backup archives table */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">
              Stored Backup Archives
            </h2>
            <p className="text-xs text-muted-foreground">
              Download any ZIP archive for offline USB or Google Drive storage.
            </p>
          </div>
          <Badge variant="outline" className="text-[11px] font-medium text-muted-foreground">
            storage/db-backups/
          </Badge>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        ) : isError ? (
          <div className="p-4">
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {error instanceof ApiError
                    ? error.message
                    : 'Failed to load stored database backups.'}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                className="h-7 cursor-pointer px-2.5 text-xs"
              >
                Retry
              </Button>
            </div>
          </div>
        ) : backups.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={DatabaseBackup}
              title="No database backups yet"
              description="Create your first backup now or wait for the next scheduled weekday backup."
              action={
                <Button
                  type="button"
                  size="sm"
                  onClick={() => createMutation.mutate()}
                  disabled={createMutation.isPending}
                  className="h-8 cursor-pointer disabled:cursor-not-allowed"
                >
                  {createMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-3.5" aria-hidden="true" />
                  )}
                  Create First Backup
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border/80 bg-muted/40 text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-2">Backup File</th>
                  <th className="px-4 py-2">Created (Asia/Manila)</th>
                  <th className="px-4 py-2">Source</th>
                  <th className="px-4 py-2">Size</th>
                  <th className="px-4 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {backups.map((backup) => {
                  const isDownloading = downloadingFilename === backup.filename
                  return (
                    <tr
                      key={backup.filename}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-4 py-2.5 font-mono text-xs font-medium text-foreground">
                        {backup.filename}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-foreground tabular-nums">
                        {formatManilaDateTime(backup.created_at_manila)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={backup.trigger === 'scheduled' ? 'secondary' : 'outline'}
                          className="text-[11px] font-medium"
                        >
                          {backup.trigger_label}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                        {formatFileSize(backup.size_bytes)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleDownload(backup)}
                          disabled={downloadingFilename !== null}
                          className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
                        >
                          {isDownloading ? (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Download className="size-3.5" aria-hidden="true" />
                          )}
                          {isDownloading ? 'Downloading...' : 'Download ZIP'}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
