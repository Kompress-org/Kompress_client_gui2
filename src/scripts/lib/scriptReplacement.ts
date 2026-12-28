import type { FormTableScript } from "../../records/lib/scripts";
import { requestConfirm, type ConfirmRequest } from "../../shared/utils/confirmService.ts";

type Script = Pick<FormTableScript, "id" | "script" | "description" | "displayEquation" | "enforcement">;

export async function reviewScriptReplacement(
  displayed: Script | undefined,
  loadActive: () => Promise<Script | undefined>,
  request: ConfirmRequest,
  isCurrent: () => boolean,
): Promise<"save" | "cancel" | "stale"> {
  if (displayed && !await requestConfirm(request)) return "cancel";
  if (!isCurrent()) return "cancel";
  // A new target can become a replacement while the editor is open.
  const active = await loadActive();
  if (!isCurrent()) return "cancel";
  return active?.id === displayed?.id && active?.script === displayed?.script
    && active?.enforcement === displayed?.enforcement && active?.description === displayed?.description
    && active?.displayEquation === displayed?.displayEquation ? "save" : "stale";
}
