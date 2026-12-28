import { create } from "zustand";

/** `gui.record_size` choices, in percent of the size of the rest of the app. */
export const RECORD_SIZES = [100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200] as const;

/** For sizes set in script, such as grid columns. Styles read `--record-scale` (record-size.css). */
export const useRecordScale = create<{ scale: number }>(() => ({ scale: 1 }));

/** Sizes records without touching the rest of the app, which follows the font size alone. */
export function applyRecordSize(percent: number) {
  const scale = Number.isFinite(percent) ? Math.min(200, Math.max(100, percent)) / 100 : 1;
  document.documentElement.style.setProperty("--record-scale", String(scale));
  useRecordScale.setState({ scale });
}
