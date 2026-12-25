import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { cn } from "@/shared/utils/utils";

type FeedbackTone = "info" | "success" | "warning" | "error";

type FeedbackAlertProps = {
  tone?: FeedbackTone;
  children: ReactNode;
  className?: string;
  descriptionClassName?: string;
  icon?: boolean;
};

const feedbackIcons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
} as const;

const feedbackColors: Record<FeedbackTone, string> = {
  info: "bg-info-surface text-info-surface-foreground border-s-(--info-marker) [&>svg]:text-(--info-marker)",
  success: "bg-success-surface text-success-surface-foreground border-s-(--success-marker) [&>svg]:text-(--success-marker)",
  warning: "bg-warning-surface text-warning-surface-foreground border-s-(--warning-marker) [&>svg]:text-(--warning-marker)",
  error: "bg-destructive-surface text-destructive-surface-foreground border-s-(--destructive-marker) [&>svg]:text-(--destructive-marker)",
};

export function FeedbackAlert({
  tone = "info",
  children,
  className,
  descriptionClassName,
  icon = true,
}: FeedbackAlertProps) {
  const Icon = feedbackIcons[tone];

  return (
    <Alert
      variant={tone === "error" ? "destructive" : "default"}
      className={cn("border-s-[3px]", feedbackColors[tone], className)}
    >
      {icon && <Icon aria-hidden />}
      <AlertDescription className={cn("min-w-0 whitespace-pre-wrap text-inherit [overflow-wrap:anywhere]", descriptionClassName)}>
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function ErrorAlert({ children, ...props }: Omit<FeedbackAlertProps, "tone">) {
  return <FeedbackAlert tone="error" {...props}>{children}</FeedbackAlert>;
}
