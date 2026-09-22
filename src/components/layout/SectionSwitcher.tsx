import type { ComponentType, ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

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
  children: ReactNode;
};

export function SectionSwitcher<T extends string>({
  value,
  sections,
  onSwitch,
  label,
  className,
  listClassName,
  children,
}: SectionSwitcherProps<T>) {
  const switchTo = (nextValue: string) => {
    const section = sections.find((candidate) => candidate.value === nextValue);
    if (!section || section.hidden || section.disabled || section.value === value) return;
    onSwitch(section.value);
  };

  return (
    <Tabs value={value} onValueChange={switchTo} className={className}>
      <TabsList
        aria-label={label}
        className={cn("flex w-full min-w-0 flex-nowrap justify-start overflow-x-auto", listClassName)}
      >
        {sections.map((section) => {
          if (section.hidden) return null;

          return (
            <TabsTrigger
              key={section.value}
              value={section.value}
              disabled={section.disabled}
              className={section.className}
            >
              {section.icon}
              {section.label}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {children}
    </Tabs>
  );
}
