# Repository instructions

- Do not run checks, type-checkers, linters, or desktop builds in this repository.
- Run a test only when it is genuinely necessary for the requested change; think twice before running it and prefer the narrowest relevant test.

## Mobile / Android builds

- Always build the **release** Android APK — never `--debug`.
- Whenever working on mobile/Android UI or behavior, finish by compiling the release APK in the `#android` flake shell (`nix develop .#android --command yarn tauri android build --apk --target aarch64`) and serving it (`serve-apk --release`, or leaving it built and ready to serve) so the user can download and test it on their phone without having to ask for build commands.

## Blueprint compatibility

- Preserve existing profile blueprints across format changes. Follow [docs/blueprint-compatibility.md](docs/blueprint-compatibility.md); a new format version must not by itself invalidate older blueprints.
- Migrate unambiguous legacy fields without losing contents or rewriting source files. When migration is ambiguous, identify the specific issue and provide a transition path instead of silently dropping data.

## Temporal data

- Follow [docs/temporal-data.md](docs/temporal-data.md) when adding or changing temporal fields.
- Keep state, API values, sorting and machine-readable exports canonical. Use `shared/temporal/temporal.ts` at display boundaries and the shared `Input` with `type="date"` or `type="datetime-local"` for entry.
- Use schema types for dynamic fields; do not infer dates from free-text values. Include date-order changes in memo/effect dependencies for formatted values.
- Extend the temporal regression suite for new temporal types or behavior. `yarn test:temporal` includes guards against common formatting bypasses in new source files; do not bypass them with blanket file exemptions.
