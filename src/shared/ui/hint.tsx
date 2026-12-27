import type { ReactNode, SyntheticEvent } from "react";
import { Info } from "lucide-react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { useTranslation, type TranslationArgs } from "@/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "@/shared/utils/utils";

/** One message, or several shown together in one circle; false entries are skipped. */
export type HintId = string | readonly (string | false | null | undefined)[];

type HintProps = {
  className?: string;
} & ({
  /** Message(s) from `kompress-app/locales/<lang>/hints.ftl`. */
  id: HintId;
  args?: TranslationArgs;
  children?: never;
} | { label: string; children: ReactNode });

function stopHost(event: SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/** The only place explanations appear: an info circle that shows its hint on hover. */
export function Hint(props: HintProps) {
  const { className } = props;
  const { t } = useTranslation();
  if ("label" in props) return (
    <Popover>
      <PopoverTrigger type="button" aria-label={props.label} className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}>
        <Info className="size-4" />
      </PopoverTrigger>
      <PopoverContent aria-label={props.label} collisionPadding={8}
        className="grid max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-1rem)] gap-2 overflow-auto text-sm">
        {props.children}
      </PopoverContent>
    </Popover>
  );
  const { id, args } = props;
  const ids = typeof id === "string" ? [id] : id.filter((one): one is string => !!one);
  if (!ids.length) return null;
  const text = ids.map(one => t(one, args)).join("\n\n");
  return (
    <TooltipPrimitive.Root delayDuration={0}>
      <TooltipPrimitive.Trigger asChild>
        <span
          role="img"
          aria-label={text}
          // Inside a label, summary, tab or trigger, pressing the circle must not act on its host.
          onPointerDown={stopHost}
          onMouseDown={stopHost}
          onClick={stopHost}
          className={cn("inline-flex size-4 shrink-0 cursor-help items-center justify-center align-middle text-muted-foreground", className)}
        >
          <Info className="size-3.5" />
        </span>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          sideOffset={4}
          collisionPadding={8}
          className="z-50 max-w-sm whitespace-pre-line rounded-md border bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-md"
        >
          {text}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
