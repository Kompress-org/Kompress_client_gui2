# client-gui2

Tauri 2 + shadcn/ui port of `komp_ac/client-gui` (Slint).

## Linked values

In Builder or Design, choose a linked-value column, then select the FK column
and the source column from its target table. Several FKs to the same table can
each supply independent linked values, including column names containing dots.

Stored linked values appear as read-only fields in forms and the grid. Forms
use the FK's saved version for labels and copied values. When a newer source
version exists, the form shows saved and latest values side by side. Use
**Accept newer version** to save that FK and all its copied values together;
save or discard other edits first. Open a grid row in the form to review and
accept a newer version. Refreshing a record never accepts a newer version.

Archive a referenced source row before editing it. The server checks both the
owning row revision and the selected target version when accepting an update.

## Stack

- **Backend:** Rust (`src-tauri/`) – reuses `komp_ac/common` protos, same gRPC surface as `client-gui/src/services/grpc_client.rs:1` (tonic Channel, Bearer auth, all table/validation/rates/analytics services). No Slint dependency.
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

## Routes (1:1 with `client-gui/gui/*` + `src/gui_app/*`)

login, register → `pages/LoginPage`, `RegisterPage` (shadcn Card + Input) · home (profile picker) · tables (catalog Table + inspect) · record (two-pane form, diagnostics, ledger/carry Dialog, prev/next, delete/archive Alert) · accounting (period lifecycle, close readiness, trial balance, opening-balance mappings, materialized carry rows, final approval) · settings (Tabs: appearance/connection/icons/language/account, theme/icon/font persistence to same `config.toml`) · search (Tantivy search + picker) · import/export (CSV preview, atomic import, safe export via dialog/fs plugins) · documents/history (snapshot/version, archived search) · print (Typst template) · change-password · permissions (roles/users/grants Tabs) · design (columns + history) · builder (create-table) · logic (Steel scripts) · validation (field/rule/set Tabs) · exchange-rates (health/batches) · analytics (catalog + streaming SELECT, chart type bar/line/pie/scatter).

Shell: `components/layout/Sidebar` – collapsed rail, More grouping, admin gates, `initials` avatar, Tooltip, DropdownMenu (Settings/Change password/Sign out) – port of `gui/components/sidebar.slint`.

## Backend commands

`src-tauri/src/commands/*` mirrors `src/gui_app/mod.rs:177` `GuiEvent` – one Tauri command per event. `grpc.rs` is a verbatim port of `services/grpc_client.rs` (PostOperation idempotency, keepalive, SearchVersionScope).

No `cargo check/build/test` runs in this repo by request.

## End-to-end tests

`yarn test:e2e` drives the real Tauri WebKit view in an isolated Xvfb display.
Each spec gets its own WebKitWebDriver process and temporary XDG state directory
and launches `src-tauri/target/debug/client-gui2`, so saved authentication cannot
leak between specs or affect the signed-in desktop profile. The suite does not
rebuild the app; prepare a binary containing the changes you want to test before
running it. Specs live in `e2e/specs`; failure diagnostics are written under
`/tmp/komp-ac-e2e-logs`. Set `GRPC_ENDPOINT` before running the suite to point
authenticated workflows at a disposable backend.
Unauthenticated tests always run. The backend-backed sign-in test is skipped
unless all of `KOMP_E2E_GRPC_ENDPOINT`, `KOMP_E2E_USERNAME`, and
`KOMP_E2E_PASSWORD` are supplied; `GRPC_ENDPOINT` must also point at that same
disposable backend.

## Date display and input

For temporal fields, use the shared `Input` and `lib/temporal.ts` so
`config.toml`'s `i18n.date_order` is respected. Keep API and stored values in ISO
format. See [Temporal data](docs/temporal-data.md) for examples and boundaries.
Run `yarn test:temporal` (or `yarn test`) for formatting, input, report, and
source-policy regression tests, including scans of newly added source files.
