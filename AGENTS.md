# Repository instructions

- Always set the base of every pull request to `main`, including in submodules. Verify the base before pushing to an existing PR and after opening or updating a PR. Never target a feature branch.
- For dependent changes, add commits to the existing PR targeting `main` or open a separate PR against `main` that includes its prerequisites. Only report work as merged into `main` after verifying it on the remote `main` branch.
- Do not run checks, type-checkers, linters, or desktop builds in this repository.
- Run a test only when it is genuinely necessary for the requested change; think twice before running it and prefer the narrowest relevant test.

## Feature layout

- Keep one feature per directory. Use nested directories when they make the feature easier to navigate.
- Give each standalone Rust feature its own crate.
- Keep the feature's tests, fixtures, and resources in its directory. Limit changes in shared files to the integration points the feature needs.

## Blueprint compatibility

- Preserve existing profile blueprints across format changes. Follow [docs/blueprint-compatibility.md](docs/blueprint-compatibility.md); a new format version must not by itself invalidate older blueprints.
- Migrate unambiguous legacy fields without losing contents or rewriting source files. When migration is ambiguous, identify the specific issue and provide a transition path instead of silently dropping data.

## Temporal data

- Follow [docs/temporal-data.md](docs/temporal-data.md) when adding or changing temporal fields.
- Keep state, API values, sorting and machine-readable exports canonical. Use `shared/temporal/temporal.ts` at display boundaries and the shared `Input` with `type="date"` or `type="datetime-local"` for entry.
- Use schema types for dynamic fields; do not infer dates from free-text values. Include date-order changes in memo/effect dependencies for formatted values.
- Extend the temporal regression suite for new temporal types or behavior. `yarn test:temporal` includes guards against common formatting bypasses in new source files; do not bypass them with blanket file exemptions.
