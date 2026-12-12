# Unified `Space+p` / `Space+f` Search, Pick, and Filter Architecture

- **Status:** Planned future work — **design / principle placeholder only, not fully implemented yet**
- **Tracking issue:** #18
- **Related foundation PR:** #17 (`feat(records): one picker for choosing linked rows`)
- **Applies to:** Desktop (`client-gui2`) and Android (`client-gui2` + `kompress-app`)

## Why this exists

Historically, choosing or finding records in `client-gui2` split across separate screens with different search engines and layouts:

- **`RecordLinkInput`** (inline dropdown under link fields): plain-text `search_table` LIKE query on the target table's own stored columns (first word only, re-filtered on display columns in the app), with no row preview.
- **`LinkPicker`** (`Pick…` dialog): Tantivy full-text search (`recordsApi.search`), one label line per row, no preview pane, duplicate desktop/phone UI.
- **`RecordSearch`** (`Space+f` / `Space+p`): Tantivy full-text search with full row preview, table previews, and a `Filter` action to narrow the current table.
- **`RecordFilterFields`** (`Space+d+p`): separate form-based filter entry for exact, linked, and child constraints.
- **AG Grid link cells:** static `agSelectCellEditor` over a preloaded reference list.

The terminal client already centers on one picker (`ClientPickerMode`) serving form rows, documents, keybindings, accounting, and more. `client-gui2` should converge on the same mental model: **only `Space+f` and `Space+p`, with every search, pick, and filter flow derived from them.**

---

## Core Principle

### 1. Two primitives: `Space+f` (Global) vs `Space+p` (Contextual)

| Shortcut / Action | Scope | Meaning |
|---|---|---|
| **`Space+f`** (`picker_toggle`) | **Workspace-wide** | Go somewhere: browse tables (with schema + newest rows preview) or search data across all tables. Always opens/navigates; never mutates the focused field. |
| **`Space+p`** (`picker_toggle_current`) | **Current context** | Act on what has focus: search the current table, pick a linked row for the focused link field, or build/refine the table's active filter. |

### 2. Everything derives from focus

| Where focus is | What `Space+p` opens | `Enter` | Secondary action (`Ctrl+Enter` / button) |
|---|---|---|---|
| **Record form (read) / Grid** | Current table's records | Open record | **Filter** current table with query + structured chips |
| **Link field** (Form, Filter form, Grid cell, Inventory, Bank, Accounting) | **Pick mode** locked to `targetTable`, header showing `field → table` + full-row preview | **Choose** row into the field and return focus | Open/peek row in a tab without picking |
| **Table with active filter** | Current table's records pre-loaded with active filter chips | Open matching record | Refine, add conditions, or clear filter |

### 3. App-wide picker host & shared query engine

- **App-shell picker host:** Lift the picker overlay out of `RecordPage` into the app shell (alongside `CommandPalette`) so all link fields—including `InventoryPage`, `InventoryLocationSetup`, `InventoryQuantityTargetPicker`, `BankRecordDraft`, and `PostingTemplateDialog`—and AG Grid link cells share the exact same `Space+p` pick mode.
- **Shared `kompress_app::picker_query` parser:** Wire `kompress_app::picker_query::parse_form_picker_query` into `client-gui2/src-tauri/src/commands/search.rs` so `%column`, `%data`, `%order_by`, `%table`, `%target`, `:number`, and exact vs. fuzzy semantics work identically in the GUI and the TUI.
- **Fast-path inline input (`RecordLinkInput`):** Typing a known code (e.g. `1111` + `Tab`) stays fast inline without popping a full modal. Escalating to `Space+p` (explicit trigger, unresolved `Enter`, or the dropdown footer) carries the typed query into pick mode with full row preview.

### 4. Deliberate exceptions (kept separate)

- **`ReindexRecordPicker`:** Multi-selects rows straight from Postgres by position specifically to repair a broken search index—must never depend on Tantivy.
- **`CompanyInput`:** Queries external company registries and supports inline company creation.
- **`AccountNumberInput`:** Uses `ledger_accounts`-specific normalization (`normalize_account_number`), left separate unless explicitly unified later.

---

## Status relative to PR #17

PR #17 establishes the initial foundation (removing `LinkPicker`, adding choose mode to `RecordSearch`, moving `RecordLinkInput` onto full-text search with exact/prefix ranking, and adding a picker footer row). Remaining work and gaps to address when picking this up:

- **Contextual `Space+p` on link fields:** Standing on a link field in normal mode (and triggering from a focused link field / `Pick…` button with the current typed text preserved) should enter pick mode directly.
- **Focus-return & popover loop:** Closing `RecordPickDialog` currently returns focus to `RecordLinkInput`, re-opening the inline popover immediately (and risking stale query text in the `onOpenPicker` path).
- **Phone / touch ergonomics:** Do not auto-open the soft keyboard on coarse pointers; keep the phone keyboard Search key dismissing the keyboard rather than immediately choosing row 0; hide the redundant disabled table `<Select>` in pick mode; ensure mobile copy doesn't promise a hidden desktop preview pane.
- **Keyboard polish:** Handle `Enter` with 0 suggestions by opening pick mode instead of jumping to the next field; prevent `Tab` on the picker footer row from launching a modal; clamp highlighted index safely; isolate `Esc` inside `RecordPickDialog` when opened from `RecordFilterFields` so it cannot cancel the entire filter form.
- **Pick-mode hygiene:** Skip or disable `saved_version` rows in `RecordSearch` pick mode, constrain desktop dialog height on short screens (`max-h-[calc(100dvh-2rem)]`), and fire initial prefilled queries without the 250ms typing debounce.
- **Grid & shell lift:** Replace AG Grid's static `agSelectCellEditor` for link columns and lift the picker host to the app shell.

---

## Open decisions to resolve before coding

- [ ] **Inline dropdown (`RecordLinkInput`) strategy:** Strict fast-path code lookup (`search_table` / exact match) escalating to `Space+p`, or full-text inline suggestions with exact/prefix ranking?
- [ ] **Form filter (`Space+d+p` / `RecordFilterFields`):** Retire it once `Space+p` supports `%` column autocomplete and exact/link/child filter chips (preserving `lockedValues` on new rows), or keep it alongside?
- [ ] **Freshly created rows vs. Tantivy index lag:** Merge a lightweight client-side cache of recently created/edited rows into pick mode, fall back to direct DB lookup on 0 hits for exact codes/IDs, or accept brief lag?
- [ ] **Mobile link-field entry:** Should tapping a link field on phones open the unified bottom-sheet picker directly instead of fighting the soft keyboard with an inline popover?
