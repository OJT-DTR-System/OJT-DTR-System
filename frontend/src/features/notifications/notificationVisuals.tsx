import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  ClipboardEdit,
  Clock,
  Info,
  KeyRound,
  Plus,
  QrCode,
  UserPlus,
  X,
} from "lucide-react";
import type {
  NotificationIconKind,
  NotificationStatusBadge,
} from "@/features/notifications/notificationPresenter";
import { formatManilaDateTime } from "@/lib/date/manila";

/* Format an ISO timestamp into a concise relative string, falling back to Manila date/time */
export function formatRelativeTime(isoTimestamp: string): string {
  const timestampMs = Date.parse(isoTimestamp);
  if (Number.isNaN(timestampMs)) return "";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSeconds < 60) return "Just now";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return formatManilaDateTime(isoTimestamp);
}

/* Resolve main circular icon styling for each notification category (replaces avatar) */
export function renderCategoryIcon(kind: NotificationIconKind) {
  switch (kind) {
    case "registration":
      return {
        wrap: "bg-indigo-50 text-indigo-600",
        icon: <UserPlus className="size-4" />,
      };
    case "warning":
      return {
        wrap: "bg-amber-50 text-amber-600",
        icon: <AlertTriangle className="size-4" />,
      };
    case "correction":
      return {
        wrap: "bg-blue-50 text-blue-600",
        icon: <ClipboardEdit className="size-4" />,
      };
    case "leave":
      return {
        wrap: "bg-sky-50 text-sky-600",
        icon: <CalendarClock className="size-4" />,
      };
    case "attendance":
      return {
        wrap: "bg-slate-100 text-slate-700",
        icon: <Clock className="size-4" />,
      };
    case "qr":
      return {
        wrap: "bg-amber-50 text-amber-700",
        icon: <QrCode className="size-4" />,
      };
    case "password":
      return {
        wrap: "bg-amber-50 text-amber-700",
        icon: <KeyRound className="size-4" />,
      };
    default:
      return {
        wrap: "bg-muted text-muted-foreground",
        icon: <Bell className="size-4" />,
      };
  }
}

/* Render the small circular status corner badge overlapping the bottom-right of the icon circle */
export function renderCornerBadge(status: NotificationStatusBadge) {
  switch (status) {
    case "approved":
      return {
        cls: "bg-emerald-500 text-white",
        icon: <Check className="size-2 stroke-[3]" />,
      };
    case "rejected":
      return {
        cls: "bg-rose-500 text-white",
        icon: <X className="size-2 stroke-[3]" />,
      };
    case "warning":
      return {
        cls: "bg-amber-500 text-white",
        icon: <AlertTriangle className="size-2 stroke-[2.5]" />,
      };
    case "new":
      return {
        cls: "bg-primary text-primary-foreground",
        icon: <Plus className="size-2 stroke-[3]" />,
      };
    default:
      return {
        cls: "bg-slate-500 text-white",
        icon: <Info className="size-2 stroke-[2.5]" />,
      };
  }
}
