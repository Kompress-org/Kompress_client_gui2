import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type RefreshButtonProps = {
  label: string;
  loading: boolean;
  disabled?: boolean;
  className?: string;
  onRefresh: () => void | Promise<void>;
};

export function RefreshButton({ label, loading, disabled = false, className, onRefresh }: RefreshButtonProps) {
  const [pending, setPending] = useState(false);
  const busy = loading || pending;

  return (
    <Button
      type="button"
      variant="outline"
      aria-busy={busy}
      disabled={disabled || busy}
      className={className}
      onClick={async () => {
        if (busy) return;
        setPending(true);
        try {
          await onRefresh();
        } finally {
          setPending(false);
        }
      }}
    >
      <RefreshCw aria-hidden className={cn("size-4", busy && "animate-spin")} />
      {label}
    </Button>
  );
}
