import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  Eye,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ApproveModal } from "./ApproveModal";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { RowActionsMenu } from "@/components/common/RowActionsMenu";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { internsApi } from "@/lib/api/endpoints/interns";
import { registrationsApi } from "@/lib/api/endpoints/registrations";
import { NOTIFICATIONS_QUERY_KEY } from "@/features/notifications/useNotifications";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type { AccountStatus, User } from "@/types/auth";

type StatusFilter = AccountStatus | "all";

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "active", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

function formatFullName(user: User): string {
  const profile = user.intern_profile;
  if (!profile) return user.name;
  const middle = profile.middle_name ? ` ${profile.middle_name}` : "";
  return `${profile.last_name}, ${profile.first_name}${middle}`;
}

function getInitials(user: User): string {
  const profile = user.intern_profile;
  if (profile) {
    return `${profile.first_name[0] ?? ""}${profile.last_name[0] ?? ""}`.toUpperCase();
  }
  const parts = user.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function RegistrationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<(string | number)[]>([]);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);

  const [approveTarget, setApproveTarget] = useState<User | null>(null);
  const [rejectTarget, setRejectTarget] = useState<User | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<User | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [detailTarget, setDetailTarget] = useState<User | null>(null);
  const [perPage, setPerPage] = useState(10);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryParams = {
    status: statusFilter === "all" ? undefined : statusFilter,
    page,
    per_page: perPage,
  };

  const registrationsQuery = useQuery({
    queryKey: ["admin", "registrations", queryParams],
    queryFn: () => registrationsApi.list(queryParams),
  });

  const approveMutation = useMutation({
    mutationFn: (userId: number) => registrationsApi.approve(userId),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "registrations"],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      void queryClient.invalidateQueries({
        queryKey: NOTIFICATIONS_QUERY_KEY,
      });
      const message = `Approved ${updated.name}${updated.intern_profile?.intern_code ? ` (${updated.intern_profile.intern_code})` : ""}.`;
      setNotice(message);
      toast.success({ title: "Registration approved", description: message });
      setApproveTarget(null);
      setActionError(null);
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to approve registration.";
      setActionError(message);
      toast.error({ title: "Approval failed", description: message });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: number; reason: string }) =>
      registrationsApi.reject(userId, reason),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "registrations"],
      });
      void queryClient.invalidateQueries({
        queryKey: NOTIFICATIONS_QUERY_KEY,
      });
      const message = `Rejected registration for ${updated.name}.`;
      setNotice(message);
      toast.success({ title: "Registration rejected", description: message });
      setRejectTarget(null);
      setRejectReason("");
      setActionError(null);
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to reject registration.";
      setActionError(message);
      toast.error({ title: "Rejection failed", description: message });
    },
  });

  /* Archive an approved intern account directly from the registrations table */
  const archiveMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: number; reason: string }) =>
      internsApi.updateStatus(userId, { account_status: "disabled", reason }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "registrations"],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      void queryClient.invalidateQueries({
        queryKey: NOTIFICATIONS_QUERY_KEY,
      });
      const message = `Archived ${updated.name}.`;
      setNotice(message);
      toast.success({ title: "Intern archived", description: message });
      setArchiveTarget(null);
      setArchiveReason("");
      setActionError(null);
    },
    onError: (err) => {
      const message =
        err instanceof ApiError ? err.message : "Failed to archive record.";
      setActionError(message);
      toast.error({ title: "Archive failed", description: message });
    },
  });

  const handleStatusChange = (nextStatus: StatusFilter) => {
    setStatusFilter(nextStatus);
    setSelectedIds([]);
    setPage(1);
  };

  /* Filter current registration page by quick search query */
  const filteredRegistrations = useMemo(() => {
    const items = registrationsQuery.data?.data ?? [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((row) =>
      [
        formatFullName(row),
        row.email,
        row.intern_profile?.school ?? "",
        row.intern_profile?.course ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [registrationsQuery.data?.data, searchQuery]);

  /* Sortable column definitions for the Registrations queue */
  const columns: DataTableColumn<User>[] = [
    {
      key: "applicant",
      header: "Applicant",
      headerClassName: "w-[26%]",
      sortable: true,
      sortValue: (row) => formatFullName(row),
      render: (row) => {
        const fullName = formatFullName(row);
        return (
          <div className="min-w-0">
            <p
              title={fullName}
              className="truncate text-xs font-medium text-foreground"
            >
              {fullName}
            </p>
            <p
              title={row.email}
              className="truncate text-[11px] text-muted-foreground"
            >
              {row.email}
            </p>
          </div>
        );
      },
    },
    {
      key: "school",
      header: "School & Course",
      headerClassName: "w-[28%]",
      sortable: true,
      sortValue: (row) => row.intern_profile?.school ?? "",
      render: (row) => {
        const school = row.intern_profile?.school ?? "—";
        const course = row.intern_profile?.course ?? "—";
        return (
          <div className="min-w-0">
            <p title={school} className="truncate text-xs text-foreground">
              {school}
            </p>
            <p
              title={course}
              className="truncate text-[11px] text-muted-foreground"
            >
              {course}
            </p>
          </div>
        );
      },
    },
    {
      key: "ojt",
      header: "Required Hours",
      headerClassName: "w-[16%]",
      sortable: true,
      sortValue: (row) => row.intern_profile?.required_hours ?? 0,
      render: (row) => (
        <div className="min-w-0 tabular-nums">
          <p className="truncate text-xs font-medium text-foreground">
            {row.intern_profile
              ? `${row.intern_profile.required_hours} hrs`
              : "—"}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            Start {formatManilaDate(row.intern_profile?.start_date)}
          </p>
        </div>
      ),
    },
    {
      key: "submitted",
      header: "Submitted",
      headerClassName: "w-[13%]",
      sortable: true,
      sortValue: (row) => row.created_at,
      className: "whitespace-nowrap text-xs tabular-nums text-muted-foreground",
      render: (row) => formatManilaDate(row.created_at),
    },
    {
      key: "status",
      header: "Status",
      headerClassName: "w-[17%]",
      align: "center",
      sortable: true,
      sortValue: (row) => row.account_status,
      render: (row) => (
        <div className="flex min-w-0 flex-col items-center gap-1">
          <StatusBadge status={row.account_status} />
          {row.account_status === "rejected" &&
            row.intern_profile?.rejection_reason && (
              <p
                title={row.intern_profile.rejection_reason}
                className="max-w-full truncate text-center text-[11px] text-muted-foreground"
              >
                {row.intern_profile.rejection_reason}
              </p>
            )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      headerClassName: "w-12",
      className: "w-12 whitespace-nowrap",
      render: (row) => {
        if (row.account_status === "pending") {
          return (
            <RowActionsMenu
              label={`Actions for ${formatFullName(row)}`}
              groups={[
                {
                  key: "review",
                  label: "Review",
                  items: [
                    {
                      key: "details",
                      label: "View details",
                      icon: Eye,
                      onClick: () => setDetailTarget(row),
                    },
                    {
                      key: "approve",
                      label: "Approve applicant",
                      icon: CheckCircle2,
                      positive: true,
                      onClick: () => {
                        setActionError(null);
                        setApproveTarget(row);
                      },
                    },
                  ],
                },
                {
                  key: "danger",
                  label: "Danger",
                  items: [
                    {
                      key: "reject",
                      label: "Reject",
                      icon: X,
                      destructive: true,
                      onClick: () => {
                        setActionError(null);
                        setRejectReason("");
                        setRejectTarget(row);
                      },
                    },
                  ],
                },
              ]}
            />
          );
        }

        if (
          row.account_status === "active" ||
          row.account_status === "disabled"
        ) {
          return (
            <RowActionsMenu
              label={`Actions for ${formatFullName(row)}`}
              groups={[
                {
                  key: "record",
                  label: "Record",
                  items: [
                    {
                      key: "details",
                      label: "View details",
                      icon: Eye,
                      to: `/admin/interns/${row.id}`,
                    },
                  ],
                },
                ...(row.account_status === "active"
                  ? [
                      {
                        key: "account",
                        label: "Account",
                        items: [
                          {
                            key: "archive",
                            label: "Archive",
                            icon: Archive,
                            destructive: true,
                            onClick: () => {
                              setActionError(null);
                              setArchiveReason("");
                              setArchiveTarget(row);
                            },
                          },
                        ],
                      },
                    ]
                  : []),
              ]}
            />
          );
        }

        return (
          <RowActionsMenu
            label={`Actions for ${formatFullName(row)}`}
            groups={[
              {
                key: "record",
                label: "Record",
                items: [
                  {
                    key: "details",
                    label: "View details",
                    icon: Eye,
                    onClick: () => setDetailTarget(row),
                  },
                ],
              },
            ]}
          />
        );
      },
    },
  ];

  const emptyMessage =
    statusFilter === "pending"
      ? {
          title: "No pending registrations",
          description: "New intern sign-ups will appear here for review.",
        }
      : {
          title: "No registrations found",
          description: "Try switching to another status tab.",
        };

  const totalRegistrations = registrationsQuery.data?.meta.total;
  const statusCountLabel =
    statusFilter === "active"
      ? "approved"
      : statusFilter === "all"
        ? "total"
        : statusFilter;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Registrations"
        description="Review intern account applications and manage approval decisions."
        actions={
          totalRegistrations !== undefined ? (
            <Badge
              variant="outline"
              className="h-7 gap-1.5 rounded-lg bg-card px-2.5 text-xs font-medium tabular-nums text-muted-foreground shadow-xs"
            >
              <ClipboardList
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              <span>
                {totalRegistrations} {statusCountLabel}
              </span>
            </Badge>
          ) : null
        }
      />

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-800"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Registrations queue powered by the global DataTable component */}
      <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
        <DataTable
          fillHeight
          columns={columns}
          data={filteredRegistrations}
          rowKey={(row) => row.id}
          tableClassName="table-fixed min-w-[800px]"
          isLoading={registrationsQuery.isPending}
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search applicants..."
          onResetFilters={() => setSearchQuery("")}
          selectable
          selectedKeys={selectedIds}
          onSelectionChange={setSelectedIds}
          toolbarActions={
            <div
              role="tablist"
              aria-label="Registration status filter"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/50 p-0.5"
            >
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleStatusChange(tab.value)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          }
          error={
            registrationsQuery.isError
              ? registrationsQuery.error instanceof ApiError
                ? registrationsQuery.error.message
                : "Could not load registrations."
              : null
          }
          onRetry={() => void registrationsQuery.refetch()}
          emptyTitle={
            searchQuery.trim() ? "No matching applicants" : emptyMessage.title
          }
          emptyDescription={
            searchQuery.trim()
              ? "Try clearing your search term."
              : emptyMessage.description
          }
          pagination={registrationsQuery.data?.meta}
          onPageChange={(nextPage) => {
            setSelectedIds([]);
            setPage(nextPage);
          }}
          perPage={perPage}
          onPerPageChange={(nextPerPage) => {
            setSelectedIds([]);
            setPerPage(nextPerPage);
            setPage(1);
          }}
        />
      </section>

      <ApproveModal
        open={approveTarget !== null}
        applicant={approveTarget}
        isPending={approveMutation.isPending}
        error={actionError}
        onCancel={() => {
          setApproveTarget(null);
          setActionError(null);
        }}
        onConfirm={() => {
          if (approveTarget) {
            approveMutation.mutate(approveTarget.id);
          }
        }}
      />

      <ConfirmDialog
        open={rejectTarget !== null}
        title="Reject registration"
        variant="destructive"
        description={
          rejectTarget ? (
            <>
              Reject the application of{" "}
              <span className="font-medium text-foreground">
                {rejectTarget.name}
              </span>
              ? They will not be able to sign in.
            </>
          ) : null
        }
        confirmLabel="Reject application"
        isPending={rejectMutation.isPending}
        error={actionError}
        reason={{
          label: "Reason for rejection",
          placeholder: "Explain why this registration is being rejected...",
          value: rejectReason,
          onChange: setRejectReason,
          required: true,
          minLength: 5,
        }}
        onCancel={() => {
          setRejectTarget(null);
          setRejectReason("");
          setActionError(null);
        }}
        onConfirm={() => {
          if (rejectTarget) {
            rejectMutation.mutate({
              userId: rejectTarget.id,
              reason: rejectReason.trim(),
            });
          }
        }}
      />

      {/* Archive confirmation dialog for approved intern records */}
      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive intern"
        variant="destructive"
        description={
          archiveTarget ? (
            <>
              Archive{" "}
              <span className="font-medium text-foreground">
                {formatFullName(archiveTarget)}
              </span>
              ? Their account will be disabled and they will no longer be able
              to sign in.
            </>
          ) : null
        }
        confirmLabel="Archive intern"
        isPending={archiveMutation.isPending}
        error={actionError}
        reason={{
          label: "Audit reason",
          placeholder: "Explain why this intern is being archived...",
          value: archiveReason,
          onChange: setArchiveReason,
          required: true,
          minLength: 5,
        }}
        onCancel={() => {
          setArchiveTarget(null);
          setArchiveReason("");
          setActionError(null);
        }}
        onConfirm={() => {
          if (archiveTarget) {
            archiveMutation.mutate({
              userId: archiveTarget.id,
              reason: archiveReason.trim(),
            });
          }
        }}
      />

      {/* Compact applicant details preview modal */}
      {detailTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Applicant details"
          onClick={() => setDetailTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-xl border border-border/80 bg-card shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <Avatar size="sm" className="ring-1 ring-border/70">
                  {detailTarget.intern_profile?.photo_url && (
                    <AvatarImage
                      src={detailTarget.intern_profile.photo_url}
                      alt={formatFullName(detailTarget)}
                    />
                  )}
                  <AvatarFallback className="bg-primary/8 text-[10px] font-semibold text-primary">
                    {getInitials(detailTarget)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {formatFullName(detailTarget)}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {detailTarget.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setDetailTarget(null)}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 px-4 py-3.5 text-xs">
              <div>
                <dt className="text-[11px] text-muted-foreground">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={detailTarget.account_status} />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Submitted</dt>
                <dd className="mt-1 font-medium tabular-nums text-foreground">
                  {formatManilaDate(detailTarget.created_at)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-muted-foreground">School</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {detailTarget.intern_profile?.school ?? "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-muted-foreground">Course</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {detailTarget.intern_profile?.course ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">
                  Required Hours
                </dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {detailTarget.intern_profile
                    ? `${detailTarget.intern_profile.required_hours} hrs`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">
                  Start Date
                </dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatManilaDate(detailTarget.intern_profile?.start_date)}
                </dd>
              </div>
              {detailTarget.intern_profile?.rejection_reason && (
                <div className="col-span-2 rounded-lg border border-rose-200/80 bg-rose-50/70 px-3 py-2">
                  <dt className="text-[11px] font-medium text-rose-800">
                    Rejection reason
                  </dt>
                  <dd className="mt-0.5 text-xs text-rose-900">
                    {detailTarget.intern_profile.rejection_reason}
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex items-center justify-end gap-2 border-t border-border/70 bg-muted/20 px-4 py-2.5">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setDetailTarget(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
