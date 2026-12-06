import { LoaderCircle } from "lucide-react";
import { cn } from "@/shared/utils/utils";

type LoadingStatusProps = {
  label: string;
  className?: string;
};

export function LoadingStatus({ label, className }: LoadingStatusProps) {
  return (
    <p role="status" className={cn("flex min-w-0 items-center gap-2 text-sm text-muted-foreground", className)}>
      <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
      {label}
    </p>
  );
}
