import { recordsApi } from "@/records/api";
import { RUST_CHECKED_KINDS, rustCheckCountry, rustCheckMissing, semanticKindFor, storeEmailDomain, storeRustCheck, type SemanticKind } from "./semantics.ts";

export async function ensureRustChecks(items: Array<{ dataType: string; value: string }>, phoneCountry: string): Promise<void> {
  rustCheckCountry(phoneCountry);
  const seen = new Set<string>();
  const pending: Array<{ kind: SemanticKind; dataType: string; value: string }> = [];
  for (const item of items) {
    const kind = semanticKindFor(item.dataType);
    if (!(RUST_CHECKED_KINDS as readonly SemanticKind[]).includes(kind)) continue;
    if (item.value.trim() === "" || !rustCheckMissing(kind, item.value)) continue;
    const key = `${kind}\u0000${item.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pending.push({ kind, dataType: item.dataType, value: item.value });
  }
  if (pending.length === 0) return;
  const checks = await recordsApi.fieldValueChecks(pending.map((item) => ({ fieldType: item.dataType, value: item.value })), phoneCountry);
  pending.forEach((item, index) => {
    const { error, email_domain } = checks[index];
    if (email_domain) storeEmailDomain(item.value, email_domain);
    storeRustCheck(item.kind, item.value, error, phoneCountry);
  });
}
