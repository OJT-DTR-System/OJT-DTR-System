import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  XCircle,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/* Modern top-right shadcn Sonner toaster with soft semantic status-tinted surfaces and crisp icon badges */
export function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="top-right"
      closeButton
      visibleToasts={4}
      duration={5000}
      offset={16}
      className="toaster group"
      icons={{
        success: (
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-3.5" />
          </span>
        ),
        info: (
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600">
            <Info className="size-3.5" />
          </span>
        ),
        warning: (
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <AlertTriangle className="size-3.5" />
          </span>
        ),
        error: (
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <XCircle className="size-3.5" />
          </span>
        ),
        loading: (
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
          </span>
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast !rounded-xl !border !px-3.5 !py-3 !shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)] !backdrop-blur-md ring-1 ring-black/[0.04] !gap-3",
          success:
            "!bg-emerald-50/95 !border-emerald-200/90 !text-emerald-950 [&_[data-description]]:!text-emerald-900/75",
          error:
            "!bg-rose-50/95 !border-rose-200/90 !text-rose-950 [&_[data-description]]:!text-rose-900/75",
          warning:
            "!bg-amber-50/95 !border-amber-200/90 !text-amber-950 [&_[data-description]]:!text-amber-900/75",
          info:
            "!bg-blue-50/95 !border-blue-200/90 !text-slate-950 [&_[data-description]]:!text-slate-700",
          icon: "!size-6 !m-0",
          title: "!text-[13px] !font-semibold !leading-snug",
          description: "!text-xs !leading-relaxed",
          actionButton:
            "!cursor-pointer !rounded-md !bg-foreground !px-2.5 !py-1 !text-[11px] !font-medium !text-background transition-opacity hover:opacity-90",
          cancelButton:
            "!cursor-pointer !rounded-md !bg-black/5 !px-2.5 !py-1 !text-[11px] !font-medium !text-foreground/80 hover:!bg-black/10",
          closeButton:
            "!cursor-pointer !border-black/10 !bg-white/90 !text-slate-500 transition-colors hover:!bg-white hover:!text-slate-900",
        },
      }}
      {...props}
    />
  );
}
