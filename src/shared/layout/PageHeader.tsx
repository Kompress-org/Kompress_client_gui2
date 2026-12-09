import type { ReactNode } from "react";
import { useGuideHeader } from "@/app/guideContext";
import { Hint, type HintId } from "@/shared/ui/hint";
import type { TranslationArgs } from "@/i18n";
import { uiText } from "@/shared/utils/uiText";
import { cn } from "@/shared/utils/utils";

type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  /** A message from `hints.ftl`, shown from an info circle next to the title. */
  hint?: HintId;
  hintArgs?: TranslationArgs;
  descriptionClassName?: string;
  icon?: ReactNode;
  className?: string;
};

export function PageHeader({ title, description, hint, hintArgs, descriptionClassName, icon, className }: PageHeaderProps) {
  useGuideHeader(title);
  const titleClassName = icon || hint
    ? "flex items-center gap-2 text-2xl font-semibold tracking-tight max-sm:text-xl max-sm:break-words"
    : "text-2xl font-semibold tracking-tight max-sm:text-xl max-sm:break-words";

  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <h1 className={titleClassName}>
        {icon}
        {title}
        {hint && <Hint id={hint} args={hintArgs} />}
      </h1>
      {description && <p className={descriptionClassName ?? `${uiText.help} max-w-3xl leading-relaxed`}>{description}</p>}
    </div>
  );
}
