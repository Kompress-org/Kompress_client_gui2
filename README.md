# client-gui2

Tauri 2 + shadcn/ui port of `kompress/client-gui` (Slint).

## Linked values

In Builder or Design, choose a linked-value column, then select the FK column
and the source column from its target table. Several FKs to the same table can
each supply independent linked values, including column names containing dots.

The first save stores accepted source values for both COPIED and LOOKUP links.
COPIED displays those values. LOOKUP displays the current source unless its
values are held. Ordinary edits preserve both baselines. Review and accept a
changed link to update that reference, or use
**Copied values** to refresh selected fields. Open **Accepted values** in the
field inspector to inspect the stored source and its nested links.

## Named versions

Enable free naming, add fixed-name buttons or define a Steel event script in
**Version buttons and events** for the selected table. All three are optional.
For example, the following event saves a version when the status becomes k.

```scheme
(when (changed-to? "Stav" "k") (create-version "Order confirmed"))
```

Create a version from a saved form with no pending edits. If the record or
its live inputs have changed, reload and review the values before trying
again. The version remembers the displayed LOOKUP values, including nested
links. COPIED values, manual overrides and held values stay as displayed.

Open **Named versions** from any participating record to inspect or compare
snapshots. The heading identifies the record that triggered each version.
The same read-only viewer opens sources of issued documents.

## Stack

- **Backend:** Rust (`src-tauri/`) – reuses `kompress/common` protos, same gRPC surface as `client-gui/src/services/grpc_client.rs:1` (tonic Channel, Bearer auth, all table/validation/rates/analytics services). No Slint dependency.
- **Frontend:** Vite + React 19 + TypeScript + Tailwind + shadcn/ui (Radix). Full shadcn catalog (Button, Card, Badge, Dialog, Table, Tabs, Command, etc.) vs `shadcn-slint` 11 components.
- **IPC:** `tauri::command` / `invoke` – Slint `gui/app.slint:31` AppWindow callbacks become `src/api/tauri.ts` functions.
- **State:** Zustand stores (`src/stores/app.ts`) replace `AppWindow` properties (auth, connection, workspace, UI).

## Flake (codex-style)

`flake.nix` mirrors `github.com/openai/codex` flake: `rust-overlay` (stable + rust-src/clippy), `nixpkgs` unstable, `flake-utils` eachDefaultSystem. Adds Tauri Linux deps (`webkitgtk_4_1`, `libsoup_3`, `gtk3`, …) plus `nodejs_20`, `yarn`, `protobuf`, `postgresql` for service interop.

```sh
nix develop
yarn install --frozen-lockfile
yarn tauri dev   # vite on :1420 + tauri
yarn build && yarn tauri build
```

For Android `.apk` builds, `flake.nix` exposes a separate mobile-only devShell (`devShells.<system>.android`) backed by its own pinned `nixpkgs-android` (`nixos-25.11`) input so desktop `nixpkgs` updates never rebuild or duplicate the Android SDK/NDK:

```sh
nix develop .#android
yarn install --frozen-lockfile
yarn tauri android init
yarn tauri android build --apk --target aarch64   # single ABI (faster)
yarn tauri android build --apk                    # all ABIs
```

To reuse your machine's `nixpkgs` pin across Android projects without extra `/nix/store` copies of shared SDK components:

```sh
nix develop .#android --override-input nixpkgs-android nixpkgs
```

## Routes (1:1 with `client-gui/gui/*` + `src/gui_app/*`)

login, register → `pages/LoginPage`, `RegisterPage` (shadcn Card + Input) · home (profile picker) · tables (catalog Table + inspect) · record (two-pane form, table/data search, diagnostics, ledger/carry Dialog, prev/next, delete/archive Alert) · accounting (period lifecycle, close readiness, trial balance, opening-balance mappings, materialized carry rows, final approval) · settings (Tabs: appearance/connection/icons/language/account, theme/icon/font persistence to same `config.toml`) · import/export (CSV preview, atomic import, safe export via dialog/fs plugins) · documents (issued editions and their captured sources) · print (Typst template) · change-password · permissions (roles/users/grants Tabs) · design (columns + history) · builder (create-table) · logic (Steel scripts) · validation (field/rule/set Tabs) · exchange-rates (health/batches) · analytics (catalog + streaming SELECT, chart type bar/line/pie/scatter).

Shell: `components/layout/Sidebar` – collapsed rail, More grouping, admin gates, `initials` avatar, Tooltip, DropdownMenu (Settings/Change password/Sign out) – port of `gui/components/sidebar.slint`.

## Backend commands

`src-tauri/src/commands/*` mirrors `src/gui_app/mod.rs:177` `GuiEvent` – one Tauri command per event. `grpc.rs` is a verbatim port of `services/grpc_client.rs` (PostOperation idempotency, keepalive).

No `cargo check/build/test` runs in this repo by request.

## End-to-end tests

