export type OptionName = { value: string; alias: string };

type OptionBehavior = {
  option_value_aliases?: OptionName[];
  company_source_options?: { value: string }[];
};

/** The option names a person may change. The names of the company registers belong to the program. */
export function editableOptionNames(behavior: OptionBehavior): OptionName[] {
  if (behavior.company_source_options?.length) return [];
  return (behavior.option_value_aliases ?? []).map(({ value, alias }) => ({ value, alias }));
}
