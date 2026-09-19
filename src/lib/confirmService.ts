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
