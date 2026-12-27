import type { ComponentProps, ReactNode } from "react";
import { extractGuideText, useGuideSections } from "@/app/guideContext";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { cn } from "@/shared/utils/utils";

export type SectionOption<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  className?: string;
  disabled?: boolean;
  hidden?: boolean;
};

type SectionSwitcherProps<T extends string> = {
  value: T;
  sections: readonly SectionOption<T>[];
  onSwitch: (value: T) => void;
  label: string;
  className?: string;
  listClassName?: string;
  variant?: ComponentProps<typeof TabsList>["variant"];
  /** Sits after the tabs, e.g. the chip listing hidden sections. */
  trailing?: ReactNode;
  children: ReactNode;
};

export function SectionSwitcher<T extends string>({
  value,
  sections,
  onSwitch,
  label,
  className,
  listClassName,
  variant,
  trailing,
  children,
}: SectionSwitcherProps<T>) {
  const switchTo = (nextValue: string) => {
    const section = sections.find((candidate) => candidate.value === nextValue);
    if (!section || section.hidden || section.disabled || section.value === value) return;
    onSwitch(section.value);
  };

  const visibleSections = sections.filter((section) => !section.hidden);
  useGuideSections(
    visibleSections.map((section) => ({
      id: section.value,
      label: extractGuideText(section.label) || section.value,
      active: section.value === value,
      availability: { state: "ready" },
    })),
  );

  const list = visibleSections.length > 1 && (
    <TabsList
      aria-label={label}
      variant={variant}
      className={cn("flex w-fit min-w-0 max-w-full flex-wrap justify-start gap-1 group-data-[orientation=horizontal]/tabs:h-auto group-data-[orientation=horizontal]/tabs:min-h-9", listClassName)}
    >
      {visibleSections.map((section) => (
        <TabsTrigger
          key={section.value}
          value={section.value}
          disabled={section.disabled}
          className={cn("h-auto min-h-7 whitespace-nowrap", section.className)}
        >
          {section.icon}
          {section.label}
        </TabsTrigger>
      ))}
    </TabsList>
  );

  return (
    <Tabs value={value} onValueChange={switchTo} className={cn("min-w-0", className)}>
      {trailing ? <div className="flex min-w-0 flex-wrap items-center gap-1">{list}{trailing}</div> : list}
      {children}
    </Tabs>
  );
}
