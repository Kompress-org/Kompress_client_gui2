import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type FeedbackTone = "info" | "success" | "warning" | "error";

type FeedbackAlertProps = {
  tone?: FeedbackTone;
  children: ReactNode;
  className?: string;
  descriptionClassName?: string;
  icon?: boolean;
  inline?: boolean;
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
  inline = false,
}: FeedbackAlertProps) {
  const Icon = feedbackIcons[tone];

  return (
    <Alert
      variant={tone === "error" ? "destructive" : "default"}
      className={cn(tone === "warning" && "border-warning/50 bg-warning-surface text-warning-surface-foreground", className)}
      inline={inline}
    >
      {icon && <Icon aria-hidden />}
      <AlertDescription className={cn("whitespace-pre-wrap", descriptionClassName)}>
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function ErrorAlert({ children, ...props }: Omit<FeedbackAlertProps, "tone">) {
  return <FeedbackAlert tone="error" {...props}>{children}</FeedbackAlert>;
}
