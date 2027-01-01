// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type AvailabilityActor = "you" | "accounting_administrator" | "profile_administrator" | "administrator";

export type AvailabilityStep = "accounting_dates" | "year_closing_module" | "enable_module";

export type ItemAvailability = { state: "ready" } | {
  state: "needs_setup";
  step: AvailabilityStep;
  by: AvailabilityActor;
} | {
  state: "no_access";
  ask: AvailabilityActor;
};
