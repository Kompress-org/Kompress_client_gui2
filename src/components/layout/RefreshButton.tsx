import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type RefreshButtonProps = {
  label: string;
  loading: boolean;
  disabled?: boolean;
  className?: string;
  onRefresh: () => void | Promise<unknown>;
};

export function RefreshButton({ label, loading, disabled = false, className, onRefresh }: RefreshButtonProps) {
  const [pending, setPending] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const busyRef = useRef(false);
  const busy = loading || pending;

  useEffect(() => {
    busyRef.current = busy;
    if (busy) setSpinning(true);
  }, [busy]);

  return (
    <Button
      type="button"
      variant="outline"
      aria-busy={busy || spinning}
      disabled={disabled || busy || spinning}
      className={className}
      onClick={async () => {
        if (busy || spinning) return;
        setPending(true);
        setSpinning(true);
        try {
          await onRefresh();
        } finally {
          setPending(false);
        }
      }}
    >
      <RefreshCw
        aria-hidden
        className="size-4 refresh-icon-spin"
        style={{ animationPlayState: spinning ? "running" : "paused" }}
        onAnimationIteration={(event) => {
          if (!busyRef.current) {
            event.currentTarget.style.animationPlayState = "paused";
            setSpinning(false);
          }
        }}
      />
      {label}
    </Button>
  );
}
