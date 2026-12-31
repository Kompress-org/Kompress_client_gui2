import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";

/** What the template itself says about the printed data. The PDF below it stays usable. */
export function TemplateWarnings({ warnings }: { warnings: string[] }) {
  return <>{warnings.map(warning => <FeedbackAlert key={warning} tone="warning"><bdi>{warning}</bdi></FeedbackAlert>)}</>;
}
