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
      className={cn(tone === "warning" && "border-warning-text bg-warning-surface text-warning-surface-foreground", className)}
    >
      {icon && <Icon aria-hidden />}
      <AlertDescription className={cn("min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]", tone === "warning" && "text-warning-surface-foreground", descriptionClassName)}>
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function ErrorAlert({ children, ...props }: Omit<FeedbackAlertProps, "tone">) {
  return <FeedbackAlert tone="error" {...props}>{children}</FeedbackAlert>;
}
