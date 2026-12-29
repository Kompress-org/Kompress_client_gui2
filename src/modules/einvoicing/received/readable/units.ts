import { translate as tr } from "@/i18n";

// The units suppliers use most. Any other stays as its code.
const units = new Map([
  ["H87", "received-read-pieces"], ["C62", "received-read-pieces"], ["EA", "received-read-pieces"], ["PCE", "received-read-pieces"],
  ["DAY", "received-read-days"], ["MON", "received-read-months"],
]);
const symbols = new Map([
  ["KGM", "kg"], ["GRM", "g"], ["TNE", "t"], ["LTR", "l"], ["MTR", "m"], ["KMT", "km"], ["MTK", "m²"], ["MTQ", "m³"], ["HUR", "h"], ["KWH", "kWh"],
]);

export function unitText(code: string) {
  const key = units.get(code);
  return key ? tr(key) : symbols.get(code) ?? code;
}
