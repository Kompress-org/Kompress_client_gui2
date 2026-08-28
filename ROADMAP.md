# Product roadmap

This is the working product backlog for the accountant/admin client. Each
implementation slice should stay reviewable, carry focused tests, and ship as
its own merge request.

## Accountant record workflow

- [x] Open the exact row selected from workspace search, global search, or a
  linked-record action. The handoff uses the stable database row ID and the
  navigation-aware server response supplies the authoritative position.
- [x] Preserve the selected record across a Tauri reload and require
  confirmation before an exact open or in-app route change replaces an
  unsaved draft.
- [x] Apply the Record filter field to the table-data request, display the
  active filter context, and keep Prev/Next within that result set. Record
  now uses the backend's Search2 endpoint, keeps the current row visible when
  it falls outside the matches, and bounds client navigation to the first
  2,000 matches with an explicit indicator.
- [x] Add a conflict-resolution surface for stale row revisions with a
  readable server/client diff before retrying a save. The Record form now
  rebases non-conflicting edits onto the latest revision and requires an
  explicit Mine/Server choice for divergent fields.
- [x] Make Record keyboard focus order explicit: keep field entry and cancel
  paths predictable, add an Escape route with dirty-draft confirmation, and
  cover the no-accidental-submit behavior with a regression test. While
  editing, header actions leave the tab sequence; Escape confirms discard;
  Ctrl/Cmd+S saves only a dirty, idle draft.
- [x] Make Tab/Shift+Tab move through editable Record fields predictably,
  skipping computed and filter-locked fields without wrapping into tools or
  destructive actions. Boundaries leave the field sequence without submitting.
- [x] Replace the ledger placeholder with a real, read-only posting preview
  that shows the committed source row, journal lines, totals, balance, closed
  state, conversion evidence, and Record diagnostics. Dirty/new drafts are
  blocked from previewing a committed journal.
- [x] Add versioned, profile/table/row-scoped local draft snapshots with
  explicit Restore and Discard actions, debounced recovery writes, and save
  failure retention for crash-safe Record editing.
- [x] Make the related-record picker usable without a mouse: ↑/↓ highlight
  results, Enter selects the highlighted row, empty states are safe, and
  stale async searches cannot replace a newer query's results.
- [x] Keep Save & next anchored to the row that was actually saved, including
  newly created rows, so copy carry rules work during rapid data entry.
- [x] Make archived Record versions genuinely read-only: block edit, new,
  save, destructive actions, link mutation, and keyboard re-entry while
  retaining safe navigation and committed Ledger inspection.
- [x] Hand archived History results to Record with their exact profile, table,
  row ID, and validated version; reopen that immutable revision after reload
  instead of silently substituting the current row.
- [x] Make archived History previews accountant-readable with unambiguous
  archive identity, labeled field values, isolated loading and error states,
  and optional raw JSON diagnostics.

## Optional spreadsheet workspace

- [ ] Add a per-table setting for an optional spreadsheet-like view while
  keeping the focused Record form as the default.
- [ ] Support cell editing, Tab/Enter movement, multi-cell paste, row creation,
  and clear validation states before bulk save.
- [ ] Add selection, bulk validation, pinned columns, and virtualization for
  large tables without bypassing permissions or server-owned fields.
- [ ] Reuse the Record form's links, computed fields, carry rules, revisions,
  and accounting safeguards in the grid rather than creating a second data
  model.

## Admin, schema, and settings

- [ ] Show effective schema and settings with profile/table overrides and
  inheritance explained inline. The Tables Inspect panel now covers the
  read-only effective table setup (schema, ownership, navigation provenance,
  and device-local carry rules); broader effective settings remain open.
- [ ] Expose the supported `config.toml` settings with validation, safe reset,
  and a preview of the resulting client behavior.
- [x] Add a permission preview that answers “why can/can't this user do this?”
  for a selected table and action.
- [ ] Make table layouts and density/typography preferences explicit and
  persist them per workspace where appropriate.

## Search and navigation

- [x] Make Global Search keyboard-first: move a visible, screen-reader-announced
  result highlight with Up/Down and open it with Enter through exact freshness
  validation and archived-version routing.
- [x] Keep table and search row actions reachable at compact window widths
  without clipping the Open action behind a fixed-width action column. Narrow
  layouts now use visible action cards while desktop tables remain intact.
- [x] Add a Home “Continue working” list of recent exact current and archived records.
- [x] Show stale/archived search hits clearly and refuse to silently open a
  different row when a selected row disappears. Current hits are identity-
  validated before opening or linking, while archived hits open exact versions.
- [x] Add picker keyboard navigation matching its on-screen ↑/↓/Enter hint.

## Steel editor and quality

- [x] Add Steel syntax highlighting, completion, and diagnostics through an
  embedded LSP-backed editor surface while preserving server validation. The
  Logic page now uses a dependency-free language server for token spans,
  semantic-token ranges, precise structural diagnostics, and schema-aware
  completions; the server remains authoritative for parsing, links, types,
  dependencies, and persistence.
- [ ] Add accessibility checks for keyboard focus, screen-reader labels,
  contrast, and compact/comfortable layouts.
- [ ] Keep a lightweight Tauri smoke matrix for login, search exact-open,
  record navigation, save conflict, and admin permission boundaries.

## Delivery rule

Every checked item should be implemented as one focused change, documented
here, covered by the smallest useful tests, and verified against the running
Tauri/backend path when the environment permits.
