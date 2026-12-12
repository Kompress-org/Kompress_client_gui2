import type { ReactNode } from "react";

export type ConfirmRequest = {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
};

type ConfirmHandler = (request: ConfirmRequest) => Promise<boolean>;

let confirmHandler: ConfirmHandler | null = null;

export function registerConfirmHandler(handler: ConfirmHandler | null) {
  confirmHandler = handler;
}

export function requestConfirm(request: ConfirmRequest): Promise<boolean> {
  return confirmHandler ? confirmHandler(request) : Promise.resolve(false);
}

export type InteractionDialogTone = "info" | "warning" | "danger";
export type InteractionDialogButtonVariant = "default" | "secondary" | "outline" | "destructive";

export type InteractionDialogButton = {
  id: string;
  label: string;
  variant?: InteractionDialogButtonVariant;
};

export type InteractionDialogRequest = {
  title: ReactNode;
  description?: ReactNode;
  /** Plain text whose line breaks are kept. */
  body?: string;
  tone?: InteractionDialogTone;
  buttons: InteractionDialogButton[];
};

type InteractionDialogHandler = (request: InteractionDialogRequest) => Promise<string | null>;

let interactionDialogHandler: InteractionDialogHandler | null = null;

export function registerInteractionDialogHandler(handler: InteractionDialogHandler | null) {
  interactionDialogHandler = handler;
}

/** Resolves with the id of the pressed button, or null when the dialog was dismissed. */
export function requestInteractionDialog(request: InteractionDialogRequest): Promise<string | null> {
  return interactionDialogHandler ? interactionDialogHandler(request) : Promise.resolve(null);
}
