import type { ConfirmRequest } from "../../shared/utils/confirmService";
import type { CarryRules } from "./carryMappings";

export function personalCarryReset(rules: CarryRules, dirty: boolean, label: string, reset: string, discard: string): ConfirmRequest | null {
  if (!rules.mine) return null;
  return { title: label, description: dirty ? `${reset} ${discard}` : reset, confirmLabel: label, destructive: true };
}
