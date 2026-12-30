import { useId, useRef, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/dialog";
import { Switch } from "@/shared/ui/switch";

type Props = {
  table: string;
  definitionOnly?: boolean;
  navigation?: ReactNode;
  hint?: string;
  values?: boolean;
  onValues?: (next: boolean) => void;
  formulas: boolean;
  onFormulas?: (next: boolean) => void;
  onClear?: () => void;
  onClose: () => void;
  returnTo: HTMLElement | null;
  children: ReactNode;
};

export function MapDialog({
  table, definitionOnly, navigation, hint, values, onValues, formulas, onFormulas, onClear, onClose, returnTo, children,
}: Props) {
  const savedFocus = useRef(returnTo);
  const hintId = useId();
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={hint ? hintId : undefined} data-table-definition-map={definitionOnly || undefined}
        onKeyDown={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()}
        onOpenAutoFocus={event => {
          if (event.target instanceof HTMLElement) {
            event.preventDefault();
            event.target.focus({ preventScroll: true });
          }
        }}
        onEscapeKeyDown={event => {
          if (onClear) { event.preventDefault(); onClear(); }
        }}
        onCloseAutoFocus={event => {
          if (savedFocus.current?.isConnected) { event.preventDefault(); savedFocus.current.focus({ preventScroll: true }); }
        }}
        className="flex h-[var(--visual-viewport-height,100dvh)] max-h-none max-w-none flex-col gap-1 overflow-hidden rounded-none bg-background p-0 sm:max-w-none">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b py-2 pl-3 pr-12">
          <DialogTitle className="min-w-0 truncate text-sm">
            {tr(definitionOnly ? "record-map-table-title" : "record-map-title")} · {table}
          </DialogTitle>
          {navigation}
          <label className="flex items-center gap-2 py-1 text-sm">{tr("record-map-values")}
            <Switch checked={!!values} disabled={!onValues} aria-describedby={!onValues && hint ? hintId : undefined}
              onCheckedChange={onValues} />
          </label>
          <label className="flex items-center gap-2 py-1 text-sm">{tr("record-map-formulas")}
            <Switch checked={formulas} disabled={!onFormulas} onCheckedChange={onFormulas} />
          </label>
        </div>
        {hint && <p id={hintId} className="px-3 text-xs text-muted-foreground">{hint}</p>}
        {children}
      </DialogContent>
    </Dialog>
  );
}
