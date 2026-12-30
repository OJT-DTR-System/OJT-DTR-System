import type { ToastVariant } from "@/components/ui/toast";
import type { AppNotification } from "@/lib/api/endpoints/notifications";
import type { UserRole } from "@/types/auth";

export type NotificationIconKind =
  | "registration"
  | "warning"
  | "correction"
  | "leave"
  | "attendance"
  | "qr"
  | "password"
  | "info";

export type NotificationStatusBadge =
  | "new"
  | "approved"
  | "rejected"
  | "warning"
  | "info";

export interface PresentedNotification {
  actor: string;
  actionPrefix: string;
  actionTarget: string;
  preview: string;
  toastTitle: string;
  toastDescription: string;
  route: string;
  iconKind: NotificationIconKind;
  statusBadge: NotificationStatusBadge;
  actionable: boolean;
  actionLabel?: string;
  toastVariant: ToastVariant;
}

const SESSION_LABELS: Record<string, string> = {
  morning_in: "Morning In",
  morning_out: "Morning Out",
  afternoon_in: "Afternoon In",
  afternoon_out: "Afternoon Out",
};

const LEAVE_LABELS: Record<string, string> = {
  sick_leave: "Sick Leave",
  school_activity: "School Activity",
};

/* Format snake_case scan session into a readable label */
function formatSession(scanType?: string): string {
  if (!scanType) return "";
  return SESSION_LABELS[scanType] ?? scanType.replace(/_/g, " ");
}

/* Format snake_case leave type into a readable label */
function formatLeaveType(leaveType?: string): string {
  if (!leaveType) return "Leave Request";
  return LEAVE_LABELS[leaveType] ?? leaveType.replace(/_/g, " ");
}

