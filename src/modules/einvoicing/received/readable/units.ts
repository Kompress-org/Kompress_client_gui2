import { translate as tr } from "@/i18n";

// The units suppliers use most. Any other stays as its code.
const units = new Map([
  ["H87", "received-read-pieces"], ["C62", "received-read-pieces"], ["EA", "received-read-pieces"], ["PCE", "received-read-pieces"],
  ["NAR", "received-read-pieces"], ["XPP", "received-read-pieces"],
  ["DAY", "received-read-days"], ["MON", "received-read-months"],
]);
const symbols = new Map([
  ["KGM", "kg"], ["GRM", "g"], ["TNE", "t"], ["LTR", "l"], ["MTR", "m"], ["KMT", "km"], ["MTK", "m²"], ["MTQ", "m³"], ["HUR", "h"], ["KWH", "kWh"],
]);

// Boxes, cartons, pallets and every other package have a code of their own that begins with X. Only XPP is a single piece.
const isPackage = (code: string) => /^X[A-Z0-9]{2}$/.test(code);

export const isUnit = (code: string) => units.has(code) || symbols.has(code) || isPackage(code);
export function unitText(code: string) {
  const key = units.get(code) ?? (isPackage(code) ? "received-read-packages" : undefined);
  return key ? tr(key) : symbols.get(code) ?? code;
}
