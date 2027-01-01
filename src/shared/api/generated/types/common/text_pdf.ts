// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Orientation = "portrait" | "landscape";

export type Paper = "a4" | "letter";

export type TextPdfLayout = {
  font_size_pt: number;
  paper: Paper;
  orientation: Orientation;
  margin_top_mm: number;
  margin_right_mm: number;
  margin_bottom_mm: number;
  margin_left_mm: number;
};