`yarn test:e2e` drives the real Tauri WebKit view in an isolated Xvfb display.
Each spec gets its own WebKitWebDriver process and temporary XDG state directory
and launches `src-tauri/target/debug/client-gui2`, so saved authentication cannot
leak between specs or affect the signed-in desktop profile. The suite does not
rebuild the app; prepare a binary containing the changes you want to test before
running it. Specs live in `e2e/specs`; failure diagnostics are written under
`/tmp/kompress-e2e-logs`. Set `GRPC_ENDPOINT` before running the suite to point
authenticated workflows at a disposable backend.
Unauthenticated tests always run. The backend-backed sign-in test is skipped
unless all of `KOMPRESS_E2E_GRPC_ENDPOINT`, `KOMPRESS_E2E_USERNAME`, and
`KOMPRESS_E2E_PASSWORD` are supplied; `GRPC_ENDPOINT` must also point at that same
disposable backend.

For a full SSH-agent sign-in test with the existing
`src-tauri/target/debug/client-gui2` binary, run
`bash e2e/run-ssh-auth.sh 'http://127.0.0.1:50051'` with your backend's endpoint.
The script creates a separate temporary SSH agent and Ed25519 key, registers a
new guest account and its key, signs out, and signs in with the key. It removes
the local agent and key afterward; the test account remains on the backend.
If WebDriver cannot start a GUI session, run `bash e2e/manual-ssh-agent.sh` in a
terminal. Enter the printed socket path in the running GUI's SSH agent selector
when registering the key and signing in. Keep the terminal open through the
test, then press Enter to remove the separate agent and key.

## Date display and input

For temporal fields, use the shared `Input` and `lib/temporal.ts` so
`config.toml`'s `i18n.date_order` is respected. Keep API and stored values in ISO
format. See [Temporal data](docs/temporal-data.md) for examples and boundaries.
Run `yarn test:temporal` (or `yarn test`) for formatting, input, report, and
source-policy regression tests, including scans of newly added source files.

## Connections

Startup uses the explicit startup default, otherwise the most recently opened
server, otherwise the only saved server. **Ask me each time** opens the picker.
With no saved servers, the app checks the configured address; the built-in local
default checks both `[::1]:50051` and `127.0.0.1:50051`. Saved local defaults
can also switch between IPv6 and IPv4 after verification against the pinned
server identity.
A failed saved remote server never silently switches to another server.

Connections is the single server picker and editor. **Save and open** checks the
server automatically; **Save for later** allows offline setup. Login shows the
selected server, Retry, and Change server. Settings links to the same picker.
Signed-in devices are under **Settings → Security** and load automatically.

Startup checks and saved sign-in restoration share one native operation. An
expired or unavailable saved sign-in shows its error while allowing fresh login;
a transport or identity failure keeps sign-in disabled until a successful retry.
Switching verifies the destination, drains existing requests, and asks about
unsaved work. Drafts are discarded only after the native switch succeeds.

Focused regressions can be run without building the app:

```sh
node --test --experimental-strip-types src/features/connection_management/context.test.ts src/features/connection_management/workflow.test.ts src/features/connection_management/workflow-commit.test.ts
```

Desktop acceptance tests in `e2e/specs/login-connection.spec.ts` and
`e2e/specs/security-policy.spec.ts` require an updated Tauri binary. Also verify
first launch with an IPv4-only local server, a saved server without a default,
startup selection with multiple servers, an unavailable destination while edits
are pending, and remembered sign-in with the OS credential store.

Native regression tests added for this change (not run here):

- `kompress-app`: `startup_uses_default_then_recent_then_only_saved_server`.
- `client-gui2` connection management: `default_discovery_checks_both_loopback_families`,
  `explicit_addresses_do_not_fall_back_to_another_server`, and
  `local_address_fallback_preserves_identity_and_respects_managed_addresses`.

Run these only with your existing cached package, features, profile, and target.

## Companies

Enable **Company directory** and use `link(company_directory)` for every company
field. Choose the source in its generated Source choice row before searching.
The server supplies the available options and labels. Enable **Companies SK/CZ**
for RPO/ARES or **Companies (GLEIF)** for international LEI lookup; Manual is
available through the directory module. Changing Source clears the selected
company and its copied values.

Type a name or registration number (or LEI for the international source).
Select with the mouse, Enter, Tab, or Right at the end of the input. The server
verifies selections; changed details must be reviewed and selected again.
**Pick…** opens the same register search in a large panel, starting from the text
already typed.
Unaccepted search text is retained in drafts and must be selected or cleared
before saving. **Create manual company** opens a new `company_directory`
record. Save it, return, and choose Manual to find it. Registry snapshots and
editable manual rows share that one table; existing links retain their saved details.

The new regression file is `src/lib/forms/companies.test.ts`. Its direct Node
run currently encounters the existing `@/i18n` alias in the form-state import
graph; run it with a test runner configured to resolve that alias. Also verify
registry outage fallback, rapid edits during verification, changed-detail
reacceptance, draft recovery, and manual-company creation in the desktop app.
