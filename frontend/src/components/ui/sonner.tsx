import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  XCircle,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/* Modern shadcn Sonner toaster positioned top-right with crisp neutral surface and Lucide semantic icons */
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
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
        ),
        info: <Info className="size-4 shrink-0 text-primary" />,
        warning: (
          <AlertTriangle className="size-4 shrink-0 text-amber-600" />
        ),
        error: <XCircle className="size-4 shrink-0 text-destructive" />,
        loading: (
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-xl border border-border/80 bg-popover px-4 py-3.5 text-popover-foreground shadow-[0_10px_30px_-8px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.04]",
          title: "text-[13px] font-semibold leading-snug text-foreground",
          description: "text-xs leading-relaxed text-muted-foreground",
          actionButton:
            "!cursor-pointer !rounded-lg !bg-foreground !px-2.5 !py-1.5 !text-xs !font-medium !text-background transition-opacity hover:opacity-90",
          cancelButton:
            "!cursor-pointer !rounded-lg !bg-muted !px-2.5 !py-1.5 !text-xs !font-medium !text-muted-foreground hover:!bg-muted/80",
          closeButton:
            "!cursor-pointer !border-border/80 !bg-popover !text-muted-foreground transition-colors hover:!bg-muted hover:!text-foreground",
        },
      }}
      {...props}
    />
  );
}
