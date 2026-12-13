import type { ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { InteractionDialog } from "./InteractionDialog";
import {
  CONFIRM_BUTTON_ID,
  confirmToInteractionRequest,
  type InteractionDialogTone,
} from "@/shared/utils/confirmService";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
  tone?: InteractionDialogTone;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
};

/** Two-button confirmation wrapper over the shared InteractionDialog primitive. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = tr("common-cancel"),
  destructive = false,
  tone,
  busy = false,
  disabled = false,
  onConfirm,
}: ConfirmDialogProps) {
  const request = open
    ? confirmToInteractionRequest(
        { title, description, children, confirmLabel, cancelLabel, destructive, tone, busy, disabled },
        { confirmLabel, cancelLabel },
      )
    : null;

  return (
    <InteractionDialog
      request={request}
      onChoose={(buttonId) => {
        if (buttonId === CONFIRM_BUTTON_ID) {
          onConfirm();
        } else {
          onOpenChange(false);
        }
      }}
    />
  );
}
