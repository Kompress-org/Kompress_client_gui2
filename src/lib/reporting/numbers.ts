import { translate as uiMessage } from "../../i18n";
import { NumberFormat, type Cell, type DatasetColumn } from "./contracts.ts";

type Decimal = { coefficient: bigint; scale: number; negative: boolean };

function decimal(value: string): Decimal {
  if (value.length > 256 || !/^-?\d+(?:\.\d+)?$/.test(value)) {
    throw new Error("Invalid exact decimal value");
  }
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
  return { coefficient: BigInt(whole + fraction), scale: fraction.length, negative };
}

function power(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

export function compareExactDecimals(left: string, right: string): number {
  const a = decimal(left);
  const b = decimal(right);
  const scale = Math.max(a.scale, b.scale);
  const av = a.coefficient * power(scale - a.scale) * (a.negative ? -1n : 1n);
  const bv = b.coefficient * power(scale - b.scale) * (b.negative ? -1n : 1n);
  return av < bv ? -1 : av > bv ? 1 : 0;
}

type FormatOptions = { fractionDigits?: number | null; currency?: string; percent?: boolean };

export function formatExactDecimal(value: string, locale: string, options: FormatOptions = {}): string {
  const parsed = decimal(value);
  let coefficient = parsed.coefficient;
  let scale = parsed.scale - (options.percent ? 2 : 0);
  if (scale < 0) {
    coefficient *= power(-scale);
    scale = 0;
  }
  const digits = options.fractionDigits;
  if (digits != null) {
    if (!Number.isInteger(digits) || digits < 0 || digits > 28) throw new Error("Invalid fraction digits");
    if (digits < scale) {
      const divisor = power(scale - digits);
      coefficient = coefficient / divisor + (coefficient % divisor * 2n >= divisor ? 1n : 0n);
    } else {
      coefficient *= power(digits - scale);
    }
    scale = digits;
  }
  const text = coefficient.toString().padStart(scale + 1, "0");
  const whole = scale ? text.slice(0, -scale) : text;
  const fraction = scale ? text.slice(-scale) : "";
  const integerFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === "decimal")?.value ?? ".";
  const digitMap = Array.from({ length: 10 }, (_, digit) => integerFormat.format(digit));
  const localizedFraction = [...fraction].map((digit) => digitMap[Number(digit)]).join("");
  const number = integerFormat.format(BigInt(whole)) + (fraction ? separator + localizedFraction : "");
  const style = options.currency ? "currency" : options.percent ? "percent" : "decimal";
  if (options.currency && !/^[A-Z]{3}$/.test(options.currency)) throw new Error("Invalid currency code");
  const template = new Intl.NumberFormat(locale, {
    style, currency: options.currency, currencyDisplay: "code", minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).formatToParts(parsed.negative ? -1n : 1n);
  return template.map((part) => part.type === "integer" ? number : part.value).join("");
}

export function numericText(cell: Cell): string | null {
  switch (cell.kind) {
    case "null": return null;
    case "text":
    case "integer":
    case "unsigned": decimal(cell.value); return cell.value;
    case "float": {
      if (!Number.isFinite(cell.value)) throw new Error("Non-finite chart value");
      return String(cell.value);
    }
    default: throw new Error(uiMessage("ui-final-961939b57c9b"));
  }
}

export function chartNumber(cell: Cell): number | null {
  const text = numericText(cell);
  if (text === null) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error("Value is outside the chart coordinate range");
  return value;
}

export function formatNumericCell(cell: Cell, column: DatasetColumn, locale: string, currency?: string, exact = false): string {
  const text = numericText(cell);
  if (text === null) return "—";
  if (column.number_format === NumberFormat.Compact && !exact) {
    return new Intl.NumberFormat(locale, {
      notation: "compact", maximumFractionDigits: column.fraction_digits ?? 2,
    }).format(chartNumber(cell)!);
  }
  const options: FormatOptions = {
    fractionDigits: exact ? null : column.fraction_digits,
    currency: column.number_format === NumberFormat.Currency ? currency || column.currency : undefined,
    percent: column.number_format === NumberFormat.Percent,
  };
  if (column.number_format === NumberFormat.Currency && !options.currency) {
    throw new Error(uiMessage("ui-final-d2d028333a24"));
  }
  return formatExactDecimal(text, locale, options);
}
