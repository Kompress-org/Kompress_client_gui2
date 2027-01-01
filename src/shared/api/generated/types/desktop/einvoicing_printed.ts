// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type InvoiceTarget = { Record: string } | { Delivery: string };

export type TemplateChoice = {
  profile_name: string;
  template_name: string;
  template_revision_id: string;
  may_use: boolean;
  format: number;
};
