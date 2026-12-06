import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { ConfirmDialog } from "./ConfirmDialog";
import { registerConfirmHandler } from "@/shared/utils/confirmService";

export type ConfirmOptions = {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
};

type ConfirmRequest = Required<Pick<ConfirmOptions, "title" | "confirmLabel" | "cancelLabel">> & ConfirmOptions;

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used within ConfirmDialogProvider");
  return confirm;
}

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setRequest({
      confirmLabel: tr("users-confirm"),
      cancelLabel: tr("common-cancel"),
      ...options,
    });
  }), []);

  const settle = useCallback((confirmed: boolean) => {
    resolver.current?.(confirmed);
    resolver.current = null;
    setRequest(null);
  }, []);

  const contextValue = useMemo(() => confirm, [confirm]);

  useEffect(() => {
    registerConfirmHandler(confirm);
    return () => registerConfirmHandler(null);
  }, [confirm]);

  return (
    <ConfirmContext.Provider value={contextValue}>
      {children}
      <ConfirmDialog
        open={request !== null}
        onOpenChange={(open) => { if (!open) settle(false); }}
        title={request?.title ?? ""}
        description={request?.description}
        confirmLabel={request?.confirmLabel ?? ""}
        cancelLabel={request?.cancelLabel ?? ""}
        destructive={request?.destructive}
        onConfirm={() => settle(true)}
      >
        {request?.children}
      </ConfirmDialog>
    </ConfirmContext.Provider>
  );
}
