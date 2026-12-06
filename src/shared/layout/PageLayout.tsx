import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/shared/utils/utils";

type PageLayoutProps = Omit<ComponentProps<"div">, "className" | "style">;

export function PageLayout(props: PageLayoutProps) {
  return <div {...props} data-slot="page-layout" className="mx-auto w-full min-w-0 max-w-full space-y-4" />;
}

export function PageHeaderRow(props: PageLayoutProps) {
  return <div {...props} data-slot="page-header-row" className="flex min-w-0 flex-wrap items-end justify-between gap-4" />;
}

export function PageViewport({ standalone = false, flush = false, children }: { standalone?: boolean; flush?: boolean; children: ReactNode }) {
  if (flush) {
    return (
      <main data-slot="page-viewport" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
        {children}
      </main>
    );
  }
  return (
    <main data-slot="page-viewport" className={cn("min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-background [scrollbar-gutter:stable]", standalone && "safe-area-inset h-dvh")}>
      <div className="mx-auto w-full min-w-0 max-w-none px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
        {children}
      </div>
    </main>
  );
}
