import { type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";

export function Advanced({ children }: { children: ReactNode }) {
  return <Collapsible className="min-w-0 border-t pt-2">
    <CollapsibleTrigger asChild>
      <Button type="button" variant="ghost" size="sm" className="group px-0 has-[>svg]:px-0">
        <ChevronRight className="group-data-[state=open]:rotate-90" />{tr("postman-advanced")}
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent forceMount className="grid min-w-0 gap-3 pt-2 data-[state=closed]:hidden">{children}</CollapsibleContent>
  </Collapsible>;
}
