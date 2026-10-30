import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type RefreshButtonProps = {
  label: string;
  loading: boolean;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
  form?: string;
  onRefresh: () => void | Promise<unknown>;
};

export function RefreshIcon({ busy }: { busy: boolean }) {
  const [spinning, setSpinning] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    busyRef.current = busy;
    if (busy) setSpinning(true);
  }, [busy]);

  return (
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
  );
}

export function RefreshButton({ label, loading, disabled = false, className, type = "button", form, onRefresh }: RefreshButtonProps) {
  const [pending, setPending] = useState(false);
  const busy = loading || pending;

  return (
    <Button
      type={type}
      form={form}
      variant="outline"
      aria-busy={busy}
      disabled={disabled}
      aria-disabled={disabled || busy}
      className={className}
      onClick={async (event) => {
        if (type === "submit") event.preventDefault();
        if (disabled || busy) return;
        setPending(true);
        try {
          await onRefresh();
        } finally {
          setPending(false);
        }
      }}
    >
      <RefreshIcon busy={busy} />
      {label}
    </Button>
  );
}
