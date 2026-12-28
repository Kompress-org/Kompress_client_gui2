import { translate as tr } from "@/i18n";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { connectionsApi, type Connection, type Registry } from "./api";
import { connectionRemovalReview } from "./sshCredentialReview";
import { useConnection } from "./store";

type Props = {
  target: Connection | null;
  registry: Registry | null;
  busy: boolean;
  disabled: boolean;
  error: string;
  close: () => void;
  run: (work: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};

export function ConnectionRemovalDialog({ target, registry, busy, disabled, error, close, run, reload }: Props) {
  if (!target) return null;
  const review = connectionRemovalReview(target, registry?.connections);
  return <ConfirmDialog open onOpenChange={open => { if (!open) close(); }}
    title={tr("connection-remove", { name: target.name })} description={tr("ui-message-a340f0bee58a")}
    confirmLabel={tr("bank-remove")} destructive busy={busy} disabled={disabled || !review.current}
    onConfirm={() => {
      if (disabled || !review.current) return;
      void run(async () => {
        await connectionsApi.remove(target.id);
        close();
        await reload();
        const connection = useConnection.getState();
        if (!connection.active) connection.setStatus("choose");
      });
    }}>
    {review.ssh && <p className="text-sm">{tr("impact-ssh-forget")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </ConfirmDialog>;
}
