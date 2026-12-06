import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/utils";

export function Toolbar({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex min-w-0 flex-wrap items-end gap-3", className)} {...props} />;
}

export function ToolbarField({ grow = false, className, ...props }: ComponentProps<"div"> & { grow?: boolean }) {
  return <div className={cn(
    "grid gap-1.5",
    grow ? "min-w-[min(100%,18rem)] flex-[1_1_18rem]" : "min-w-[min(100%,11rem)] flex-[0_0_auto]",
    className,
  )} {...props} />;
}

export function ToolbarGroup({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 items-center gap-2 max-sm:min-w-0 max-sm:shrink max-sm:flex-wrap", className)} {...props} />;
}
