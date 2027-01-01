# Changelog

All notable changes to the **kompress client-gui2** — a Tauri 2 and React
desktop client — are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added

- **Module configuration** — modules can be configured from the client, with
  module notices, conversion previews, conversion evidence, and rate
  selection.
- **Resizable sidebar** — dragging the border of the open sidebar changes its
  width, which is remembered; clicking the border no longer collapses it.
- **Table kind filter** — the Own / Global / System / Locked toggles choose which
  tables are offered wherever tables are listed or selected, and the choice is
  shared and remembered. Turning Global off hides every table shared by all
  profiles, whatever its kind. Locked tables are hidden by default.
- **Every date outside the accounting period is asked about** — saving a record
  with a date outside the period of the selected profile asks first, for every
  table including the shared ones, for dates with a time, and for dates filled in
  or duplicated. The same question comes before saving a QR scan, a bank record,
  a posting template, a reviewed connection or a CSV import. The question before
  a state change says when its date is outside.
- **Pick a company from the full list** — company link fields have the same Pick
  button as every other link. It searches the company registers, limited to the
  one chosen beside the link, and offers the recent companies until something is
  typed. Filters by a company suggest the saved rows.
- **Import one connection from a blueprint** — while editing a saved connection,
  its setup can be taken from a profile blueprint or a connections file. Nothing
  else in the file is used. Every added, removed and changed mapping is listed
  against the saved connection and can be adjusted in the editor, and nothing is
  written until it is saved.

### Changed

- **Named versions moved into the record actions** — they open from Actions, or
  from all commands on phones, instead of a bar of their own under the record
  header. Creating a version by name starts in the same dialog.
- **Review references** now opens from Actions beside Named versions, or from
  all commands on phones.
- **Add a template in one form** — pick Typst or text, a file, a profile and a
  name, and save. The file says which tables it reads, also for the shared
  invoice tables, so there is no sample data, table name or mapping to fill in.
  Saving into another profile selects it.
- **Advanced options of a template** — the form has one closed section, filled in
  already, for the columns the fields read, the place where the template is
  available and the rule that closes a record when its document is issued. It
  opens by itself only when a name does not lead to a column, and saving waits
  until everything is chosen. A real record can be picked there to see the PDF
  before saving.
- **Enable a library template with one click** — a template whose tables the
  profile already has is enabled right away. Only others open the form with what
  is missing. A template that lost a column is repaired in its Settings.
- **Writing a text template** — the page is a name, the text and Save. It saves
  the same way as the form and has the same Advanced section, where an
  administrator also chooses every year or only this profile. Saving asks only
  when the name already exists with other contents, or when the template changed
  since it was opened.
- **Everything printed from a record is offered in one list** — the toolbar menu,
  Actions and the side panel also list the record's own templates and the
  documents already made of it, next to its invoice. The outgoing invoices use the
  same menu.
- **Table lists follow a change at once** — after a table, a template or a module
  changes, the sidebar, the home page and the open command palette list the
  result without being opened again. Answers of the server are now cached by
  TanStack Query, separately for every signed-in session.
- **The diagnostics log is one file a day** — the files are in the `logs` folder
  of the client's settings, only the user can read them, and the newest 14 are
  kept. Errors and warnings the client noticed but never wrote down are in them
  too. Typed text, requests and sign-in tokens are not.

### Removed

- **The separate document picker and the jumps between Documents, Templates and
  eInvoicing** — a PDF opens over the page it was asked from.
- **Creating tables from a template** — a template is connected to tables that
  exist. New tables are made in the table designer.
- **The Manage page of a template** — Settings, Enable and Turn off are in the
  list of templates.
- **The review step of a text template** — with its mapping window and the format
  help. The connections are in Advanced.
- **Private drafts of a text template** — the template is saved, or the page asks
  before unsaved text is lost. Saving again after a failure adds no new version.
- **Test data of a text template** — the editor previews its own example rows or
  a real record.
- **The copy of a template** — save its text and add it under another name.

### Fixed

- **Keyboard navigation in dropdowns** — moving through suggestions and options
  with the arrow keys or `Ctrl+N` and `Ctrl+P` scrolls the list by a row on every
  step, like the mouse wheel, and stops at both ends. The highlighted option stays
  fully in view, the page around the list does not scroll, and a mouse left lying
  over the list no longer takes the highlight back.
