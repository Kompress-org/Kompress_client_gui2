import type { ComponentProps } from "react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";

export function SelectionRow({ selected, className, ...props }: ComponentProps<typeof Button> & { selected: boolean }) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-current={selected ? "true" : undefined}
      data-active={selected}
      className={cn("h-auto w-full justify-start whitespace-normal rounded-none px-3 py-2 text-left data-[active=true]:bg-accent data-[active=true]:text-accent-foreground", className)}
      {...props}
    />
  );
}
