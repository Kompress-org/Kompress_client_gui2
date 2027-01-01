// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as ui_guide_types from "../ui_guide/types.ts";

export type GuiNavItemInput = {
  path: string;
  label: string;
  section?: string | null;
  availability: ui_guide_types.ItemAvailability;
};

export type GuiScreenInput = {
  title?: string | null;
  sections?: GuiScreenSectionInput[];
  actions?: string[];
};

export type GuiScreenSectionInput = {
  id: string;
  label: string;
  active?: boolean;
  availability?: ui_guide_types.ItemAvailability | null;
};

export type GuiSurfaceInput = {
  modes: string[];
  typing: boolean;
  dialog: boolean;
  list: boolean;
  actions?: string[] | null;
};
