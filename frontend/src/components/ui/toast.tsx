import { Toast } from "@base-ui/react/toast";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  X,
  XCircle,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ToastData {
  variant?: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ShowToastOptions {
  id?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  timeout?: number;
  actionLabel?: string;
  onAction?: () => void;
}

/* Shared Base UI toast manager so any hook or component can dispatch toasts */
export const toastManager = Toast.createToastManager<ToastData>();

/* Imperative toast helper for clean, consistent alerts across the app */
export const toast = {
  show: ({
    id,
    title,
    description,
    variant = "info",
    timeout = 6000,
    actionLabel,
    onAction,
  }: ShowToastOptions): string =>
    toastManager.add({
      id,
      title,
      description,
      type: variant,
      timeout,
      data: { variant, actionLabel, onAction },
    }),

  info: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "info" }),

  success: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "success" }),

  warning: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "warning" }),

  error: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "error" }),

  dismiss: (id?: string): void => {
    toastManager.close(id);
  },
};

const VARIANT_STYLES: Record<
  ToastVariant,
  { accent: string; iconWrap: string; Icon: typeof Bell }
> = {
  info: {
    accent: "border-l-primary",
    iconWrap: "bg-primary/10 text-primary",
    Icon: Bell,
  },
  success: {
    accent: "border-l-emerald-600",
    iconWrap: "bg-emerald-50 text-emerald-700",
    Icon: CheckCircle2,
  },
  warning: {
    accent: "border-l-amber-500",
    iconWrap: "bg-amber-50 text-amber-700",
    Icon: AlertTriangle,
  },
  error: {
    accent: "border-l-destructive",
    iconWrap: "bg-destructive/10 text-destructive",
    Icon: XCircle,
  },
};

/* Renders active toast cards stacked in the bottom-right corner */
function ToastList() {
  const { toasts, close } = Toast.useToastManager<ToastData>();

  return (
    <Toast.Portal>
      <Toast.Viewport
        aria-label="Notifications"
        className="fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 outline-none sm:right-6 sm:bottom-6"
      >
        {toasts.map((item) => {
          const variant: ToastVariant = item.data?.variant ?? "info";
          const { accent, iconWrap, Icon } = VARIANT_STYLES[variant];
          const actionLabel = item.data?.actionLabel;
          const onAction = item.data?.onAction;

          return (
            <Toast.Root
              key={item.id}
              toast={item}
              className={cn(
                "group relative flex items-start gap-3 rounded-lg border border-border border-l-4 bg-card p-3.5 text-card-foreground shadow-lg ring-1 ring-black/5",
                "transition-[opacity,transform] duration-200 ease-out",
                "data-[starting-style]:translate-y-2 data-[starting-style]:opacity-0",
                "data-[ending-style]:translate-x-4 data-[ending-style]:opacity-0",
                "motion-reduce:transition-none",
                accent,
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md",
                  iconWrap,
                )}
              >
                <Icon className="size-4" />
              </span>

              <Toast.Content className="min-w-0 flex-1">
                {item.title && (
                  <Toast.Title className="text-sm font-semibold leading-snug text-foreground">
                    {item.title}
                  </Toast.Title>
                )}
                {item.description && (
                  <Toast.Description className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </Toast.Description>
                )}
                {actionLabel && onAction && (
                  <div className="mt-2">
                    <Toast.Action
                      type="button"
                      onClick={() => {
                        onAction();
                        close(item.id);
                      }}
                      className="inline-flex cursor-pointer items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {actionLabel}
                    </Toast.Action>
                  </div>
                )}
              </Toast.Content>

              <Toast.Close
                aria-label="Dismiss notification"
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" />
              </Toast.Close>
            </Toast.Root>
          );
        })}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

/* Application-level provider that mounts the global toast viewport */
export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={toastManager} timeout={6000} limit={3}>
      {children}
      <ToastList />
    </Toast.Provider>
  );
}