/* Map any backend notification payload into 3-tier UI copy, icon/badge styling, toast copy, and destination route */
export function presentNotification(
  item: AppNotification,
  role: UserRole,
): PresentedNotification {
  const { data } = item;

  switch (item.type) {
    case "new_registration": {
      const actor = data.intern_name ?? "New intern";
      const preview = [data.school, data.office_name]
        .filter(Boolean)
        .join(" · ");
      return {
        actor,
        actionPrefix: "Submitted",
        actionTarget: "Intern Registration",
        preview,
        toastTitle: "New intern registration",
        toastDescription: preview ? `${actor} — ${preview}` : actor,
        route: "/admin/registrations",
        iconKind: "registration",
        statusBadge: "new",
        actionable: true,
        actionLabel: "Review",
        toastVariant: "info",
      };
    }

    case "attendance_flagged": {
      const actor = data.intern_name ?? "Intern scan";
      const session = formatSession(data.scan_type) || "QR Scan";
      const preview = [data.reason, data.recorded_time]
        .filter(Boolean)
        .join(" · ");
      return {
        actor,
        actionPrefix: "Flagged scan on",
        actionTarget: session,
        preview,
        toastTitle: "Attendance flagged for review",
        toastDescription: [actor, preview].filter(Boolean).join(" — "),
        route: "/admin/attendance",
        iconKind: "warning",
        statusBadge: "warning",
        actionable: false,
        actionLabel: "View",
        toastVariant: "warning",
      };
    }

    case "correction_request_submitted": {
      const actor = data.intern_name ?? "Intern request";
      const target = [formatSession(data.scan_type) || "Attendance", data.work_date]
        .filter(Boolean)
        .join(" · ");
      const preview = [data.reference_number, data.reason]
        .filter(Boolean)
        .join(" — ");
      return {
        actor,
        actionPrefix: "Requested correction for",
        actionTarget: target,
        preview,
        toastTitle: "New correction request",
        toastDescription: [actor, target].filter(Boolean).join(" — "),
        route: "/admin/attendance?view=corrections",
        iconKind: "correction",
        statusBadge: "new",
        actionable: true,
        actionLabel: "Review",
        toastVariant: "info",
      };
    }

    case "leave_request_submitted": {
      const actor = data.intern_name ?? "Intern request";
      const target = [formatLeaveType(data.leave_type), data.leave_date]
        .filter(Boolean)
        .join(" · ");
      const preview = data.reason ?? "";
      return {
        actor,
        actionPrefix: "Submitted",
        actionTarget: target,
        preview,
        toastTitle: "New leave request",
        toastDescription: [actor, target].filter(Boolean).join(" — "),
        route: "/admin/attendance",
        iconKind: "leave",
        statusBadge: "new",
        actionable: true,
        actionLabel: "Review",
        toastVariant: "info",
      };
    }

    case "correction_request_reviewed": {
      const approved = data.decision === "approved";
      const target = [data.reference_number ?? "Correction", data.work_date]
        .filter(Boolean)
        .join(" · ");
      const preview =
        data.admin_notes ||
        formatSession(data.scan_type) ||
        "Check your Daily Time Record.";
      return {
        actor: "Correction Request",
        actionPrefix: approved ? "Approved" : "Rejected",
        actionTarget: target,
        preview,
        toastTitle: approved
          ? "Correction request approved"
          : "Correction request rejected",
        toastDescription: [target, preview].filter(Boolean).join(" — "),
        route: "/intern/dtr",
        iconKind: "correction",
        statusBadge: approved ? "approved" : "rejected",
        actionable: false,
        actionLabel: "View DTR",
        toastVariant: approved ? "success" : "warning",
      };
    }

    case "leave_request_reviewed": {
      const approved = data.decision === "approved";
      const target = [formatLeaveType(data.leave_type), data.leave_date]
        .filter(Boolean)
        .join(" · ");
      const preview =
        data.review_notes ||
        (approved ? "Marked as excused on your DTR." : "Review notes updated.");
      return {
        actor: "Leave Request",
        actionPrefix: approved ? "Approved" : "Rejected",
        actionTarget: target,
        preview,
        toastTitle: approved ? "Leave request approved" : "Leave request rejected",
        toastDescription: [target, preview].filter(Boolean).join(" — "),
        route: "/intern/dtr",
        iconKind: "leave",
        statusBadge: approved ? "approved" : "rejected",
        actionable: false,
        actionLabel: "View DTR",
        toastVariant: approved ? "success" : "warning",
      };
    }

    case "attendance_updated_by_admin": {
      const isVoided = data.action === "voided";
      const isManual = data.action === "manual_added";
      const target = [formatSession(data.scan_type) || "Scan", data.work_date]
        .filter(Boolean)
        .join(" · ");
      const preview = [data.recorded_time, data.reason]
        .filter(Boolean)
        .join(" — ");
      const toastTitle = isVoided
        ? "Attendance scan voided"
        : isManual
          ? "Manual attendance recorded"
          : "Attendance updated by admin";
      return {
        actor: "Attendance Update",
        actionPrefix: isVoided
          ? "Admin voided"
          : isManual
            ? "Admin recorded"
            : "Admin corrected",
        actionTarget: target,
        preview: preview || "Updated by administrator.",
        toastTitle,
        toastDescription: [target, data.recorded_time].filter(Boolean).join(" · "),
        route: "/intern/dtr",
        iconKind: "attendance",
        statusBadge: isVoided ? "warning" : "info",
        actionable: false,
        actionLabel: "View DTR",
        toastVariant: "info",
      };
    }

    case "qr_status_changed": {
      const isRevoked = data.action === "revoked";
      const preview =
        data.reason ?? "Open your profile to check your ID card.";
      return {
        actor: "QR ID Card",
        actionPrefix: isRevoked ? "Admin revoked your" : "Admin replaced your",
        actionTarget: "Active QR Code",
        preview,
        toastTitle: isRevoked ? "QR code revoked" : "QR code replaced",
        toastDescription: preview,
        route: "/intern/profile",
        iconKind: "qr",
        statusBadge: "warning",
        actionable: false,
        actionLabel: "View ID",
        toastVariant: "warning",
      };
    }

    case "password_reset_requested": {
      const actor = data.intern_name ?? "Intern";
      const preview = [data.intern_code, data.email, data.office_name]
        .filter(Boolean)
        .join(" · ");
      return {
        actor,
        actionPrefix: "Requested a",
        actionTarget: "Password Reset",
        preview,
        toastTitle: "Password reset requested",
        toastDescription: preview ? `${actor} — ${preview}` : actor,
        route: data.user_id ? `/admin/interns/${data.user_id}` : "/admin/interns",
        iconKind: "password",
        statusBadge: "warning",
        actionable: true,
        actionLabel: "Reset",
        toastVariant: "warning",
      };
    }

    default:
      return {
        actor: data.intern_name ?? "System",
        actionPrefix: "Sent a",
        actionTarget: "New Notification",
        preview: data.reason ?? "",
        toastTitle: "New notification",
        toastDescription: data.reason ?? "",
        route: role === "admin" ? "/admin" : "/intern",
        iconKind: "info",
        statusBadge: "info",
        actionable: false,
        toastVariant: "info",
      };
  }
}
