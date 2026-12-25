import type { CSSProperties } from "react";

export function ThemeSample({ colors }: { colors: CSSProperties }) {
  return (
    <span aria-hidden="true" style={colors} className="flex h-16 w-full overflow-hidden rounded-md border bg-background">
      <span className="flex w-1/4 flex-col justify-center gap-2 border-r border-sidebar-border bg-sidebar px-1.5">
        <span className="mx-1.5 h-1 w-1/2 rounded-full bg-sidebar-muted-foreground" />
        <span className="flex h-4 items-center rounded-sm border-s-2 border-s-(--sidebar-marker) bg-sidebar-primary px-1">
          <span className="h-1 w-3/4 rounded-full bg-sidebar-primary-foreground" />
        </span>
        <span className="mx-1.5 h-1 w-2/3 rounded-full bg-sidebar-muted-foreground" />
      </span>
      <span className="flex flex-1 flex-col justify-center gap-2 px-3">
        <span className="flex items-center justify-between">
          <span className="h-1.5 w-1/3 rounded-full bg-foreground" />
          <span className="flex h-4 w-1/4 items-center justify-center rounded-sm bg-primary">
            <span className="h-1 w-1/2 rounded-full bg-primary-foreground" />
          </span>
        </span>
        <span className="flex h-5 items-center gap-1.5 rounded-sm border bg-card px-2">
          <span className="h-1 w-2/5 rounded-full bg-card-foreground" />
          <span className="ms-auto size-2 rounded-full bg-success-text" />
          <span className="size-2 rounded-full bg-warning-text" />
          <span className="size-2 rounded-full bg-destructive-text" />
        </span>
      </span>
    </span>
  );
}
