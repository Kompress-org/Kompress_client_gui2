import { MessageDialog } from "@/components/layout/MessageDialog";
import { Button } from "@/components/ui/button";
import { translate as tr } from "@/i18n";
import { actionIn } from "@/lib/keybindings";

type CurrencySourceNoticeProps = {
  notice: { source: string; currency: string; selected: string } | null;
  onClose: () => void;
};

export function CurrencySourceNotice({ notice, onClose }: CurrencySourceNoticeProps) {
  return <MessageDialog
    open={notice !== null}
    onOpenChange={(open) => { if (!open) onClose(); }}
    title={tr("td-currency")}
    description={notice ? tr("record-currency-source-notice", notice) : ""}
    showCloseButton={false}
    onKeyDown={(event) => {
      const action = actionIn(event.nativeEvent, "confirm");
      if (action === "confirm_yes" || action === "confirm_no") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}
    footer={<Button type="button" onClick={onClose}>{tr("record-currency-source-ok")}</Button>}
  />;
}
