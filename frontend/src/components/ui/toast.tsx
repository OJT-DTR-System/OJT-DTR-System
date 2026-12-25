import type { ReactNode } from "react";
import { toast as sonnerToast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ShowToastOptions {
  id?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  timeout?: number;
  actionLabel?: string;
  onAction?: () => void;
}

/* Imperative toast helper backed by shadcn Sonner for consistent top-right alerts across the app */
export const toast = {
  show: ({
    id,
    title,
    description,
    variant = "info",
    timeout = 5000,
    actionLabel,
    onAction,
  }: ShowToastOptions): string => {
    const options = {
      id,
      description,
      duration: timeout,
      action:
        actionLabel && onAction
          ? {
              label: actionLabel,
              onClick: onAction,
            }
          : undefined,
    };

    switch (variant) {
      case "success":
        return String(sonnerToast.success(title, options));
      case "warning":
        return String(sonnerToast.warning(title, options));
      case "error":
        return String(sonnerToast.error(title, options));
      default:
        return String(sonnerToast.info(title, options));
    }
  },

  info: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "info" }),

  success: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "success" }),

  warning: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "warning" }),

  error: (options: Omit<ShowToastOptions, "variant">): string =>
    toast.show({ ...options, variant: "error" }),

  dismiss: (id?: string): void => {
    sonnerToast.dismiss(id);
  },
};

/* Application-level provider that mounts the global top-right shadcn Sonner toaster */
export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}
