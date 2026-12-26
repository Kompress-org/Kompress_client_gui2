export interface EnumOption {
  name: string;
  /** A row that reaches a final option keeps it for good. */
  final: boolean;
}

const FINAL_MARK = "!";

/** Reads options as they are typed: separated by commas, with `!` after a final one. */
export function readEnumOptions(text: string): EnumOption[] {
  return text.split(",").map((option) => option.trim()).filter(Boolean).map((option) => {
    const final = option.endsWith(FINAL_MARK);
    return { name: final ? option.slice(0, -1).trimEnd() : option, final };
  });
}

export function writeEnumOptions(options: EnumOption[]): string {
  return options.map((option) => option.name + (option.final ? FINAL_MARK : "")).join(", ");
}
