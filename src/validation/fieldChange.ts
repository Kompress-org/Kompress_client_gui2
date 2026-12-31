import type { FieldValidation } from "../records/lib/validation.ts";

// Use the values the editor can submit, ignoring protobuf defaults for unset optional fields.
function validationKey(field?: FieldValidation) {
  const limits = field?.limits;
  const mask = field?.mask;
  const allowed = field?.allowed_values;
  return JSON.stringify([
    !!field?.required, !!field?.locked, !!field?.external_validation_enabled,
    limits && [limits.min, limits.max, limits.warn_at, limits.count_mode || 1],
    allowed && [allowed.values, allowed.allow_empty, allowed.case_insensitive],
    mask && [mask.pattern, mask.input_char, mask.template_char, mask.storage_mode || 0],
    // The description checks no value, so a column that has only a guide counts as one without a pattern.
    (field?.pattern?.rules ?? []).map(({ position, constraint }) => [
      position?.kind, position?.single, position?.start, position?.end, position?.positions ?? [],
      constraint?.kind, constraint?.exact, constraint?.one_of ?? [], constraint?.regex,
    ]),
  ]);
}

export async function allowFieldChange(options: {
  hasData: boolean;
  // Sets expand on the server. Their effects cannot be compared locally.
  validation: FieldValidation | null;
  saved: () => Promise<FieldValidation | undefined>;
  current: () => boolean;
  confirm: () => Promise<boolean>;
}) {
  if (!options.current()) return false;
  if (!options.hasData) return true;
  if (options.validation) {
    try {
      const previous = await options.saved();
      if (validationKey(previous) === validationKey(options.validation)) return options.current();
    } catch {
      // A user allowed to update validation may not be able to inspect the existing rule.
    }
  }
  return options.current() && await options.confirm() && options.current();
}
