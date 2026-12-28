import type { ReactNode } from "react";

export type InteractionDialogTone = "info" | "warning" | "danger";
export type InteractionDialogButtonVariant = "default" | "secondary" | "outline" | "destructive";

export type InteractionDialogButton = {
  id: string;
  label: ReactNode;
  variant?: InteractionDialogButtonVariant;
  busy?: boolean;
  disabled?: boolean;
};

export type InteractionDialogRequest = {
  title: ReactNode;
  description?: ReactNode;
  /** Plain text whose line breaks are kept. */
  body?: string;
  /** Rich content shown under the header/body when a caller needs custom markup. */
  children?: ReactNode;
  tone?: InteractionDialogTone;
  /** Prevents dismissing the dialog while an action is running. */
  busy?: boolean;
  /** Sign-in can itself request a decision while the workspace is locked. */
  aboveConnectionLock?: boolean;
  buttons: InteractionDialogButton[];
};

export type ConfirmRequest = {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
  tone?: InteractionDialogTone;
};

export type ConfirmButtonLabels = {
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
};

export const CONFIRM_BUTTON_ID = "confirm";
export const CANCEL_BUTTON_ID = "cancel";

export function confirmToInteractionRequest(
  request: ConfirmRequest & { busy?: boolean; disabled?: boolean },
  defaults: ConfirmButtonLabels = { confirmLabel: "Confirm", cancelLabel: "Cancel" },
): InteractionDialogRequest {
  return {
    title: request.title,
    description: request.description,
    children: request.children,
    tone: request.tone ?? (request.destructive ? "danger" : undefined),
    busy: request.busy,
    buttons: [
      {
        id: CANCEL_BUTTON_ID,
        label: request.cancelLabel ?? defaults.cancelLabel,
        variant: "outline",
        disabled: Boolean(request.busy),
      },
      {
        id: CONFIRM_BUTTON_ID,
        label: request.confirmLabel ?? defaults.confirmLabel,
        variant: request.destructive ? "destructive" : "default",
        busy: Boolean(request.busy),
        disabled: Boolean(request.busy || request.disabled),
      },
    ],
  };
}

type InteractionDialogHandler = (request: InteractionDialogRequest) => Promise<string | null>;

let interactionDialogHandler: InteractionDialogHandler | null = null;
let defaultConfirmLabelsProvider: () => ConfirmButtonLabels = () => ({ confirmLabel: "Confirm", cancelLabel: "Cancel" });

export function registerInteractionDialogHandler(
  handler: InteractionDialogHandler | null,
  confirmDefaults?: () => ConfirmButtonLabels,
) {
  interactionDialogHandler = handler;
  if (confirmDefaults) defaultConfirmLabelsProvider = confirmDefaults;
}

/** Resolves with the id of the pressed button, or null when the dialog was dismissed. */
export function requestInteractionDialog(request: InteractionDialogRequest): Promise<string | null> {
  return interactionDialogHandler ? interactionDialogHandler(request) : Promise.resolve(null);
}

/** Two-button confirmation routed through the shared interaction dialog. */
export async function requestConfirm(request: ConfirmRequest): Promise<boolean> {
  const choice = await requestInteractionDialog(confirmToInteractionRequest(request, defaultConfirmLabelsProvider()));
  return choice === CONFIRM_BUTTON_ID;
}