- **Validation errors stay in their place** — a field's error is no longer
  repeated inside the suggestions of company, link and account number fields.
  The suggestions only lie over whatever is below the field.
- **The profile changes only when you change it** — nothing switches the
  profile you work in any more. An action that needs another profile asks first,
  and declining leaves the page, the profile and unsaved work as they were.
  The app refuses to change records of any profile other than the selected one
  and the shared one, and working in Global reaches Global only.
- **Links open in the web browser** — links to company registers, the list of
  bank accounts at the tax office, the documentation of an e-invoicing provider
  and your shop did nothing when clicked. Only secure web addresses and a shop on
  the same computer can be opened this way.

### Known limitations

- Packaged Linux and macOS PDF smoke tests, accessibility checks, and the
  lightweight Tauri smoke matrix are still pending.
- Spreadsheet-style cell editing, selection, virtualization, and reuse
  safeguards remain optional future work.
- The broader effective-schema/settings explanation, `config.toml` validation
  and reset UI, and per-workspace table layout and density persistence remain
  unfinished.
- Module-scope and conversion-evidence verification and the final UI walkthrough
  remain pending.

## [v0.8.54] — 2026-09-07

### Added

- **Large-table record loading** — record views use batched and concurrent data
  loading, filtered navigation, and bulk grid fetches for larger tables.
- **Logic editor** — the client includes a resizable, full-screen logic editor
  with CodeMirror and embedded Steel language services.
- **Carry and accounting workflows** — carry rules can span tables, and
  accounting closing applies automatic currency changes and differences between
  configured account denominations.

### Changed

- **Record and search navigation** — picker results, filter commands, sidebar
  state, and profile reload behavior were refined across the record workspace.
- **Boundary typing** — protobuf and domain values are handled through typed
  enums instead of internal string labels.

## [v0.8.53] — 2026-09-05

### Added

- **Table definition administration** — effective table setup includes required
  columns, index management, reindexing, linked values, foreign-key projections,
  and table data counts.
- **Profile import and export** — profiles can be copied across servers and
  exported or imported as portable blueprints, including source-index versus
  source-number selection.
- **Documents and search health** — document and invoice workflows, template
  selection, archive handling, and search-health pages are available.

### Changed

- **Import and diagnostics** — import errors are shown in dialogs with improved
  propagation, and global-schema handling follows the server's profile scope.

## [v0.8.51] — 2026-08-31

### Added

- **Server administration** — superadmins can manage the backend, inspect
  permissions, and dump and restore the database from dedicated pages.
- **Record and link setup** — account pickers, foreign-key dropdowns, record tab
  state, and the server-backed administration flow were added.

## [v0.8.50] — 2026-08-30

### Added

- **Typst documents and design tools** — Typst templates, invoice support,
  document selection, and the design page are available.

### Changed

- **Shared application system** — the client uses the shared `kompress-app`
  abstractions and a common UX configuration, with server-hidden columns and
  stronger invoice handling.

## [v0.3.3] — 2026-08-29

### Added

- **Initial client workspace** — settings, typography, i18n, home, permissions,
  table grids, records, tabs, and responsive layouts were added to the Tauri
  client.
- **Search and access explanations** — global search navigation, recent records,
  permission explanations, and effective table setup summaries are available.

## [v0.3.2] — 2026-08-28

### Added

- **Exact record workflow** — records support draft snapshots, stale-save
  conflict review, safe keyboard editing, filter-constrained navigation,
  related-record pickers, ledger previews, save-next, archived read-only
  versions, and freshness-safe search opening.

## [v0.3.1] — 2026-08-27

### Added

- **Settings and record foundations** — typography, settings, informational
  views, and the first record functionality were added to the desktop client.

## [v0.3.0] — 2026-08-27

### Added

- **shadcn UI foundation** — the client adopted the shadcn component system and
  added the first forms and data-entry pages.

## [v0.2.0] — 2026-08-27

### Added

- **Desktop shell and settings** — login, sidebar, application details, and
  appearance settings were established around the Tauri shell.

## [v0.1.0] — 2026-08-27

### Added

- **Initial Tauri client** — the first desktop client application compiled and
  established the project foundation.
