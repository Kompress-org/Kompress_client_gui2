import { useNavigate } from "react-router-dom";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";

export function MappingButton({ year, channel, document = "0", open }: {
  year: string; channel: string; document?: string; open?: (route: string) => void;
}) {
  const navigate = useNavigate();
  const manage = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  if (!year) return null;
  const route = `/einvoicing/mapping?${new URLSearchParams({ year, channel, document })}`;
  return <Button variant="outline" size={document === "0" ? "default" : "sm"} onClick={async () => {
    if (await confirmDiscardUnsavedChanges()) (open ?? navigate)(route);
  }}>
    {tr(manage ? "invoice-map-edit" : "invoice-map-title")}
  </Button>;
}
