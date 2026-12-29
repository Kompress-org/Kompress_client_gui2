import type { TextPdfLayout, TextTemplatePreviewSegment } from "../api";

const PAPER_MM = { a4: [210, 297], letter: [215.9, 279.4] } as const;

export function pageSize(layout: TextPdfLayout) {
  const [short, long] = PAPER_MM[layout.paper];
  return layout.orientation === "landscape" ? { width: long, height: short } : { width: short, height: long };
}

export function validLayout(layout: TextPdfLayout) {
  return Number.isInteger(layout.font_size_pt) && layout.font_size_pt >= 6 && layout.font_size_pt <= 24
    && [layout.margin_top_mm, layout.margin_right_mm, layout.margin_bottom_mm, layout.margin_left_mm]
      .every(value => Number.isInteger(value) && value >= 0 && value <= 60);
}

export function equalizeMargins(layout: TextPdfLayout, mm = Math.floor((layout.margin_left_mm + layout.margin_right_mm) / 2)) {
  return { ...layout, margin_left_mm: mm, margin_right_mm: mm };
}

type SourceRange = { from: number; to: number };
type LongLine = { number: number; length: number; text: string; fields: SourceRange[] };

// The Typst entry point uses raw text with DejaVu Sans Mono. Its advance is
// 1233 units per 2048-unit em. Font substitution and complex scripts can vary.
export function pageFit(layout: TextPdfLayout, text: string, segments: TextTemplatePreviewSegment[] = [], source = "") {
  const { width } = pageSize(layout);
  const cell = layout.font_size_pt * 25.4 / 72 * (1233 / 2048);
  const capacity = Math.floor((width - layout.margin_left_mm - layout.margin_right_mm) / cell);
  const lines: LongLine[] = [];
  let widest = 0;
  let number = 0;
  for (const line of text.split("\n")) {
    number++;
    let length = 0;
    for (const char of line) {
      if (char === "\t") length += 2 - length % 2;
      else if (!/[\p{Mark}\r]/u.test(char)) length++;
    }
    widest = Math.max(widest, length);
    if (length > capacity) lines.push({ number, length, text: line, fields: [] });
  }
  if (lines.length && source) {
    const byNumber = new Map(lines.map(line => [line.number, line]));
    number = 1;
    for (const segment of segments) {
      const last = number + segment.text.split("\n").length - 1;
      if (segment.field) {
        for (let i = number; i <= last; i++) byNumber.get(i)?.fields.push(segment.field);
      }
      number = last;
    }
    for (const line of lines) {
      if (line.fields.length) continue;
      const from = source.indexOf(line.text);
      if (from >= 0 && from === source.lastIndexOf(line.text)) line.fields.push({ from, to: from + line.text.length });
    }
  }
  const margin = Math.floor((width - widest * cell) / 2);
  const centered = widest > 0 && margin >= 0 ? Math.min(60, margin) : null;
  return { lines, capacity, widest, centered };
}
