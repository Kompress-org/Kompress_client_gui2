import type { ReactNode } from "react";
import { uiText } from "@/lib/uiText";

type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  descriptionClassName?: string;
  icon?: ReactNode;
  className?: string;
};

export function PageHeader({ title, description, descriptionClassName, icon, className }: PageHeaderProps) {
  const titleClassName = icon
    ? "flex items-center gap-2 text-2xl font-semibold tracking-tight"
    : "text-2xl font-semibold tracking-tight";

  return (
    <div className={className ? `space-y-1.5 ${className}` : "space-y-1.5"}>
      <h1 className={titleClassName}>
        {icon}
        {title}
      </h1>
      {description && <p className={descriptionClassName ?? `${uiText.help} max-w-3xl leading-relaxed`}>{description}</p>}
    </div>
  );
}
