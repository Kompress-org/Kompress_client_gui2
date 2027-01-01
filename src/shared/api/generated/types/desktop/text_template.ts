// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type OutlineLink = {
  table: string;
  column: string;
};

export type OutlineProblem = {
  from: number;
  to: number;
  message: string;
};

export type OutlineTable = {
  name: string;
  columns: string[];
};

export type OutlineTag = {
  from: number;
  to: number;
  kind: OutlineTagKind;
  path: string;
  relative: string;
  link: OutlineLink | null;
};

export type OutlineTagKind = "field" | "open" | "close";

export type PreviewField = {
  path: string;
  from: number;
  to: number;
  missing: boolean;
};

export type PreviewSegment = {
  text: string;
  field: PreviewField | null;
};

export type TemplateOutline = {
  tags: OutlineTag[];
  fields: string[];
  problem: OutlineProblem | null;
};
