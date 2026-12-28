import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { InteractionDialog } from "./InteractionDialog";
import {
  CONFIRM_BUTTON_ID,
  confirmToInteractionRequest,
  registerInteractionDialogHandler,
  type ConfirmRequest,
  type InteractionDialogRequest,
} from "@/shared/utils/confirmService";

export type ConfirmOptions = ConfirmRequest;

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used within ConfirmDialogProvider");
  return confirm;
}

export function useInteractionDialog() {
  const [interaction, setInteraction] = useState<InteractionDialogRequest | null>(null);
  const interactionResolver = useRef<((buttonId: string | null) => void) | null>(null);

  const askInteraction = useCallback((next: InteractionDialogRequest) => new Promise<string | null>((resolve) => {
    interactionResolver.current?.(null);
    interactionResolver.current = resolve;
    setInteraction(next);
  }), []);

  const settleInteraction = useCallback((buttonId: string | null) => {
    interactionResolver.current?.(buttonId);
    interactionResolver.current = null;
    setInteraction(null);
  }, []);

  useEffect(() => () => {
    interactionResolver.current?.(null);
    interactionResolver.current = null;
  }, []);

  return { askInteraction, interaction, settleInteraction };
}

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const { askInteraction, interaction, settleInteraction } = useInteractionDialog();

  const confirm = useCallback(async (options: ConfirmOptions) => {
    const choice = await askInteraction(
      confirmToInteractionRequest(options, {
        confirmLabel: tr("users-confirm"),
        cancelLabel: tr("common-cancel"),
      }),
    );
    return choice === CONFIRM_BUTTON_ID;
  }, [askInteraction]);

  const contextValue = useMemo(() => confirm, [confirm]);

  useEffect(() => {
    registerInteractionDialogHandler(askInteraction, () => ({
      confirmLabel: tr("users-confirm"),
      cancelLabel: tr("common-cancel"),
    }));
    return () => registerInteractionDialogHandler(null);
  }, [askInteraction]);

  return (
    <ConfirmContext.Provider value={contextValue}>
      {children}
      <InteractionDialog request={interaction} onChoose={settleInteraction} />
    </ConfirmContext.Provider>
  );
}
