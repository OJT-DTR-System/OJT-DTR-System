import { AlertCircle } from "lucide-react";

type FieldErrorProps = {
  id?: string;
  message?: string | null;
};

/* Inline validation error message with leading alert icon */
export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;

  return (
    <p
      id={id}
      className="mt-1.5 flex items-start gap-1 text-xs font-medium text-destructive"
    >
      <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
