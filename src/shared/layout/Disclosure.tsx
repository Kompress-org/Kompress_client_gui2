import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { cn } from "@/shared/utils/utils";

export function Disclosure(props: ComponentProps<typeof Collapsible>) {
  return <Collapsible {...props} />;
}

export function DisclosureTrigger({ children, className, ...props }: ComponentProps<typeof Button>) {
  return (
    <CollapsibleTrigger asChild>
      <Button type="button" variant="ghost" className={cn("group h-auto w-full justify-start whitespace-normal text-left", className)} {...props}>
        <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
        <span className="min-w-0 flex-1">{children}</span>
      </Button>
    </CollapsibleTrigger>
  );
}

export function DisclosureContent({ className, ...props }: ComponentProps<typeof CollapsibleContent>) {
  return <CollapsibleContent forceMount className={cn("pt-2 data-[state=closed]:hidden", className)} {...props} />;
}
