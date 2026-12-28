import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";

type RefreshButtonProps = {
  loading?: boolean;
  disabled?: boolean;
  blocked?: { reason: string; explain: () => void };
  title?: string;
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

export function RefreshButton({ loading = false, disabled = false, blocked, title, className, type = "button", form, onRefresh }: RefreshButtonProps) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const busy = loading || pending;

  return (
    <Button
      type={type}
      form={form}
      variant="outline"
      aria-busy={busy}
      disabled={disabled}
      aria-disabled={disabled || busy || !!blocked}
      title={blocked?.reason ?? title}
      className={cn("w-fit", className, blocked && "cursor-not-allowed opacity-50")}
      onClick={async (event) => {
        if (type === "submit") event.preventDefault();
        if (disabled) return;
        if (blocked) { blocked.explain(); return; }
        if (busy) return;
        setPending(true);
        try {
          await onRefresh();
        } finally {
          setPending(false);
        }
      }}
    >
      <RefreshIcon busy={busy} />
      {t("common-refresh")}
    </Button>
  );
}
