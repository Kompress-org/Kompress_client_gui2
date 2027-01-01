// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type AccountingFacts = {
  hasPeriod: boolean;
  yearClosingEnabled: boolean;
  canManageAccounting: boolean;
  canManageProfile: boolean;
};

export type AccountingSection = "balances" | "reports" | "journal" | "opening" | "year_closing" | "periods";

export type Actor = "you" | "accounting_administrator" | "profile_administrator" | "administrator";

export type Availability = { state: "ready" } | {
  state: "needs_setup";
  step: SetupStep;
  by: Actor;
} | {
  state: "no_access";
  ask: Actor;
};

export type NavFactsInput = {
  permitted: boolean;
  moduleEnabled?: boolean | null;
};

export type SectionAvailability = {
  section: AccountingSection;
  availability: Availability;
};

export type SetupStep = "accounting_dates" | "year_closing_module" | "enable_module";
