import type { ReactNode } from "react";
import { cn } from "@/shared/utils/utils";
import { uiText } from "@/shared/utils/uiText";

type PlaceholderProps = {
  children: ReactNode;
  bordered?: boolean;
  className?: string;
};

export function Placeholder({ children, bordered = false, className }: PlaceholderProps) {
  return (
    <div
      className={cn(
        uiText.help,
        bordered ? "rounded-md border border-dashed p-8" : "py-10",
        className,
      )}
    >
      {children}
    </div>
  );
}
