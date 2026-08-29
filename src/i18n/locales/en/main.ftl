# ============================================================================
# English (en) — SOURCE locale.
history-row-number = Row #{ $id }
role-reason-outranks-you = outranks you
role-reason-built-in = built-in
role-reason-still-assigned = still assigned
steel-document-not-open = Document is not open: { $uri }
steel-full-document-change-required = A full-document content change is required.
steel-language-server-not-initialized = Steel language server is not initialized.
steel-language-server-shutting-down = Steel language server is shutting down.
steel-method-not-found = Method not found: { $method }
record-archived-read-only = Archived versions are read only.
permission-choose-subject = Choose a role or a user with a current role to inspect access.
permission-choose-action = Choose an action to inspect access.
permission-unsupported-action-explanation = This action is not supported by the permission preview.
permission-unsupported-action = Unavailable — unsupported action
permission-incomplete-details = The server did not provide complete permission details.
permission-no-objects-explanation = The server did not expose any inspectable objects for this subject.
permission-no-objects = Unavailable — no inspectable objects
permission-choose-object = Choose an object to inspect access.
permission-object-unavailable = This object is not available to inspect or grant.
command-palette-title = Command Palette
command-palette-description = Search for a command to run…
theme-preview = Preview { $theme }
admin-shared-global = Shared (global)
validation-minimum = Minimum
validation-maximum = Maximum
validation-warning-threshold = Warning threshold
logic-dependencies-for = Dependencies for { $column }
recent-record-retry-current = Retry { $profile } { $table } record { $id }, current
recent-record-retry-archived = Retry { $profile } { $table } record { $id }, archived version { $version }
recent-record-open-current = Open { $profile } { $table } record { $id }, current
recent-record-open-archived = Open { $profile } { $table } record { $id }, archived version { $version }
record-changed-after-load = This record changed after it was loaded.
record-field-details = Type: { $type }{ $link }{ $auto }{ $validated }
record-field-auto-suffix = { " [auto]" }
record-field-validated-suffix = { " · validated" }
record-view-label = Record view
steel-diagnostic-summary = { $errors ->
    [one] One error
   *[other] { $errors } errors
  }, { $warnings ->
    [one] one warning
   *[other] { $warnings } warnings
  }.
design-type-table-to-confirm = Type { $table } to confirm
table-editable = Editable
table-physical-structure = Physical structure
table-profile-metadata = Profile metadata
table-actions-for = Actions for { $table }
table-loading-setup = Loading effective setup for { $table }
table-navigation-metadata-state = Navigation metadata: { $state }
rates-never-ran = Never ran
rates-behind = Behind
rates-current = Current
rates-current-explanation = Rates are current.
rates-no-successful-import = No successful import has been recorded yet.
rates-days-behind = { $days ->
    [one] One day behind.
   *[other] { $days } days behind.
  }
rates-import-running-next = Import running; next scheduled at { $time }{ $suffix }
rates-import-idle-next = Import idle; next scheduled at { $time }{ $suffix }
rates-relative-suffix = { " (" }{ $relative }).
rates-import-running = Import running.
rates-import-idle = Import idle.
rates-postable-through = transactions { $transactions }, statements { $statements }
rates-no-conversion = No conversion recorded for this value.
common-roles = roles
common-users = users
common-list-and = { " and " }
permissions-catalog-refresh-failed = Could not refresh the { $catalogues } catalog. Previously loaded catalog data is still shown.
common-unknown = Unknown
import-completed-summary = Imported { $rows } row(s) into { $profile }{ $tables }.
steel-validation-notice = Editor diagnostics are advisory. The server remains authoritative for Steel syntax, schema links, column types, dependencies, and persistence.
steel-table-via-anchor = table via anchor
steel-table-column-via-anchor = table.column via anchor
steel-aggregate-expects = { $aggregate } expects { $expected }.
steel-aggregate-requires-anchor = { $aggregate } requires a via anchor clause.
steel-form-needs-operator = A Steel form needs an operator or form name after '('.
steel-first-item-must-be-operator = The first item in a Steel form must be an operator or form name.
steel-form-expects = { $form } expects { $expected }.
steel-get-column-arguments = steel_get_column expects exactly two string arguments: table and column.
steel-arity-condition-branches = a condition, true expression, and false expression
steel-arity-one-argument = one argument
steel-arity-two-arguments = two arguments
steel-arity-name-value = a name and a value
steel-arity-bindings-expression = bindings or parameters followed by an expression
steel-enter-expression = Enter a Steel expression.
steel-script-must-start-with-list = A persisted Steel script must start with '('.
steel-unterminated-comment = Block comment is not terminated with |#.
steel-unterminated-string = String is not terminated before the end of the line.
steel-unexpected-token = Unexpected '{ $token }'.
steel-missing-close-token = Missing '{ $close }' for '{ $open }'.
steel-one-top-level-expression = Use one top-level Steel expression per script.
steel-current-table-column = Current table column
steel-current-table-column-type = Current table column · { $type }
#
# Every key that exists here MUST also exist in locales/sk/main.ftl and
# locales/cs/main.ftl. Do NOT translate this file.
#
# Key naming: <page-or-area>-<element>  (kebab-case, grouped by comment
# blocks). Templates call `nav.tr("key")`; Rust calls `tr!(locale, "key")`.
# ============================================================================

# --- Common / shared words ------------------------------------------------
common-cancel = Cancel
common-no = No
common-remove = Remove
common-yes = Yes

# --- Page chrome (ui/, navbar) --------------------------------------------
ui-back-to-admin = Back to the admin panel
ui-back-to-admin-panel = ← Admin panel
ui-back-to-form = Back to the form
ui-close-dialog = Close dialog
ui-err-invalid-redirect = The page could not be reloaded. Go back and try again.
ui-dismiss-alert = dismiss alert
notice-log-in-first = Please <a href="/login">log in</a> first.
services-cross-site-rejected = Cross-site form submission rejected

nav-admin = Admin
nav-permissions = Permissions
nav-analytics = Analytics
nav-rates = Rates
nav-import = Import
nav-export = Export
nav-password = Password
nav-log-out = Log out
nav-login = Login
nav-register = Register
nav-main-menu = main menu
nav-toggle-theme = Toggle dark mode
nav-mobile-menu = mobile menu

# --- Field labels used inside composed messages ----------------------------
label-profile = profile
label-table = table
label-column = column
label-set-name = set name
label-rule-name = rule name
label-validation-set-name = validation set name
label-minimum = Minimum
label-maximum = Maximum
label-warning-threshold = Warning threshold
label-column-name = Column name
label-table-name = Table name
label-linked-table = Linked table
label-column-alias = Column alias
label-profile-name = Profile name

# --- Column badges ---------------------------------------------------------
column-flag-system = system
column-flag-primary-key = primary key
column-flag-nullable = nullable
column-flag-required = required
column-flag-quantity-ledger = quantity ledger
column-flag-half-up = half-up
column-flag-read-only = read only
column-flag-generated = generated
column-flag-generated-from = generated from { $source }

# --- Login / register / change password ------------------------------------
login-title = Sign in
login-username-or-email = Username or email
login-password = Password
login-optional = (optional)
login-button-login = Login
login-no-account = No account yet?
login-error-title = Could not sign in
login-error-identifier-required = Username or email is required
login-error-invalid-token = The server returned an invalid access token

register-title = Register
register-button-register = Register
register-confirm-password = Confirm password
register-have-account = Already have an account?
register-error-title = Could not register
register-success-title = Registration successful. You can sign in now.
register-success-message =
    User ID: { $id }
    Username: { $username }
    Email: { $email }
    Role: { $role }
    Timezone: { $timezone }
    Phone country: { $phone_country }

field-username = Username
field-email = Email
field-timezone = Timezone
field-phone-country = Phone country
field-current-password = Current password
field-new-password = New password
field-confirm-new-password = Confirm new password

# --- React-specific static labels -----------------------------------------
gui-roles-users-and-grants-server-is-authoritative-for-ever = Roles, users, and grants. Server is authoritative for every operation.
gui-grants = Grants
gui-no-access = No access
gui-read-only = Read-only
gui-held-by = Held by
gui-built-in = built-in
gui-no-roles = No roles.
gui-no-users = No users.
gui-start-over = Start over
gui-structural-role-read-is-the-only-thing-it-may-ever-hold = Structural role: read is the only thing it may ever hold.
gui-check-access = Check access
gui-read-only-preview-from-server-authoritative-effective-g = Read-only preview from server-authoritative effective grants. Objects the server does not expose remain unavailable.
gui-subject = Subject
gui-object-or-table = Object or table
gui-action = Action
gui-no-role-is-available-for-grant-inspection = No role is available for grant inspection.
gui-everything = everything
gui-no-grantable-objects-for-this-role-create-tables-first- = No grantable objects for this role. Create tables first or check your permissions.
gui-role-name = Role name
gui-permission-subject = Permission subject
gui-role-or-user = Role or user
gui-permission-object = Permission object
gui-permission-action = Permission action
gui-global-search-across-the-workspace-same-tantivy-index-a = Global search across the workspace — same Tantivy index as the related-record picker. Supports free-text plus
gui-column = %column
gui-data = %data
gui-order-by = %order_by
gui-modifiers-with-a-table-selected = modifiers. With a table selected,
gui-number = :number
gui-opens-that-id-or-visible-position-according-to-record-n = opens that ID or visible position according to Record navigation settings.
gui-query = Query
gui-free-text-search-plus-column-constraints-on-the-server- = Free-text search plus column constraints on the server index. Filter by table to narrow the scope.
gui-choose-a-workspace-on-home-first = Choose a workspace on Home first.
gui-results = Results
gui-prev = Prev
gui-more = More
gui-label = Label
gui-preview = Preview
gui-load-more = Load more
gui-search-e-g-acme-status-active-or-6 = Search… e.g. ACME, %status:active, or :6
gui-search-results = Search results
gui-admin-console-is-available-to-admin-and-superadmin-role = Admin console is available to admin and superadmin roles only. Your role is
gui-ask-an-admin-to-grant-you-access-or-switch-to-an-admin- = Ask an admin to grant you access, or switch to an admin workspace.
gui-profile-tables-columns-shared-tables-live-in = Profile → tables → columns. Shared tables live in
gui-and-are-visible-from-every-profile = and are visible from every profile.
gui-no-profiles = No profiles.
gui-refresh = Refresh
gui-select-a-profile-to-browse-its-tables = Select a profile to browse its tables.
gui-global = global
gui-no-tables-in-this-profile = No tables in this profile.
gui-open-record = Open record
gui-logic = Logic
gui-no-columns = No columns.
gui-user-columns = User columns
gui-pk = pk
gui-ledger = ledger
gui-system-columns = System columns
gui-no-columns-to-display = No columns to display.
gui-actions-respect-the-same-grants-as-web-import-needs = Actions respect the same grants as web — import needs
gui-insert = insert
gui-export-needs = , export needs
gui-read = read
gui-rates-needs = , rates needs
gui-exchange-rates-read = exchange-rates:read
gui-need-to-change-who-can-do-what = Need to change who can do what?
gui-permissions-roles-grants = Permissions → Roles / Grants
gui-is-the-same-matrix-as-web = is the same matrix as web.
gui-open-permissions = Open Permissions
gui-field-validations-reusable-rules-and-sets-choose-a-tabl = Field validations, reusable rules, and sets. Choose a table as
gui-profile-table = profile.table
gui-field-validation = Field validation
gui-reusable-rule = Reusable rule
gui-validation-set = Validation set
gui-saving-applies-the-selected-set-to-this-column-the-indi = Saving applies the selected set to this column; the individual fields below are ignored.
gui-chars = chars
gui-bytes = bytes
gui-display-width = display-width
gui-position-rules-0-3-alphabetic-4-5-one-of-6-regex-0-9 = Position rules: 0-3 | alphabetic; 4,5 | one-of=-,+; 6+ | regex=[0-9]
gui-lock = Lock
gui-apply-set-optional = Apply set (optional)
gui-reusable-rule-names-comma-separated-and-ordered = Reusable rule names, comma separated and ordered
gui-warn-at = Warn at
gui-allowed-values-comma-separated = Allowed values, comma separated
gui-display-mask-e-g = Display mask, e.g. ####-##-##
gui-input-char = Input char
gui-template-char = Template char
gui-unsaved = • Unsaved
gui-working = Working…
gui-next = Next
gui-edit = Edit
gui-new = New
gui-save-next = Save & next
gui-restore-draft = Restore draft?
gui-restore = Restore
gui-filter = Filter
gui-ledger-2 = Ledger
gui-archive = Archive
gui-draft-rebased = Draft rebased
gui-your-choices-are-ready-against-the-latest-server-versio = Your choices are ready against the latest server version. Retry the save when ready.
gui-retry-save = Retry save
gui-this-cannot-be-undone = This cannot be undone.
gui-keep = Keep
gui-existing-refs-keep-this-version = Existing refs keep this version.
gui-auto = [auto]
gui-searching = Searching…
gui-computed-server-derives-on-save = Computed — server derives on save.
gui-pick = Pick…
gui-ledger-preview = Ledger preview
gui-loading-journal = Loading journal…
gui-not-posted = Not posted
gui-this-committed-row-has-no-journal = This committed row has no journal.
gui-save-or-discard-changes-before-viewing-the-committed-le = Save or discard changes before viewing the committed ledger.
gui-accounting-date = Accounting date
gui-source-row = Source row:
gui-no-active-lines = No active lines.
gui-debit = Debit
gui-credit = Credit
gui-balance-cd = Balance (C−D)
gui-record-diagnostics = Record diagnostics
gui-discard-unsaved-changes = Discard unsaved changes?
gui-keep-editing = Keep editing
gui-discard-and-open = Discard and open
gui-review-concurrent-changes = Review concurrent changes
gui-this-record-changed-on-the-server-after-you-opened-it-c = This record changed on the server after you opened it. Choose how to rebase your draft before saving.
gui-no-field-level-differences-were-found-the-latest-server = No field-level differences were found. The latest server version can be used as-is.
gui-your-draft = Your draft
gui-current-server = Current server
gui-keep-2 = Keep:
gui-mine = Mine
gui-server = Server
gui-this-value-is-server-owned-and-will-be-refreshed-automa = This value is server-owned and will be refreshed automatically.
gui-use-server-version = Use server version
gui-apply-choices = Apply choices
gui-archived-version-read-only = Archived version · read only
gui-back-to-tables = Back to tables
gui-search-backed-filter = Search-backed filter…
gui-modified = Modified
gui-focused-field-information = Focused field information
gui-carry-device-local = carry · device-local
gui-logical-type = Logical type
gui-physical-sql = Physical SQL
gui-nullable = Nullable
gui-generated = Generated
gui-generated-from = Generated from
gui-link-target = LINK target
gui-carry-rule = Carry rule
gui-no-workspace-selected = No workspace selected
gui-choose-a-profile-on-home-or-create-one-in-design = Choose a profile on Home, or create one in Design.
gui-catalog = Catalog
gui-no-tables-match = No tables match
gui-clear-filter = Clear filter
gui-inspect = Inspect
gui-open = Open
gui-actions = Actions
gui-open-form = Open form
gui-effective-table-setup = Effective table setup
gui-read-only-summary-for-lookup-scope = Read-only summary for lookup scope
gui-device-carry-rules-are-local-to-this-client-and-are-not = . Device carry rules are local to this client and are not server metadata.
gui-table-and-ownership = Table and ownership
gui-actual-owner = Actual owner
gui-lookup-scope = Lookup scope
gui-owner-unavailable-the-lookup-scope-is-not-assumed-to-ow = Owner unavailable; the lookup scope is not assumed to own this global table.
gui-row-display = Row display
gui-unavailable-profile-metadata-did-not-supply-a-valid-lis = Unavailable — profile metadata did not supply a valid list.
gui-no-row-display-columns-configured = No row-display columns configured.
gui-record-navigation = Record navigation
gui-global-default = Global default
gui-table-override = Table override
gui-effective = Effective
gui-physical-order-then-logical-only-fields = Physical order, then logical-only fields
gui-no-valid-column-metadata-is-available-for-this-table = No valid column metadata is available for this table.
gui-compact-column-list = Compact column list
gui-effective-setup-is-unavailable-for-the-selected-table = Effective setup is unavailable for the selected table.
gui-carry = :carry
gui-no-configurable-fields-for-this-table = No configurable fields for this table.
gui-how-carry-works = How carry works:
gui-auto-not-carried = [auto · not carried]
gui-choose-profile = Choose profile
gui-filter-tables = Filter tables…
gui-configure-how-this-table-behaves-in-record-carry-rules = Configure how this table behaves in Record (carry rules)
gui-read-only-catalog-and-select-runner-streaming-batches-s = Read-only catalog and SELECT runner. Streaming batches, same status line as the web page. Charts use the same ECharts option as
gui-web-src-pages-analytics-ui-rs = web/src/pages/analytics/ui.rs
gui-links = Links:
gui-optional = optional
gui-copy-for-an-external-model = — copy for an external model
gui-same-text-as-the-web-catalog-s-llm-context-block-profil = Same text as the web catalog's LLM context block — profile, rules, and quoted identifiers.
gui-no-tables-in-this-profile-s-analytics-catalog-load-the- = No tables in this profile's analytics catalog. Load the catalog or choose another profile.
gui-single-read-only-select-add-a-limit-unless-the-result-i = Single read-only SELECT. Add a LIMIT unless the result is naturally small. For charts, put the category column first.
gui-chart-option-json-echarts = Chart option JSON (ECharts)
gui-no-rows-run-a-query = No rows. Run a query.
gui-select = SELECT …
gui-provider-health-profile-currency-configuration-and-conv = Provider health, profile currency configuration, and conversion audit trail.
gui-no-batches-loaded-click-refresh = No batches loaded. Click Refresh.
gui-profile-currencies = Profile currencies
gui-accounting-currency = Accounting currency:
gui-no-foreign-currencies-configured-for-this-profile = No foreign currencies configured for this profile.
gui-default-source = Default source
gui-sources = Sources
gui-enable-a-foreign-currency = Enable a foreign currency
gui-conversion-audit = Conversion audit
gui-look-up-why-a-stored-value-carries-the-rate-it-does = Look up why a stored value carries the rate it does.
gui-currency-iso-4217 = Currency (ISO-4217)
gui-record-id = Record id
gui-komp-ac = komp_ac
gui-theme-shadcn = Theme · shadcn
gui-grpc-endpoint = gRPC endpoint
gui-you-example-com = you@example.com
gui-archived-row-search-and-exact-archived-version-opening- = Archived row search and exact archived-version opening. Version scope: archived only.
gui-no-table-selected = No table selected
gui-choose-a-workspace-on-home-then-open-a-table-on-tables- = Choose a workspace on Home, then open a table on Tables. History is per table and versioned.
gui-go-to-tables = Go to Tables
gui-archived-row-search-and-exact-archived-version-opening--2 = Archived row search and exact archived-version opening for
gui-version-scope-archived-only = · version scope: archived only.
gui-search-archived-rows = Search archived rows
gui-same-search-engine-as-search-scoped-to-archived-version = Same search engine as Search, scoped to archived versions. Free-text + column constraints. Opening a version fetches that exact row_revision.
gui-archived-rows-are-immutable-opening-a-version-shows-tha = Archived rows are immutable — opening a version shows that revision, not the latest.
gui-no-archived-rows = No archived rows
gui-version = Version
gui-archived = Archived
gui-unavailable-invalid-id-or-version = Unavailable — invalid ID or version
gui-open-version = Open version
gui-archived-version-preview = Archived version preview
gui-this-is-the-immutable-archived-revision-not-the-current = This is the immutable archived revision, not the current record.
gui-row-id = Row ID
gui-archived-at = Archived at
gui-no-business-fields-are-present-in-this-archived-payload = No business fields are present in this archived payload.
gui-system-fields = System fields
gui-raw-json-diagnostics = Raw JSON diagnostics
gui-go-to-record = Go to Record
gui-search-archived-e-g-inv-001-or-status-archived = Search archived… e.g. INV-001 or %status:archived
gui-update-your-account-password = Update your account password.
gui-choose-a-table-on-tables-open-to-edit-its-design = Choose a table on Tables → Open to edit its design.
gui-in = in
gui-system-table-structural-writes-are-refused-by-the-serve = System table — structural writes are refused by the server.
gui-staged-columns-are-applied-together-removals-expand-to- = Staged columns are applied together; removals expand to their generated companions.
gui-half-up-rounding = Half-up rounding
gui-existing-columns = Existing columns
gui-this-table-contains-rows-additions-are-append-only = This table contains rows: additions are append-only.
gui-renaming-a-column-and-reordering-columns-are-separate-w = Renaming a column and reordering columns are separate writes, so one cannot corrupt the other.
gui-copies-definitions-into-a-new-profile-leave-the-table-l = Copies definitions into a new profile. Leave the table list empty to copy the whole profile.
gui-table-from-invoice-template = Table from invoice template
gui-generates-a-table-family-from-a-typst-invoice-template- = Generates a table family from a Typst invoice template file.
gui-danger-zone = Danger zone
gui-reload = Reload
gui-no-renames-recorded = No renames recorded.
gui-column-name = column_name
gui-generated-aliases-one-generated-display-alias-per-line = Generated aliases: one generated=Display alias per line
gui-new-table-name-optional = New table name (optional)
gui-alias = Alias
gui-target-profile-name = Target profile name
gui-tables-comma-separated-optional = Tables, comma separated (optional)
gui-new-table-name = New table name
gui-path-to-template-typ = /path/to/template.typ
gui-row-display-columns-comma-separated = Row display columns (comma separated)
gui-preview-and-atomically-import-csv-into-the-selected-tab = Preview and atomically import CSV into the selected table. Either all staged rows land or none do — same staging flow as the web import (profile header → table/column headers → typed rows).
gui-import-completed-atomically-re-preview-or-choose-anothe = Import completed atomically. Re-preview or choose another file to import again.
gui-source-file = Source file
gui-atomic-import-either-all-rows-land-or-none-do-the-file- = Atomic import: either all rows land or none do. The file may start with a profile row, then a table row for multi-table files, then the column header.
gui-csv-path = CSV path
gui-browse = Browse…
gui-profile-header = Profile header:
gui-table-header = Table header:
gui-no-data-rows-in-preview = No data rows in preview.
gui-no-preview-yet-click-preview-to-validate-headers-and-se = No preview yet — click Preview to validate headers and see the first rows before importing.
gui-path-to-csv-e-g-tmp-export-csv = Path to CSV… e.g. /tmp/export.csv
gui-row-document-listing-exact-snapshot-version-opening-and = Row-document listing, exact snapshot-version opening, and file export.
gui-choose-a-workspace-on-home-then-open-a-table-on-tables--2 = Choose a workspace on Home, then open a table on Tables to browse its documents.
gui-row-document-listing-exact-snapshot-version-opening-and-2 = Row-document listing, exact snapshot-version opening, and file export for
gui-snapshot-versions-are-immutable-opening-a-version-fetch = Snapshot versions are immutable — opening a version fetches that exact row revision.
gui-json = JSON
gui-exact-snapshot-version-json-non-overwriting-file-export = Exact snapshot/version JSON. Non-overwriting file export via save dialog. Edits are local preview only.
gui-save-snapshot = Save snapshot…
gui-export = Export…
gui-filter-by-label-or-id = Filter by label or id…
gui-open-a-document-to-view-its-exact-snapshot-versioned-ro = Open a document to view its exact snapshot — versioned rows are fetched with that row_revision, not the latest.
gui-theme = Theme
gui-select-a-theme-to-preview-it-immediately-it-is-only-per = Select a theme to preview it immediately. It is only persisted when you save the settings page.
gui-previewing = Previewing
gui-save-changes-to-keep-it-or-discard-to-return-to = . Save changes to keep it, or discard to return to
gui-additional-themes-from-your-local-theme-directory = Additional themes from your local theme directory.
gui-all-themes = All themes
gui-no-themes-match = No themes match.
gui-live-preview = Live preview
gui-typography = Typography
gui-choose-how-text-is-displayed-throughout-the-application = Choose how text is displayed throughout the application.
gui-font-family = Font family
gui-default = Default
gui-sans-serif = Sans-serif
gui-serif = Serif
gui-monospace = Monospace
gui-rendering = Rendering
gui-configure-how-the-application-draws-its-interface = Configure how the application draws its interface.
gui-gpu-renderer = GPU renderer
gui-takes-effect-after-restart = Takes effect after restart
gui-choose-how-the-record-page-numbers-rows-these-settings- = Choose how the Record page numbers rows. These settings are shared with the terminal client through form_navigation.toml.
gui-default-for-all-tables = Default for all tables
gui-id-stable-row-ids-gaps-remain = ID — stable row IDs, gaps remain
gui-position-contiguous-visible-rows = Position — contiguous visible rows
gui-selected-table = Selected table
gui-id-stable-row-ids = ID — stable row IDs
gui-effective-mode = Effective mode:
gui-reopen-the-record-page-to-use-the-updated-mode = . Reopen the Record page to use the updated mode.
gui-select-a-table-first-then-return-here-to-set-its-overri = Select a table first, then return here to set its override.
gui-change-the-grpc-endpoint-test-the-draft-then-save-it-wi = Change the gRPC endpoint, test the draft, then save it with the rest of your settings.
gui-connection-ready = Connection ready
gui-active-endpoint = Active endpoint:
gui-english = English
gui-slovencina = Slovenčina
gui-cestina = Čeština
gui-search-themes = Search themes…
gui-http-1-50051 = http://[::1]:50051
gui-choose-a-workspace-to-browse-its-tables-profiles-are-is = Choose a workspace to browse its tables. Profiles are isolated — tables live inside a profile.
gui-profiles-are-isolated-workspaces-tables-live-inside-a-p = Profiles are isolated workspaces. Tables live inside a profile. Switch profiles to see their catalogs.
gui-no-workspaces-available-yet = No workspaces available yet
gui-create-a-profile-and-its-first-table-in-design-or-creat = Create a profile and its first table in Design or Create table. Shared tables are visible from every profile.
gui-selected = Selected:
gui-open-tables = Open Tables
gui-continue-working = Continue working
gui-recently-opened-exact-records-on-this-device = Recently opened exact records on this device.
gui-next-browse = Next: browse
gui-on-tables-then-open-a-record = on Tables, then open a record.
gui-choose-a-workspace = Choose a workspace
gui-port-of-the-slint-builder-shared-global-new-profile-and = Port of the Slint builder – shared/global, new profile, and validated columns.
gui-shared-globally = Shared globally
gui-create-a-new-profile = Create a new profile
gui-stage-a-column = Stage a column
gui-add-to-draft = Add to draft
gui-add-at-least-one-column = Add at least one column.
gui-generated-column-aliases = Generated-column aliases
gui-optional-one-generated-name-display-alias-pair-per-line = Optional: one generated_name=Display alias pair per line.
gui-row-label-columns-comma-separated-optional = Row label columns, comma separated (optional)
gui-rate-source = Rate source
gui-initial-foreign-currencies-comma-separated = Initial foreign currencies, comma separated
gui-tax-point-date-tax-point-date = tax_point_date=Tax point date
gui-create-or-replace-computed-column-steel-scripts-with-ed = Create or replace computed-column Steel scripts with editor assistance. The server remains the authority for parsing, dependency analysis, and validation.
gui-select-table = Select table
gui-refresh-table = Refresh table
gui-table-logic-is-per-table-pick-a-non-system-table = Table logic is per table. Pick a non-system table.
gui-loading = loading…
gui-stored-scripts-and-the-dependency-allowlists-derived-by = Stored scripts and the dependency allowlists derived by the server.
gui-loading-scripts = Loading scripts…
gui-no-scripts-for-this-table = No scripts for this table
gui-add-one-below-a-script-targets-a-column-and-is-evaluate = Add one below. A script targets a column and is evaluated with the row&apos;s permitted fields in scope.
gui-editing = editing
gui-no-stored-dependencies = No stored dependencies.
gui-editor-diagnostics-and-completions-provide-fast-feedbac = Editor diagnostics and completions provide fast feedback. Saving still sends the unchanged script payload to the server for authoritative validation.
gui-target-column = Target column *
gui-loading-table-columns-and-types = Loading table columns and types…
gui-saving-will-replace-the-existing-script-for = Saving will replace the existing script for
gui-local-diagnostics-catch-editor-level-mistakes-and-can-b = Local diagnostics catch editor-level mistakes and can block obviously incomplete source. The server performs the definitive parse, schema checks, dependency analysis, and save.
gui-optional-purpose-or-maintenance-note = Optional purpose or maintenance note
gui-text-template-preview-and-export-with-current-linked-an = Text-template preview and export with current, linked and related context. Same Typst context as the TUI — current row, linked rows, and related aggregates.
gui-template = Template
gui-typst-template-rendering-backend-hydrates-the-template- = Typst template rendering — backend hydrates the template's declared sources from the current table, linked tables, and related rows. Pick a template file, optionally target a record, then render.
gui-template-file = Template file
gui-record-optional = Record (optional)
gui-output-path = Output path
gui-choose = Choose…
gui-export-output = Export output
gui-clear-preview = Clear preview
gui-preview-truncated-to-8-000-chars-export-to-see-the-full = Preview truncated to 8,000 chars — export to see the full rendered output.
gui-the-backend-renders-the-template-with-the-same-steel-co = The backend renders the template with the same Steel context as the TUI: current row values, hydrated linked rows, and aggregates. Preview is editable before export.
gui-template-path-e-g-path-to-invoice-typ = Template path… e.g. /path/to/invoice.typ
gui-record-id-e-g-42 = Record id — e.g. 42
gui-output-path-e-g-tmp-output-pdf = Output path… e.g. /tmp/output.pdf
gui-preview-will-appear-here-after-rendering-edit-locally-b = Preview will appear here after rendering — edit locally before exporting if needed…
gui-europe-bratislava = Europe/Bratislava
gui-sk = SK
gui-preview-and-safely-export-the-table-to-a-csv-file-non-o = Preview and safely export the table to a CSV file. Non-overwriting safe export (create_new guard, portable filename). Mirrors the web export — same column set and write_csv_record quoting.
gui-profile-and-table-comma-separated-for-multi-table-expor = Profile and table (comma-separated for multi-table export). Defaults to the selected workspace table.
gui-table-s = Table(s)
gui-comma-separated-for-multi-table-export-table-header-row = Comma-separated for multi-table export — table header row is written first, like the import expects.
gui-no-rows-in-this-table = No rows in this table.
gui-destination = Destination
gui-non-overwriting-safe-export-create-new-guard-and-portab = Non-overwriting safe export — create_new guard and portable filename check. Existing file is never overwritten.
gui-directory = Directory
gui-filename = Filename
gui-portable-filename-only-no-path-separators-server-stream = Portable filename only — no path separators. Server streams rows with write_csv_record quoting.
gui-e-g-default = e.g. default
gui-e-g-invoices-or-a-b = e.g. invoices or a,b
gui-export-directory-empty-downloads-komp-ac-exports = Export directory… (empty = Downloads/komp_ac_exports)
gui-export-csv = export.csv
gui-search-commands = Search commands…
gui-k = ⌘K
gui-no-results-try-tables-or-settings = No results. Try “tables” or “settings”.
gui-needs-table = needs table
gui-open-command-palette = Open command palette
gui-go-to-tables-import-admin = Go to… (tables, import, admin)
gui-saved = Saved
gui-foreground = foreground
gui-variantprops = & VariantProps
gui-related-record-picker-type-to-search-supports-column-da = Related-record picker – type to search. Supports %column, %data, %order_by.
gui-select-enter-choose-esc-close = ↑/↓ select · Enter choose · Esc close
gui-workspace-search = Workspace search
gui-search-across-all-tables-in-the-workspace = Search across all tables in the workspace.
gui-no-results = No results.
gui-search-related-records = Search related records…
gui-search-workspace = Search workspace…
gui-k-2 = k
gui-collapsed = : collapsed ?

password-title = Change password
password-button-change = Change password
password-empty-current-hint = For a freshly seeded admin or superadmin account, leave the current password empty.
password-error-title = Could not change password
password-success-title = Password changed
password-changed-message = Your new password is active.

# --- Admin panel (workspace browser) ---------------------------------------
admin-title = Admin panel
admin-eyebrow-workspace = Workspace
admin-description = Browse profiles, tables, and their physical columns. Pick a table to reach what can be done to it.
admin-add-table = Add table
admin-add-logic = Add logic
admin-add-validation = Add validation
admin-add-rule = Add rule
admin-import = Import
admin-export = Export
admin-exchange-rates = Exchange rates
admin-unavailable-title = Admin panel unavailable
admin-forbidden = This account is not allowed to open the admin panel.

admin-profiles = Profiles
admin-global-label = Global
admin-err-unknown-profile = Unknown profile '{ $name }'
admin-err-table-not-in-profile = Table '{ $name }' is not part of the selected profile
admin-err-backend-no-structure = The backend did not return the structure for '{ $name }'
admin-no-profiles-available = No profiles available.
admin-table-count = { $count ->
    [one] { $count } table
   *[other] { $count } tables
}
admin-shared-by-every-profile = shared by every profile
admin-tables-heading = Tables
admin-select-profile-first = Select a profile to see its tables.
admin-no-global-tables = There are no global tables.
admin-no-profile-tables = This profile has no tables of its own.
admin-no-dependencies = No dependencies
admin-depends-on-prefix = Depends on
admin-row-display-prefix = display:
admin-add-columns = Adjust columns
admin-column-presentation = Column aliases
admin-delete-table = Delete table
admin-who-may-use-it = Who may use it
admin-pick-table-hint = Pick a table to add columns to it, delete it, or say who may use it.
admin-new-global-table = New global table
admin-new-table = New table
admin-from-template = From template
admin-copy-profile = Copy profile
admin-rename-history = Rename history
admin-columns = Columns
admin-column-counts = { $user ->
    [one] { $user } user
   *[other] { $user } users
} · { $system ->
    [one] { $system } system
   *[other] { $system } system
}
admin-select-table-inspect = Select a table to inspect its columns.
admin-no-visible-columns = This table has no visible columns.
admin-system-columns-label = System columns · hidden from users

# --- Table definition pages (add columns / presentation / delete / copy / template / history) -
td-add-columns-title = Add columns
td-adjust-table-title = Adjust table
td-presentation-title = Column presentation
td-add-columns-to = Add columns to
td-append-hint = Columns are appended. Nothing that already exists is changed, and the new columns can be indexed as they are added.
td-adjust-table-of = Adjust table
td-adjust-table-hint = This table has no data, so you can add new columns or select existing columns to remove. The change is saved atomically.
td-table-name = Table name
td-table-name-hint = Rename the table here. Links and its definition continue to point to the same table.
td-remove-column = Remove
td-remove-column-aria = Remove { $column }
td-remove-column-confirm = Remove column "{ $column }"? This can't be undone once you save.
td-save-definition = Save table definition
td-rename-column = Column aliases
td-rename-hint = Renames what the column is called, not the physical column underneath, so stored data and scripts are untouched.
td-column-label = Column
td-choose-column = Choose a column
td-current-alias = Current alias
td-new-name = New name
td-rename-button = Rename
td-alias-locked = cannot be renamed
td-order-heading = Column order
td-order-hint = Drag columns into place, then save when the order feels right.
td-drag-column = Drag to reorder
td-order-clean = No unsaved order changes
td-order-unsaved = Unsaved order changes
td-order-reset = Revert
td-order-save = Save order
td-err-invalid-order = The column order changed or is incomplete. Reload it and try again.
td-columns-now = Columns it has now
td-col-column = Column
td-col-type = Type
td-col-notes = Notes
td-scripts = Scripts
td-col-target-column = Target column
td-col-description = Description
td-source = source

td-could-not-add-column = Could not adjust the columns
td-staged = Staged
td-link-alias = Link alias
td-column-name = Column name
td-link-alias-hint = The alias is the column name used to distinguish this relationship.
td-column-type = Column type
td-choose-type = Choose a type
td-fk-link = FKlink
td-temporal-type = Temporal type
td-choose-temporal-type = Choose a temporal type
td-gtin-type = GTIN type
td-choose-gtin-length = Choose a GTIN length
td-referenced-table = Referenced table
td-choose-table = Choose a table
td-group-global = Global
td-group-user = User-created
td-group-system = System-created
td-no-eligible-tables = No eligible tables exist in this scope.
td-currency = Currency
td-rounding = Rounding
td-rounding-none = none
td-rounding-half-up = half-up
td-indexing = Indexing
td-indexed-automatically = Indexed automatically — a link is a foreign key, and the server indexes every one of them.
td-required = Required
td-required-hint = A row must carry a value for it.
td-quantity-ledger = Quantity ledger
td-ql-only = { $types } only.
td-shared-no-quantity-ledger = A shared table keeps no books of its own, so it cannot hold a quantity-ledger column.
td-stage-column = Stage column
td-no-staged-columns = No columns staged yet. Describe one above and press
td-col-name = Name
td-col-indexed = Indexed
td-col-options = Options
td-indexed-automatically-tag = indexed automatically
td-money-exact = exact
td-money-half-up = half-up
td-add-columns-button = { $count ->
    [one] Add { $count } column to the table
   *[other] Add { $count } columns to the table
}

td-eyebrow-table-definition = Table definition
td-columns-count = { $count ->
    [one] { $count } column
   *[other] { $count } columns
}
td-identified-by = identified by
td-its-id = its id
td-depends-on-prefix = depends on
td-acts-on-profile = Everything on this page acts on this profile.
td-global-label = Global — all profiles
td-tab-aria = table actions
td-tab-add-columns = Add columns
td-tab-add-columns-sub = Append new columns
td-tab-adjust-table = Adjust table
td-tab-adjust-table-sub = Add, remove, or replace columns
td-tab-presentation = Presentation
td-tab-presentation-sub = Change aliases and order
td-tab-delete = Delete
td-tab-delete-sub = Drop this table
td-tab-access = Access
td-tab-access-sub = Which roles may read and write it
td-tab-copy = Copy profile
td-tab-copy-sub = Duplicate its structure
td-tab-template = From template
td-tab-template-sub = Create tables from a Typst invoice
td-tab-history = Rename history
td-tab-history-sub = How columns got their names
td-backend-managed-title = Backend-managed
td-backend-managed-hint = This table is the backend's own. Its definition is visible in the <a href="/admin">admin panel</a>, but it can only be changed through the backend's own APIs, so none of the write actions apply to it.

td-could-not-continue = Could not continue
td-done = Done
td-sql-ran = SQL the backend ran
td-delete-title = Delete table
td-delete-table = Delete table
td-delete-hint = Drops the table and its definition, and the profile too when this was its last table. The backend refuses to delete a table that still has rows.
td-links-to = It links to { $tables }.
td-type-to-confirm = Type <code>{ $table }</code> to confirm
td-no-table-chosen = No table chosen
td-pick-table-delete = Pick the table to delete in the <a href="/admin">admin panel</a> first.
td-copy-title = Copy profile
td-copy-into = Copy
td-copy-hint = Copies structure — tables, links and scripts — and no rows. Leave every table unticked to copy the whole profile.
td-new-profile-name = New profile name
td-copy-button = Copy profile
td-template-title = Create from template
td-template-created-tables = Tables created from the template
td-col-table = Table
td-col-collection = Collection
td-col-parent = Parent
td-root = root
td-template-create-heading = Create tables from an invoice template
td-template-hint = Reads the <code>#let komp_ac_fields = (…)</code> contract out of a Typst template. A path that matches an existing table and column becomes a reference to it; anything else becomes a TEXT column to refine later, and every <code>[]</code> becomes a child table.
td-row-display-columns = Row display columns
td-row-display-hint = Comma-separated, and only for the root table.
td-template-source = Template source
td-template-create-button = Create from template
td-history-title = Rename history
td-history-heading = Column rename history
td-history-empty = No column in { $scope } has been renamed.
td-history-empty-this-profile = No column in this profile has been renamed.
td-col-was = Was
td-col-is = Is
td-col-when = When

td-columns-added = { $count ->
    [one] { $count } column added to `{ $table }`.
   *[other] { $count } columns added to `{ $table }`.
}
td-definition-adjusted = `{ $table }` adjusted: { $added } added, { $removed } removed.
td-profile-copied = { $message } — { $tables ->
    [one] { $tables } table
   *[other] { $tables } tables
} and { $scripts ->
    [one] { $scripts } script
   *[other] { $scripts } scripts
} copied.
td-template-tables-created = { $count ->
    [one] { $count } table created from the template.
   *[other] { $count } tables created from the template.
}
td-err-select-table-first = Select a table first.
td-err-profile-gone = Profile `{ $missing }` no longer exists.
td-err-not-a-table = `{ $missing }` is not a table of { $scope }.
td-err-describe-column = Describe at least one column before adding.
td-err-describe-change = Change the table name, select a column to remove, or stage at least one column to add.
td-err-backend-no-columns = The backend did not add the columns.
td-err-backend-no-adjustment = The backend did not adjust the table definition.
td-err-populated-append-only = This table contains data. Existing columns cannot be removed; only new columns can be added.
td-err-choose-rename = Type a new name for the column.
td-err-unknown-column = That column is not part of this table any more. The panel below is the table as it now is.
td-err-backend-no-rename = The backend did not rename the column.
td-err-type-name = Type the table's name exactly to confirm the deletion.
td-err-backend-no-delete = The backend did not delete the table.
td-err-name-profile = Name the profile to copy into.
td-err-backend-no-copy = The backend did not copy the profile.
td-err-template-required = A table name and the template's source are both required.
td-err-backend-no-template = The backend did not create the template's tables.
td-err-permission = Table-management permission is required.
td-unavailable-title = Table definition unavailable

# --- ECB reference rates ---------------------------------------------------
ecb-title = Exchange rates
ecb-heading = ECB reference rates
ecb-description = The importer fetches the ECB's published rates once a day and records every attempt. Conversions read only what it has verified, so coverage is what decides whether a foreign-currency amount can be posted at all.
ecb-unavailable-title = Exchange rates unavailable
ecb-forbidden = Reading exchange-rate data is required to open this page.
ecb-import-attempts = Import attempts
ecb-technical-history = Technical update history
ecb-technical-history-hint = For troubleshooting only. Old failures remain in this audit log even after a later update succeeds.
ecb-no-attempts-hint = The importer has not recorded an attempt. It runs on startup and then daily, so an empty log means the server has not completed a run since this table was created.
ecb-th-result = Result
ecb-th-started = Started
ecb-th-finished = Finished
ecb-th-took = Took
ecb-th-window = Window
ecb-th-observations = Observations
ecb-th-verified-through = Verified through
ecb-batch-succeeded = succeeded
ecb-batch-running = running
ecb-batch-failed = failed
ecb-still-running = still running
ecb-audit-hint = Attempts are an audit record: they cannot be edited or deleted, and a batch that re-fetched a day an earlier one already owned inserts nothing, which is why the new count can be lower than the total.
ecb-import-running = updating now
ecb-postable-lead = Accepted transaction dates
ecb-ordinary-transactions = Regular transactions
ecb-statements-title = Statements and dated balances
ecb-dated-up-to = Through
ecb-ordinary-rate-hint = Converted at the rate published the business day before the transaction.
ecb-statements-rate-hint = Converted at the rate published on that day, or the last business day before it.
ecb-postable-limit-hint = A foreign-currency amount dated after its limit is refused outright until the importer catches up — it is not converted at a stale rate.
ecb-nothing = Nothing.
ecb-no-publication-hint = No publication has ever been verified, so every foreign-currency amount is refused whatever its date.
ecb-verified-through = Verified through
ecb-never = never
ecb-up-to-date = up to date
ecb-behind-count = { $count ->
    [one] { $count } publication day behind
   *[other] { $count } publication days behind
}
ecb-no-coverage = no coverage
ecb-should-reach = Should reach
ecb-last-attempt = Last attempt
ecb-none-recorded = none recorded
ecb-last-success = Last successful update
ecb-none = none
ecb-next-import = Next automatic update
ecb-ready-currencies = Currencies ready:
ecb-latest-problem = Latest problem:
ecb-currencies-on = Currencies on { $date }
ecb-the-covered-day = the covered day
ecb-most-recent-failure = Most recent failure — batch { $batch }, started { $started }:
ecb-no-reason-recorded = no reason was recorded.
ecb-headline-current = Foreign-currency posting is available
ecb-headline-never-ran = Foreign-currency posting is unavailable
ecb-headline-behind = Some foreign-currency records may be blocked
ecb-explanation-current = The required rates are available. No admin action is needed.
ecb-explanation-never-ran = No rate update has succeeded yet. Foreign-currency records cannot be posted.
ecb-explanation-behind = { $count ->
    [one] { $count } publication day is missing.
   *[other] { $count } publication days are missing.
} A conversion dated inside the gap is refused until the importer catches up.
ecb-new-of = { $inserted } new of { $total }
ecb-in = in { $time }
ecb-ago = { $time } ago
ecb-less-than-1s = <1s

# --- Permissions (roles / users / grants) ----------------------------------
perm-eyebrow = Permissions
perm-tabs-aria = permission sections
perm-tab-roles = Roles
perm-tab-roles-sub = Create roles and their inheritance
perm-tab-people = People
perm-tab-people-sub = Give a user a role
perm-tab-access = Access
perm-tab-access-sub = What a role may do
perm-unavailable-title = Permissions unavailable
perm-update-error = Could not update permissions
perm-forbidden = This account manages neither roles nor users.
perm-err-missing-session = Missing session
perm-err-nothing-to-change = Nothing to change: the form carried no permissions.
perm-err-bad-pair = '{ $value }' is not an object|action pair.
perm-err-not-editable-role = '{ $role }' is not a role you may edit.
perm-err-neither-grant-nor-revoke = '{ $value }' is neither grant nor revoke.
perm-err-grant-failed = Granting { $action } on { $object } failed: { $error }
perm-err-revoke-failed = Revoking { $action } on { $object } failed: { $error }
perm-err-bad-starter-access = '{ $value }' is not a starter access level.
perm-role-created-grant-failed = Role '{ $role }' was created, but granting { $action } on { $object } failed: { $error }
perm-role-reason-outranks-you = outranks you
perm-role-reason-built-in = built in
perm-role-reason-still-assigned = still assigned

roles-description = A role is a named set of permissions. People are given roles; roles are given access.
roles-updated-notice = Roles updated. Signed-in sessions stay valid and pick up the change on their next request.
roles-new-heading = New role
roles-new-hint = Inheriting from another role starts the new one with everything that role has, and keeps it in step as that role changes. Starter access is a shortcut for the two common cases; anything narrower is a few clicks on the Access tab.
roles-name = Name
roles-inherits-from = Inherits from
roles-inherits-none = Nothing — starts empty
roles-starter-access = Starter access
roles-access-none = None — grant it on the Access tab
roles-access-read = Read everything
roles-access-full = Read and write everything
roles-create-button = Create role
roles-existing = Existing roles
roles-th-role = Role
roles-th-kind = Kind
roles-th-inherits = Inherits from
roles-th-people = People
roles-th-access = Access
roles-th-remove = Remove
roles-built-in = built in
roles-edit-access = Edit access

users-description = Give a user a role. What that role may do is decided once, on the Access tab.
users-updated-notice = Updated. The person's next request uses the new role; they do not have to sign in again.
users-heading = Users
users-outrank-hint = You can only change someone whose role you outrank — { $editable } of { $total } here.
users-th-user = User
users-th-email = Email
users-th-role = Role
users-th-change = Change role
users-th-reset = Reset password
users-assign = Assign
users-confirm = Confirm
users-reset = Reset

grants-description = What a role may do with the data. Everyone holding the role gets exactly this.
grants-updated-notice = Access updated. It applies to the next request every holder of the role makes.
grants-no-role = No role to edit
grants-no-role-hint = There is no role here you outrank. <a href="/permissions/roles">Create one</a> first.
grants-role-heading = Role
grants-editing = Editing
grants-inherits-prefix = → inherits
grants-inherits-parent = <strong>{ $role }</strong> inherits everything <strong>{ $parent }</strong> has. Inherited access shows below but is changed on the parent.
grants-inherits-none = <strong>{ $role }</strong> inherits from nothing, so what you see below is all it has.
grants-structural-hint = This role designs the system and may never write row data, so only the read column is open.
grants-shortcuts = Shortcuts
grants-shortcuts-hint = These grant the wildcard objects, so they keep covering profiles and tables created later.
grants-full-access-everything = Full access to everything
grants-remove-all-access = Remove all access
grants-everything-everywhere = Everything, everywhere
grants-profile-prefix = Profile:
grants-read-only = Read only
grants-full-access = Full access
grants-clear = Clear
grants-th-object = Object
grants-th-row = Row
grants-cell-unavailable = Not available for this role
grants-cell-direct = Held directly — click to revoke
grants-cell-inherited = inherited: covered by the parent role or a wider grant
grants-cell-grant = Click to grant
grants-all = All
grants-none = None
grants-read-everything-hint = Read on every profile, journal and exchange rate
grants-full-everything-hint = Every action the role may hold, on every profile
grants-remove-all-hint = Revoke every grant this role holds directly
grants-read-only-hint = Read on everything in here
grants-full-access-hint = Every action the role may hold, on everything in here
grants-clear-hint = Revoke everything this role holds directly in here
grants-all-hint = Grant every action available on this object
grants-none-hint = Revoke this object's direct grants
grants-everything-title = Everything
grants-label-all-tables = All tables
grants-note-all-tables = Every table in every profile, including ones added later.
grants-label-all-journals = All journals
grants-note-all-journals = Every profile's accounting journal.
grants-label-all-rates = All exchange rates
grants-note-all-rates = Official rates are imported by the server, so they can only be read.
grants-note-profile-tables = Every table in this profile, including ones added later.
grants-label-journal = Journal
grants-note-journal = This profile's accounting journal.
grants-label-rates = Exchange rates
grants-note-rates = Imported by the server, so read is the only grant.
grants-note-table = This table and its whole template family.

# --- Analytics -------------------------------------------------------------
analytics-title = Analytics
analytics-eyebrow = Reporting
analytics-description = Query the read-only analytics API and chart the result.
analytics-available-data = Available data
analytics-load-hint = Load a profile to see the table and column aliases accepted by analytics SQL.
analytics-profile = Profile
analytics-loading-profiles = Loading profiles…
analytics-load-schema = Load schema
analytics-no-schema = No schema loaded.
analytics-chart = Chart
analytics-chart-bar = Bar
analytics-chart-line = Line
analytics-chart-pie = Pie
analytics-chart-scatter = Scatter
analytics-chart-table = Table
analytics-max-rows = Max rows
analytics-sql = SQL
analytics-sql-placeholder = Load the schema, then choose a starter query or write a SELECT query
analytics-run-query = Run query
analytics-running = Running…
analytics-no-tables = This profile has no analytics tables.
analytics-tables-available = { $count ->
    [one] { $count } table available
   *[other] { $count } tables available
}
analytics-use-starter = Use starter query
analytics-links = Links
analytics-required = required
analytics-llm-context = LLM schema context
analytics-llm-hint = Copy this entire text and include it when asking an LLM to write a query.
analytics-copy-context = Copy context
analytics-copied = Copied
analytics-load-error = Could not load profiles: { $message }
analytics-no-profiles = No profiles available
analytics-choose-profile = Choose a profile…
analytics-sign-in = Sign in to list the profiles you may read.
analytics-err-profile-required = Enter a profile name to load its schema
analytics-err-input-required = Profile name and SQL are required
analytics-err-chart-columns = Charts require at least two result columns
analytics-err-chart-type = Unknown chart type
analytics-not-signed-in = You are not signed in for { $action }.
analytics-action-loading-schema = loading the schema
analytics-action-running-query = running a query
analytics-result-meta = { $rows ->
    [one] { $rows } row
   *[other] { $rows } rows
} in { $elapsed } ms
analytics-result-meta-truncated = { $rows ->
    [one] { $rows } row
   *[other] { $rows } rows
} in { $elapsed } ms (truncated)

# --- Import / export -------------------------------------------------------
transfer-eyebrow = Data transfer
import-title = Import CSV
import-lead = Prepare an import in three steps: choose the table and hand over the file, say where each column of the table takes its value from, then look at the result before anything is written.
import-scope = Scope
import-choose-scope = Choose global or a profile
import-target-tables = Target table
import-choose-table = Choose a table
import-csv-file = CSV file
import-date-format = Date format
import-date-format-yy-mm-dd = YY-MM-DD (26-08-18)
import-date-format-dd-mm-yy = DD-MM-YY (18-08-26)
import-date-format-yyyy-mm-dd = YYYY-MM-DD (2026-08-18)
import-date-format-dd-mm-yyyy = DD-MM-YYYY (18-08-2026)
import-date-format-hint = Used for DATE columns. Jiff expands YY values 69–99 to 1969–1999 and 00–68 to 2000–2068, then normalizes every date before import.
import-csv-data = CSV data
import-csv-format-hint = The first row is normally used as the file's column names. Use UTF-8 CSV with a comma separator and every field in double quotes, for example: "hl","he","s"
import-continue = Continue
import-carried = Importing into { $table } in { $scope }.
import-error-title = Could not import CSV
import-import-rows = Import
import-failure-no-rows-message = Nothing was imported. CSV row { $row } failed.
    Backend: { $error }
import-err-bad-date = CSV row { $row }, column { $column }: “{ $value }” is not a valid { $format } date.
import-success-title = Import complete
import-success-message = Inserted { $inserted ->
    [one] { $inserted } row
   *[other] { $inserted } rows
} into { $table }, from { $source_rows ->
    [one] { $source_rows } prepared row
   *[other] { $source_rows } prepared rows
}.

# --- The import while it runs ----------------------------------------------
import-progress-heading = Importing into { $table }
import-progress-rows = { $inserted } of { $total } rows staged
import-progress-label = Import progress
import-progress-elapsed = Elapsed
import-progress-rate = Speed
import-progress-remaining = Time left
import-progress-rate-value = { $rows } rows/s
import-progress-seconds = { $seconds } s
import-progress-minutes = { $minutes } m { $seconds } s
import-progress-unknown-yet = —
import-progress-hint = The import runs on the server and keeps going even if this page is closed. This card updates every second.
import-progress-gone = This import is no longer being tracked. It either finished more than five minutes ago or was started in another session.
import-progress-done-close = Close
import-err-already-running = An import is already running. Wait for it to finish before starting another one.

# --- Step 2: mapping -------------------------------------------------------
import-mapping-heading = Map CSV columns into { $table }
import-mapping-hint = Nothing is mapped until you choose it. Map the whole file in order, or select CSV columns and drop them on the table column they should start at.
import-mapping-rows = The file holds { $rows } data rows.
import-summary-mapped-short = mapped
import-summary-attention-short = table columns not mapped
import-csv-columns = CSV columns found
import-csv-columns-hint = Click a column, Ctrl/Cmd-click to add more, or Shift-click for a range, then click or drag onto the table column the selection should start at. The small text is the first data value.
import-select-all-columns = Select all
import-clear-selection = Clear selection
import-map-in-order = Map in order
import-clear-all-mappings = Clear all mappings
import-table-columns = Original table columns
import-table-columns-hint = Every table column is shown. Leave a row as “Not mapped” when you intentionally do not want to import it.
import-drag-source = Map CSV column { $column }
import-destination-unmapped = Not mapped — leave empty
import-value-from = Gets values from
import-clear-mapping = Clear
import-th-destination = Table column
import-th-required = Required
import-th-source = Takes its value from
import-th-example = Example
import-th-status = Status
import-source-none = Skip this file column
import-source-column = Column { $position }
import-required-short = required
import-status-mapped = Mapped
import-status-duplicate = Same name appears twice
import-status-unmapped = Not mapped
import-status-near = Looks like
import-status-near-match = Looks like { $column }
import-source-option = { $name } — position { $position }
import-source-unnamed = position { $position }
import-back-to-source = Back to the file
import-to-preview = Prepare and preview

# --- Step 3: preview -------------------------------------------------------
import-preview-heading = Prepared import for { $table }
import-summary-rows = Source rows
import-summary-columns-used = Mapped table columns
import-summary-ignored = Ignored source columns
import-summary-empty = Unmapped table columns sent empty
import-summary-missing-required = Not filled in by this import, and declared NOT NULL by the table: { $columns }. If those columns have no default, the server will refuse the rows.
import-preview-more-rows = { $rows } further rows are prepared and not shown here.
import-prepared-csv = The prepared CSV
import-prepared-csv-hint = This is the file that gets imported, and the same file the download hands over.
import-download-prepared = Download prepared CSV
import-back-to-mapping = Back to the mapping

# --- Refusals --------------------------------------------------------------
import-err-select-profile = Select a scope.
import-err-tables-required = Select a target table.
import-err-csv-required = Choose a CSV file or paste CSV data.
import-err-unknown-profile = Unknown scope.
import-err-tables-not-in-profile = The target table does not belong to the selected scope.
import-err-missing-structure = The backend omitted a requested table structure.
import-err-no-importable-columns = Table '{ $table }' has no columns an import can write into.
import-err-csv-row = Row { $row }: { $error }
import-err-row-width = Every row must hold as many values as the header. The header has { $expected } and a later row has { $found }.
import-err-no-data-rows = The file needs a header row and at least one data row under it.
import-err-mapping-empty = No column of the table is mapped, so there is nothing to import.
import-err-source-used-twice = Source column '{ $name }' at position { $position } is used for two table columns. A source column can fill one table column only.
import-err-destination-used-twice = Table column '{ $column }' is mapped more than once. A table column can receive one source column only.
import-err-source-position-missing = Column '{ $column }' is set to take position { $position }, and the file only has { $positions }. Prepare the mapping again.
import-err-destination-missing = A mapped column no longer exists in table '{ $table }', or is no longer one an import can write into. Prepare the mapping again.
import-err-missing-type = Missing type for column '{ $column }'
import-err-permission = Import permission is required. A table also needs insert permission before it can be loaded.
import-err-unterminated-quote = CSV contains an unterminated quoted value.
import-err-strict-csv = Invalid CSV format. Every field must be enclosed in double quotes, fields must be separated by commas, and each record must stay on one line.
import-err-empty = CSV is empty.
import-err-bad-boolean = Invalid boolean value '{ $value }'
import-err-bad-integer = Invalid integer value '{ $value }'

export-title = Export CSV
export-lead = The download is generated from live table data through gRPC.
export-scope = Scope
export-choose-scope = Choose global or a profile
export-tables = Table
export-choose-table = Choose a table
export-include-system = Include system columns
export-include-system-hint = Adds id, deleted and row_revision to the file. An import ignores them.
export-error-title = Could not export CSV
export-download = Download CSV
export-err-select-profile = Select a scope.
export-err-tables-required = Select a table.
export-err-unknown-profile = Unknown scope.
export-err-tables-not-in-profile = The table does not belong to the selected scope.
export-err-missing-structure = The backend omitted a requested table structure.
export-err-negative-count = The backend returned a negative row count.
export-err-range = The export exceeds the supported row-position range.
export-err-permission = Export permission is required. A table also needs read permission before it can be downloaded.

# --- Add logic -------------------------------------------------------------
add-logic-title = Add logic
add-logic-eyebrow = Computed column
add-logic-lead = Create or update a Steel script through the existing table-script service.
add-logic-table = Table
add-logic-choose-table = Choose a table
add-logic-name = Logic name
add-logic-target-column = Target column
add-logic-script = Steel expression
add-logic-description = Description
add-logic-error-title = Could not save the logic
add-logic-save = Save logic
add-logic-success-title = Logic saved
add-logic-saved = Script #{ $id } was saved.
add-logic-saved-warnings = Script #{ $id } was saved. Warnings: { $warnings }
add-logic-err-select-table = Select a target table.
add-logic-err-target-column = Enter the target column.
add-logic-err-script = Enter a Steel expression.
add-logic-err-script-paren = The Steel expression must start with `(`.
add-logic-err-permission = Script-management permission is required.

# --- Add table builder -----------------------------------------------------
add-table-title = Add table
add-table-eyebrow = Table definition
add-table-lead = Choose whether the table belongs to one profile or is available to all profiles, then add its columns. After creation, you can assign the initial role permissions.
builder-err-title = Could not create the table
builder-err-permission = Table-management permission is required.
builder-err-backend-no-create = The backend did not create the table.
builder-could-not-continue = Could not continue
builder-draft-updated = Draft updated
builder-table-details = Table details
builder-scope-question = Where should this table be available?
builder-scope-profile = One profile
builder-scope-profile-hint = Only the selected profile can use this table.
builder-scope-global = All profiles
builder-scope-global-hint = Every profile can use this shared table.
builder-which-profile = Which profile?
builder-choose-profile = Choose a profile
builder-new-profile = New profile…
builder-new-profile-name = New profile name
builder-accounting-currency = Accounting currency
builder-accounting-currency-hint = The selected initial rate source must publish a direct quote between this currency and every initial foreign currency. Additional sources and currencies can be added later.
builder-table-name = Table name
builder-add-column-heading = Add a column
builder-add-column-button = Add column
builder-shared-table-hint = A shared table keeps no books of its own, so ACCOUNTING, ACCOUNTING_TRANSFER and quantity-ledger columns are not offered here — each of them posts to one profile's ledger.
builder-compound-intro = is a definition row, not a column of its own. Adding it gives the table:
builder-inherits-currency-hint = kept in the currency and rounding chosen above
builder-account-system-hint = system column — the account each row is posted to, written as <code>account</code>
builder-rename-generated-hint = Each of these can be given a name of your own under <em>Rename generated columns</em> once the row is added; leave a field empty to keep the name shown here.
builder-reserved-hint = These names are reserved: no column of your own may use them, and the table may hold only one <code>{ $type }</code>. They land where this row sits in the column list, and can be moved with it.
builder-columns-heading = Columns
builder-no-columns = No columns yet. Describe one above and press
builder-columns-order-hint = Columns are created in this order. Use the arrows to move one.
builder-th-order = Order
builder-th-name = Name
builder-th-type = Type
builder-th-indexed = Indexed
builder-th-options = Options
builder-move-up = Move { $name } up
builder-move-down = Move { $name } down
builder-renamed-to = renamed to { $alias }
builder-rename-generated = Rename generated columns
builder-rename-generated-hint2 = These columns come from the definition rows above. Give one a name of your own, or leave it empty to keep the name shown.
builder-rename-aria = Rename { $name }
builder-apply-names = Apply names
builder-row-display = Row display columns
builder-row-display-hint = What identifies a row to users, in the order chosen. Pick <code>id</code> to clear the list.
builder-preview = Table definition preview
builder-preview-th-column = Column
builder-preview-th-type = Type
builder-preview-th-options = Options
builder-preview-th-source = Source
builder-preview-primary-key = primary key
builder-preview-default-false = default false
builder-preview-not-null-1 = not null, default 1
builder-preview-current-time = current time
builder-preview-account-option = not null, → accounts, written as { $field }
builder-option-indexed = indexed
builder-create-table = Create table
builder-status-generated-keep = The generated columns keep their own names.
builder-status-generated-one = 1 generated column renamed.
builder-status-generated-many = { $count } generated columns renamed.

draft-err-profile-name = Enter a name for the new profile.
draft-err-table-conflict-global = A table named `{ $name }` already exists. A shared table's name has to be free in every profile.
draft-err-table-conflict = A table named `{ $name }` already exists in profile `{ $profile }`, or is shared by every profile.
draft-err-no-columns = Add at least one column before saving.
draft-err-ragged-columns = The posted column data is incomplete: { $posted } columns were sent, but only { $kept } carry every field. Each column needs a name, type, indexing, quantity-ledger, required, rounding and currency value.
draft-err-alias-taken = Alias `{ $alias }` for generated column `{ $source }` is already taken by another column.
draft-err-accounting-currency = Accounting currency must be a three-letter ISO-4217 code

schema-status-column-added = Column `{ $name }` added.
schema-status-column-removed = Column `{ $name }` removed.
schema-status-column-moved-up = Column `{ $name }` moved up.
schema-status-column-moved-down = Column `{ $name }` moved down.

schema-err-both-name-type = Both a column name and a column type are required.
schema-err-creation-only = A { $type } column can only be chosen while the table is being created.
schema-err-column-exists = A column named `{ $name }` already exists.
schema-err-generated-exists = `{ $type }` generates a column named `{ $generated }`, and the table already has one.
schema-err-ql-types = Quantity-ledger columns must use { $types }
schema-err-column-ql-types = Column `{ $name }`: quantity-ledger columns must use { $types }
schema-err-column-prefix = Column `{ $name }`: { $error }
schema-err-link-not-valid = `link` is not a valid field type.
schema-err-link-target-needed = `link` needs a referenced table.
schema-err-generated-type = `{ $type }` is a column type the backend generates itself.
schema-err-invalid-type = `{ $type }` is not a valid field type.
schema-err-account-link = The account relationship is built into ACCOUNTING and cannot be declared as a link.
schema-err-link-self = Link `{ $column }` cannot point at the table being created.
schema-err-column-gone = That column no longer exists.
schema-err-link-indexed = Link `{ $name }` is indexed automatically and cannot be indexed again.
schema-err-definition-indexed = `{ $name }` is a definition row, not a column, so it cannot be indexed.
schema-err-currency-only = Column `{ $name }`: a currency belongs only to a column type that requires one.
schema-err-name-twice = `{ $name }` names more than one of this table's columns.
schema-err-currency-code = Currency must be a three-letter ISO-4217 code
schema-err-profile-only-type = A shared table cannot use { $type }: it posts to one profile's books, and a shared table belongs to every profile.
schema-err-shared-ql = Column `{ $name }`: a shared table cannot keep a quantity ledger, which belongs to one profile.
schema-err-profile-reserved = That profile name is reserved by PostgreSQL.
schema-err-table-name-too-long = Table name cannot be longer than { $limit } characters, because the indexes on its columns are named after it.
schema-err-table-name-reserved = `{ $name }` is the name of a table every profile is given, so it cannot be reused.

error-identifier-empty = { $label } cannot be empty.
error-unknown = An unexpected error occurred.
error-identifier-whitespace = { $label } cannot start or end with a space.
error-identifier-underscore = { $label } cannot start with an underscore.
error-identifier-number = { $label } cannot start with a number.
error-identifier-too-long = { $label } cannot be longer than { $limit } characters.
error-identifier-charset = { $label } may only use lowercase letters, digits and underscores.
error-table-name-charset = { $label } may only use ASCII letters, digits, underscores and hyphens.
error-table-name-boundary = { $label } must start and end with a letter or number.
error-alias-charset = { $label } must contain a letter, number, punctuation mark or non-emoji symbol, and cannot contain control characters.
error-alias-too-long = { $label } cannot be longer than { $limit } UTF-8 bytes.
error-identifier-reserved = { $label } uses a reserved name.
error-not-connected = Not connected. Sign in and try again.
error-not-authenticated = Your session is not authenticated. Sign in again.
error-record-id-positive = Record ID must be greater than zero.
error-record-position-positive = Record position must be greater than zero.
error-record-id-invalid = Invalid record ID: { $value }
error-record-position-invalid = Invalid record position: { $value }
error-navigation-mode-unknown = Unknown record navigation mode: { $value }
error-navigation-no-record-id = Navigation returned no record ID.
error-navigation-invalid-response = Navigation returned an invalid response.
error-data-object-required = Record data must be an object.
error-csv-path-required = Choose a CSV file first.
error-csv-empty = The CSV file is empty.
error-csv-missing-header = The CSV is missing its table or column header after the profile row.
error-csv-header-no-match = The CSV header does not match any profile or table. Select a target first or include a profile header row.
error-export-preview-target-required = Choose a profile and table to preview the export.
error-export-target-required = Choose a profile and table to export.
error-profile-required = Choose a profile.
error-filename-required = Enter a filename.
error-filename-path = Enter a filename without a directory path.
error-username-required = Enter a username.
error-role-required = Select a role.
error-table-not-found = The table was not found.
error-journal-id-invalid = The journal ID is invalid.
error-settings-object-required = The settings update has an invalid format.
error-config-directory-unavailable = The configuration directory is unavailable.
error-navigation-mode-unavailable = The record navigation mode is unavailable.
error-select-table-first = Select a table first.
error-navigation-mode-override = Navigation mode must be inherit, ID, or position.
error-navigation-mode-default = Navigation mode must be ID or position.
error-endpoint-empty = The gRPC endpoint cannot be empty.
error-endpoint-http = Enter an HTTP or HTTPS gRPC endpoint.
error-theme-empty = Select a theme.

# --- Add validation --------------------------------------------------------
validation-eyebrow = Validation
validation-library-eyebrow = Global validation library
validation-field-title = Add field validation
validation-field-lead = Attach validation to one column of one table.
validation-rule-title = Add reusable validation rule
validation-rule-lead = A named rule that validation sets can compose, independent of any table.
validation-set-title = Add validation set
validation-set-lead = Compose an ordered set from existing reusable rule names.
validation-profile = Profile
validation-table = Table
validation-column = Column
validation-apply-set = Apply named validation set instead
validation-apply-set-placeholder = Leave empty to save the rules below
validation-error-title = Could not save validation
validation-success-title = Validation saved
validation-save = Save validation
validation-rule-name = Rule name
validation-description = Description
validation-save-rule = Save rule
validation-set-name = Set name
validation-reusable-rules = Reusable rules
validation-reusable-rules-hint = Comma-separated and applied in this order.
validation-save-set = Save set
validation-position-rules = Position rules
validation-position-rules-hint = One per line: position | constraint. Positions: 0, 0-3, 4+, or 1,3,5. Constraints: alphabetic, numeric, alphanumeric, exact=x, one-of=a,b, regex=…
validation-pattern-description = Pattern description
validation-min-length = Minimum length
validation-max-length = Maximum length
validation-warn-at = Warning threshold
validation-count-mode = Count mode
validation-count-chars = Characters
validation-count-bytes = Bytes
validation-count-display-width = Display width
validation-allowed-values = Allowed values
validation-display-mask = Display mask
validation-mask-input-char = Mask input character
validation-mask-template-char = Mask template character
validation-required = Required
validation-allow-empty = Allow empty
validation-case-insensitive = Case insensitive
validation-external = External validation
validation-lock = Lock configuration
validation-err-at-least-one-rule = Enter at least one reusable rule name.
validation-err-enter = Enter a { $label }.
validation-err-non-negative = { $label } must be a non-negative integer.
validation-err-min-max = Minimum cannot be greater than maximum.
validation-err-pattern-line = Pattern line { $line } must use `position | constraint`.
validation-err-range-start = Pattern range start cannot exceed its end.
validation-err-bad-position = Invalid pattern position '{ $value }'.
validation-err-bad-constraint = Unknown character constraint '{ $value }'.
validation-err-permission = Validation-management permission is required.

# Exchange-rate administration workspace
rates-title = Conversion rates
rates-eyebrow = Admin workspace
rates-description = Configure profile currencies, inspect audit evidence, and monitor providers.
rates-updated = Conversion rates updated
rates-could-not-continue = The operation could not be completed
rates-sections = Conversion-rate workspace sections
rates-tab-configuration = Configuration
rates-tab-configuration-sub = Currencies and providers
rates-tab-evidence = Evidence
rates-tab-evidence-sub = Inspect a stored result
rates-tab-providers = Availability
rates-tab-providers-sub = Status and updates
rates-profile-configuration = Profile configuration
rates-no-profiles = No accounting profiles are available.
rates-profile = Profile
rates-accounting-currency = Accounting currency
rates-immutable = fixed after profile creation
rates-configured-currencies = Foreign currencies
rates-registered-providers = Available providers
rates-no-foreign-currencies = No foreign currency has been configured for this profile yet.
rates-foreign-currency = Foreign currency
rates-default-provider = Default provider
rates-providers = Providers
rates-coverage = Verified coverage
rates-ready = Ready
rates-importing = Coverage incomplete
rates-make-default = Make default
rates-add-binding = Add currency provider
rates-append-only-hint = Configuration is append-only: add another provider or make an existing provider the default. Existing bindings are not replaced.
rates-provider = Provider
rates-choose-provider = Choose a provider
rates-make-default-now = Use this provider for future conversions
rates-reason = Reason
rates-rate-date = Applied rate date
rates-evidence-lookup = Evidence lookup
rates-evidence-hint = Look up the exact conversion history for one table cell and its revisions.
rates-table = Table
rates-record-id = Record ID
rates-column = Column
rates-find-evidence = Find evidence
rates-no-exchange = This cell does not contain an exchange-rate conversion.
rates-no-evidence = The cell is exchange-enabled, but no conversion evidence was recorded.
rates-revision = Row revision
rates-conversion = Conversion
rates-created = Recorded at
rates-more-evidence = More evidence exists; narrow the lookup or use the API cursor to continue.
rates-provider-health = Can foreign-currency records be posted?
rates-provider-health-hint = Current availability and the latest successful automatic update.
rates-unavailable-title = Conversion rates are unavailable
rates-err-profile-missing = The selected profile no longer exists. The first available profile is shown instead.
rates-err-record-id = Record ID must be a positive whole number.
rates-configuration-added = Added provider { $source } for { $currency }.

# --- React/Tauri client chrome --------------------------------------------
common-back = Back

common-dismiss = Dismiss

common-discard = Discard

common-save = Save

common-saving = Saving…

common-loading = Loading…

common-retry = Retry

nav-home = Home

nav-tables = Tables

nav-record = Record

nav-search = Search

nav-documents = Documents

nav-history = History

nav-print = Print

nav-design = Design

nav-create-table = Create table

nav-table-logic = Table logic

nav-validations = Validations

nav-workspace = Workspace

nav-data-reports = Data & Reports

nav-management = Management

nav-settings = Settings

nav-sign-out = Sign out

nav-signed-in-as = Signed in as { $username }

nav-account-menu = Account menu for { $username }

nav-expand-sidebar = Expand sidebar

nav-collapse-sidebar = Collapse sidebar

nav-open = Open navigation

nav-close = Close navigation

nav-item-settings = { $item } settings

app-loading = Loading…

app-grants = { $count ->
    [one] { $count } grant
   *[other] { $count } grants
}

app-access-denied = You do not have access to this section

app-access-denied-help = Ask an admin to grant your role the required permission, or sign in as a role that holds it.

app-role-permissions = Role: { $role } · permissions: { $count }

app-go-home = Go to Home

login-hero-title = A calm workspace for real-world data.

login-hero-description = Connect to your backend, choose a workspace, and get work done without the command line.

login-welcome = Welcome back

login-description = Sign in to your komp_ac workspace.

login-password-placeholder = Your password (optional)

login-create-account = Create account

login-signing-in = Signing in…

login-backend = Backend connection

login-connecting-server = Connecting to your server…

login-server-unreachable = The server is not reachable yet.

login-connecting = Connecting…

login-server = Server: { $endpoint } · { $status }

register-description = Set up access for your team’s workspace.

register-button = Create account

register-creating = Creating…

register-back-login = Back to sign in

settings-title = Settings

settings-description = Adjust preferences locally, then save them together to config.toml.

settings-tab-appearance = Appearance

settings-tab-record = Record

settings-tab-connection = Connection

settings-tab-language = Language

settings-tab-account = Account

settings-save-changes = Save changes

settings-loading = Loading configuration…

settings-unavailable = Configuration unavailable.

settings-unsaved = Unsaved changes — your current edits have not been written to disk.

settings-saved = All configuration changes are saved.

settings-language-description = Choose the language used by the application after settings are saved.

settings-account = Account

settings-account-description = Signed in as { $username } · { $role }

settings-change-password = Change password

settings-change-password-description = Requires current password confirmation.

# --- React state, validation, and notification messages -------------------
msg-the-shared-profile = the shared profile
msg-profile-s = profile(s) ·
msg-no-shared-profile-detected = no shared profile detected
msg-tables = tables
msg-select-a-profile = Select a profile
msg-no-dependencies = no dependencies
msg-select-a-table = Select a table
msg-choose-a-profile = Choose a profile
msg-a-chart-needs-at-least-two-columns-category-and-value = A chart needs at least two columns — category and value.
msg-failed-to-load-echarts = Failed to load ECharts
msg-loading = Loading…
msg-load-catalog = Load catalog
msg-table-s-available-click-a-column-to-insert-its-quoted-i = table(s) available · click a column to insert its quoted identifier into the SQL box
msg-columns = columns
msg-llm-context = LLM context
msg-running = Running…
msg-run-query = Run query
msg-row-s = row(s) ·
msg-column-s = column(s)
msg-showing-first-500-of = Showing first 500 of
msg-rows = rows.
msg-column-names-start-with-a-lowercase-letter-and-contain- = Column names start with a lowercase letter and contain lowercase letters, digits, or underscores.
msg-choose-another-table-as-the-link-target = Choose another table as the link target.
msg-money-and-accounting-columns-require-a-three-letter-cur = Money and accounting columns require a three-letter currency.
msg-only-money-and-accounting-columns-take-a-currency = Only money and accounting columns take a currency.
msg-column-staged = Column staged.
msg-invalid-or-reserved-table-name = Invalid or reserved table name.
msg-choose-or-enter-a-valid-profile-name = Choose or enter a valid profile name.
msg-add-at-least-one-column = Add at least one column.
msg-a-new-profile-requires-a-three-letter-accounting-curren = A new profile requires a three-letter accounting currency.
msg-shared-tables-cannot-contain-profile-accounting-column- = Shared tables cannot contain profile-accounting column types.
msg-columns-2 = Columns (
msg-creating = Creating…
msg-create-table = Create table
msg-current-password-is-required = Current password is required
msg-new-password-must-be-at-least-8-characters = New password must be at least 8 characters
msg-passwords-do-not-match = Passwords do not match
msg-new-password-must-differ-from-the-current-password = New password must differ from the current password
msg-password-changed = Password changed
msg-saving = Saving…
msg-change-password = Change password
msg-column-names-are-lowercase-letter-first-then-letters-di = Column names are lowercase: letter first, then letters, digits, underscores.
msg-a-link-needs-the-name-of-the-table-it-points-at = A link needs the name of the table it points at.
msg-money-columns-need-a-three-letter-iso-4217-currency-cod = MONEY columns need a three-letter ISO-4217 currency code.
msg-only-money-columns-take-a-currency = Only money columns take a currency.
msg-selected-column-for-removal-no-longer-exists-reload-and = Selected column for removal no longer exists — reload and try again.
msg-stage-an-addition-removal-or-table-rename-first = Stage an addition, removal, or table rename first.
msg-system-tables-cannot-be-modified = System tables cannot be modified.
msg-a-table-containing-rows-is-append-only-removals-and-ren = A table containing rows is append-only — removals and renames are not allowed.
msg-the-alias-is-empty-too-long-or-contains-unsupported-cha = The alias is empty, too long, or contains unsupported characters.
msg-this-column-cannot-be-renamed = This column cannot be renamed.
msg-saved = Saved.
msg-order-saved = Order saved.
msg-system-tables-cannot-be-deleted = System tables cannot be deleted.
msg-designing = Designing
msg-contains-rows-append-only = contains rows — append-only
msg-empty-table = empty table
msg-system-table-read-only = · system table (read-only)
msg-staged-additions = Staged additions (
msg-applying = Applying…
msg-apply-structural-changes = Apply structural changes
msg-profile-names-follow-the-same-lowercase-rules = Profile names follow the same lowercase rules.
msg-working = Working…
msg-copy-profile = Copy profile
msg-table-name-required = Table name required
msg-invoice-template-tables-generated = Invoice template tables generated.
msg-the-template-was-refused = The template was refused.
msg-generate = Generate
msg-deleting = Deleting…
msg-delete-this-table = Delete this table
msg-choose-a-workspace-and-table-first-home-tables-open = Choose a workspace and table first (Home → Tables → Open).
msg-item-s = item(s)
msg-load-documents = Load documents
msg-v = v
msg-no-documents-load-to-fetch = No documents. Load to fetch.
msg-no-documents-match-the-filter = No documents match the filter.
msg-snapshot = Snapshot
msg-profile-and-table-are-required-for-preview = Profile and table are required for preview
msg-preview-is-empty-table-has-no-rows = Preview is empty — table has no rows.
msg-profile-and-table-are-required-for-export = Profile and table are required for export
msg-choose-a-directory = Choose a directory
msg-filename-is-required = Filename is required
msg-include-system-columns-id-deleted-row-revision = Include system columns (id, deleted, row_revision)
msg-total-row-s = total row(s)
msg-raw-preview-lines = Raw preview lines (
msg-archived-row-s = archived row(s)
msg-searching = Searching…
msg-search = Search
msg-searching-archived-rows = Searching archived rows…
msg-no-archived-rows-yet = No archived rows yet
msg-no-archived-rows-match-this-query = No archived rows match this query.
msg-archive-a-record-on-the-record-page-to-see-it-here-then = Archive a record on the Record page to see it here, then search to find it.
msg-preview-unavailable = Preview unavailable:
msg-the-exact-record-response-did-not-contain-the-requested = The exact record response did not contain the requested row ID.
msg-the-saved-record-metadata-is-malformed = The saved record metadata is malformed.
msg-profile-s-2 = profile(s)
msg-text-xs-text-destructive = text-xs text-destructive
msg-text-xs-text-muted-foreground = text-xs text-muted-foreground
msg-unavailable-or-stale = Unavailable or stale
msg-current = Current
msg-checking = Checking…
msg-retry = Retry
msg-open = Open
msg-choose-a-csv-file-first = Choose a CSV file first.
msg-preview-is-empty-check-the-csv-and-its-header-rows = Preview is empty — check the CSV and its header rows.
msg-tables-2 = Tables:
msg-table-s-detected = table(s) detected
msg-preview = Preview
msg-importing = Importing…
msg-import-atomically = Import atomically
msg-row-s-shown = row(s) shown
msg-first = · first
msg-data-rows = data rows
msg-choose-a-table = Choose a table.
msg-choose-a-target-column = Choose a target column.
msg-the-selected-table-no-longer-exists = The selected table no longer exists.
msg-existing-scripts = Existing scripts
msg-script-s = script(s)
msg-create-logic = Create logic
msg-loading-columns = Loading columns…
msg-choose-a-target-column-2 = Choose a target column
msg-target-column = Target column
msg-submit-blocked-locally = Submit blocked locally:
msg-save-replacement = Save replacement
msg-save-logic = Save logic
msg-inherited-cannot-toggle-here = inherited – cannot toggle here
msg-click-to-toggle = click to toggle
msg-not-grantable = not grantable
msg-unavailable-cannot-inspect = Unavailable — cannot inspect
msg-create-role = Create role
msg-role-s = role(s)
msg-inherits = inherits
msg-you-do-not-outrank-this-user = You do not outrank this user
msg-reset = Reset
msg-inherits-every-grant-of = Inherits every grant of
msg-role = Role ·
msg-user = User ·
msg-no-role = no role
msg-loading-objects = Loading objects…
msg-no-inspectable-objects = No inspectable objects
msg-object-or-table = Object or table
msg-loading-the-grant-matrix-for = Loading the grant matrix for
msg-the-current-role = the current role
msg-could-not-load-the-grant-matrix = Could not load the grant matrix
msg-choose-a-template-file = Choose a template file
msg-render-a-preview-first = Render a preview first
msg-choose-an-output-path = Choose an output path
msg-rendering = Rendering…
msg-render-preview = Render preview
msg-provider-health = Provider health —
msg-provider-status-has-not-been-loaded-yet = Provider status has not been loaded yet.
msg-last-success = Last success:
msg-covered-currencies = Covered currencies:
msg-verified = · verified
msg-refresh = Refresh
msg-a-currency-is-its-three-letter-iso-4217-code = A currency is its three-letter ISO-4217 code.
msg-choose-a-rate-provider = Choose a rate provider.
msg-enable = Enable
msg-a-record-id-is-a-positive-number = A record id is a positive number.
msg-choose-a-profile-first = Choose a profile first.
msg-find-evidence = Find evidence
msg-the-latest-server-row-did-not-include-a-valid-revision = The latest server row did not include a valid revision.
msg-stale-search-hit = Stale search hit
msg-that-linked-record-is-archived-or-no-longer-available-s = That linked record is archived or no longer available. Search again to select a current record.
msg-the-server-returned-an-invalid-inserted-row-id = The server returned an invalid inserted row ID.
msg-archived-versions-are-read-only-and-cannot-use-record-n = Archived versions are read only and cannot use record navigation.
msg-unsaved-changes-save-or-discard-first = Unsaved changes — save or discard first.
msg-this-row-was-opened-by-id-but-its-ordinal-position-is-u = This row was opened by ID, but its ordinal position is unavailable. Reopen the table normally to use position navigation.
msg-unsaved-changes-save-or-discard-before-changing-the-fil = Unsaved changes — save or discard before changing the filter.
msg-unsaved-changes-save-or-discard-before-clearing-the-fil = Unsaved changes — save or discard before clearing the filter.
msg-unsaved-changes-save-or-discard-before-deleting-this-re = Unsaved changes — save or discard before deleting this record.
msg-cannot-open-the-selected-record = Cannot open the selected record.
msg-cannot-open-a-record-without-a-valid-profile-table-and- = Cannot open a record without a valid profile, table, and row ID.
msg-go-to-definition-unavailable-for-this-field = Go-to-definition unavailable for this field.
msg-no-table-selected = No table selected.
msg-loading-form = Loading form…
msg-no-record-loaded = No record loaded.
msg-filtered = FILTERED ·
msg-first-2-000 = · first 2,000
msg-hide = Hide
msg-more = More
msg-read-only = · read only
msg-discard = Discard
msg-cancel = Cancel
msg-a-locally-saved = A locally saved
msg-draft-is-available = draft is available.
msg-save-or-discard-the-draft-before-viewing-its-committed- = Save or discard the draft before viewing its committed ledger.
msg-save-or-discard-the-draft-before-deleting-this-record = Save or discard the draft before deleting this record.
msg-delete-record = Delete record #
msg-permanently = permanently?
msg-archive-version = Archive version #
msg-no-fields = No fields
msg-locked = · locked
msg-new = New
msg-focus-archived-version-is-read-only = ↑↓ focus · archived version is read only
msg-focus-enter-edit-tab-shift-tab-next-previous-editable-f = ↑↓ focus · Enter edit · Tab/Shift+Tab next/previous editable field · Esc cancel · Ctrl/Cmd+S save — validation, scripts, and Steel computed stay active underneath. Carry is configured on Tables → Settings.
msg-committed-posting-for = Committed posting for
msg-record = record #
msg-unnamed-journal = Unnamed journal
msg-closed = Closed
msg-debit = Debit
msg-no-account = No account
msg-original = Original
msg-opening-another-record-will-replace-the-editor-the-loca = Opening another record will replace the editor. The local draft snapshot will remain available to restore.
msg-username-must-be-at-least-3-characters-letters-digits = Username must be at least 3 characters (letters, digits, _ . -)
msg-enter-a-valid-email-address = Enter a valid email address
msg-password-must-be-at-least-8-characters = Password must be at least 8 characters
msg-timezone-is-required-e-g-europe-bratislava = Timezone is required (e.g. Europe/Bratislava)
msg-choose-a-workspace-first-home-workspace = Choose a workspace first (Home → Workspace).
msg-enter-a-search-query = Enter a search query.
msg-choose-a-table-before-opening-number-positions-and-ids- = Choose a table before opening :number; positions and IDs are table-specific.
msg-the-resolved-record-could-not-be-opened = The resolved record could not be opened.
msg-search-hit-no-longer-matches-the-current-row = Search hit no longer matches the current row.
msg-search-hit-has-no-openable-workspace-target = Search hit has no openable workspace target.
msg-table-s = table(s)
msg-no-query-yet = No query yet
msg-no-results = No results
msg-no-results-yet = No results yet
msg-try-a-broader-query-or-switch-tables = Try a broader query, or switch tables.
msg-enter-a-query-above-and-press-search-use-column-value-f = Enter a query above and press Search. Use %column:value for column constraints.
msg-stale-unavailable = Stale/unavailable
msg-validating = Validating…
msg-refresh-retry = Refresh / retry
msg-unsupported-protocol = Unsupported protocol
msg-enter-a-valid-http-or-https-grpc-endpoint = Enter a valid HTTP or HTTPS gRPC endpoint.
msg-record-navigation-updated = Record navigation updated
msg-table-navigation-updated = Table navigation updated
msg-settings-are-not-saved-to-disk = Settings are not saved to disk
msg-your-draft-is-kept-for-this-session-save-it-to-config-t = Your draft is kept for this session. Save it to config.toml to make it permanent.
msg-save = Save
msg-settings-saved = Settings saved
msg-your-changes-were-written-to-config-toml = Your changes were written to config.toml.
msg-settings-were-not-saved = Settings were not saved
msg-dismiss = Dismiss
msg-changes-discarded = Changes discarded
msg-connection-successful = Connection successful
msg-connection-failed = Connection failed
msg-settings-could-not-be-loaded-so-no-configuration-change = Settings could not be loaded, so no configuration changes are available to save.
msg-showing = Showing
msg-featured = featured
msg-saved-2 = · saved:
msg-no-featured-themes-match = No featured themes match “
msg-hide-all-themes = Hide all themes
msg-font-size = Font size:
msg-px = px
msg-use-default = Use default (
msg-testing = Testing…
msg-test-connection = Test connection
msg-browse-tables-in = Browse tables in
msg-this-profile-has-no-tables-yet = This profile has no tables yet.
msg-some-setup-is-unavailable = Some setup is unavailable.
msg-inherit = Inherit
msg-unavailable-navigation-metadata-was = Unavailable — navigation metadata was
msg-effective-columns = Effective columns ·
msg-type-unavailable = type unavailable
msg-read-only-2 = · read-only
msg-generated = · generated
msg-table-setup = Table setup ·
msg-set-up-how-this-table-behaves-while-working-with-it-car = Set up how this table behaves while working with it. Carry rules control what a new row brings in — same as
msg-in-the-tui-and-the-per-field-carry-on-record-record-sta = in the TUI and the per-field Carry on Record. Record stays as the setup studio.
msg-unset-nothing-copy-last-saved-row-sticky-last-typed-val = unset = nothing · copy = last saved row · sticky = last typed value · +1 = trailing number +1 · today = today’s date · clear = empty even with a default.
msg-save-setup = Save setup
msg-stored-locally-as = Stored locally as
msg-form-nav = form_nav:
msg-same-key-record-reads-changes-apply-next-time-record-op = — same key Record reads. Changes apply next time Record opens that table.
msg-minimum-cannot-exceed-maximum = Minimum cannot exceed maximum.
msg-a-display-mask-needs-exactly-one-input-character = A display mask needs exactly one input character.
msg-a-pattern-range-cannot-end-before-it-starts = A pattern range cannot end before it starts.
msg-enter-a-column = Enter a column.
msg-enter-a-rule-name = Enter a rule name.
msg-enter-a-set-name-and-at-least-one-reusable-rule = Enter a set name and at least one reusable rule.
msg-no-set = (no set)
msg-apply-set = Apply set
msg-save-validation = Save validation
msg-save-reusable-rule = Save reusable rule
msg-available = Available:
msg-save-set = Save set
msg-0-3-alphabetic-4-5-one-of = 0-3 | alphabetic
4,5 | one-of=-,+
msg-home = Home
msg-tables-3 = Tables
msg-record-2 = Record
msg-documents = Documents
msg-history = History
msg-print = Print
msg-settings = Settings
msg-import-csv = Import CSV
msg-export-csv = Export CSV
msg-analytics = Analytics
msg-admin = Admin
msg-permissions = Permissions
msg-design = Design
msg-table-logic = Table logic
msg-validations = Validations
msg-exchange-rates = Exchange rates
msg-error = Error
msg-warning = Warning
msg-info = Info
msg-steel-source = Steel source
msg-complete-with = Complete with
msg-ctrl-space = Ctrl/⌘ Space
msg-steel-code-editor-suggestions-may-appear-while-typing-u = Steel code editor. Suggestions may appear while typing. Use Up and Down Arrow to choose,
        Enter or Tab to insert, and Escape to close suggestions.
msg-steel-get-column-orders-amount-1 = (+ (steel_get_column "orders" "amount") 1)
msg-steel-completions = Steel completions
msg-steel-diagnostics = Steel diagnostics
msg-no-editor-diagnostics = No editor diagnostics.
msg-line = · line
msg-column = , column
msg-workspace-unavailable = Workspace unavailable
msg-choose = Choose
msg-archived-versions-cannot-be-linked-as-current-records = Archived versions cannot be linked as current records.
msg-archived = Archived
msg-select = Select
msg-no-results-2 = No results.

# --- Dynamic React messages -----------------------------------------------
dynamic-sharedprofile-global = { $sharedProfile } (global)
dynamic-shared-sharedprofile = shared: { $sharedProfile }
dynamic-length-table-s-in-selectedprofile = { $length } table(s) in { $selectedProfile }
dynamic-value1 = → { $value1 }
dynamic-display-value1 = · display: { $value1 }
dynamic-length-user-length-2-system = { $length } user · { $length_2 } system
dynamic-length-table-s = { $length } table(s)
dynamic-length-link-s = · { $length } link(s)
dynamic-charttype-chart = · { $chartType } chart
dynamic-column-name-is-already-in-the-draft = Column '{ $name }' is already in the draft.
dynamic-value1-columns-cannot-post-to-the-quantity-ledger = { $value1 } columns cannot post to the quantity ledger.
dynamic-generated-aliases-use-generated-name-display-alias-pair = Generated aliases use generated_name=Display alias: { $pair }
dynamic-table-value1-created-value2 = Table '{ $value1 }' created. { $value2 }
dynamic-table-table-was-not-found-in-profile = Table '{ $table }' was not found in '{ $profile }'.
dynamic-column-name-already-exists-or-is-already-staged = Column '{ $name }' already exists or is already staged.
dynamic-type-table-to-confirm-deletion = Type '{ $table }' to confirm deletion.
dynamic-table-table-deleted = Table '{ $table }' deleted.
dynamic-sql-type = · { $sql_type }
dynamic-copied-into-value1 = Copied into '{ $value1 }'.
dynamic-could-not-read-value1-e = Could not read '{ $value1 }': { $e }
dynamic-document-id = Document #{ $id }
dynamic-table-name = · { $table_name }
dynamic-selectedid-value2 = #{ $selectedId }{ $value2 }
dynamic-length-chars = { $length } chars
dynamic-length-archived-row-s = { $length } archived row(s)
dynamic-v-version = v{ $version }
dynamic-archived-v-version = Archived v{ $version }
dynamic-profile = · { $profile }
dynamic-structuralissue-fix-the-local-structural-error-before-a = { $structuralIssue } Fix the local structural error before asking the server to validate the script.
dynamic-edit-script-editingscriptid = Edit script #{ $editingScriptId }
dynamic-replace-targetcolumn-logic = Replace { $targetColumn } logic
dynamic-for-selectedgrantsrole = for { $selectedGrantsRole }
dynamic-preview-rendered-for-profile-table-value3-template-valu = Preview rendered for { $profile }/{ $table } #{ $value3 } — template: { $value4 }
dynamic-preview-rendered-template-value1 = Preview rendered — template: { $value1 }
dynamic-exported-to-value1 = Exported to { $value1 }
dynamic-rates-verified-through-verifiedthrough-daysbehind-day-s = Rates verified through { $verifiedThrough } · { $daysBehind } day(s) behind
dynamic-finished-at = → { $finished_at }
dynamic-took = · { $took }
dynamic-value1-value2-value3-value4-value5 = #{ $value1 } · { $value2 } { $value3 } → { $value4 } { $value5 }
dynamic-value1-could-not-load-the-latest-server-values-value2 = { $value1 } Could not load the latest server values: { $value2 }
dynamic-choose-mine-or-server-for-value1 = Choose Mine or Server for: { $value1 }
dynamic-invalid-value-for-originaldisplayname-error = Invalid value for '{ $originalDisplayName }': { $error }
dynamic-invalid-value-for-originaldisplayname-message = Invalid value for '{ $originalDisplayName }': { $message }
dynamic-filtered-row-target-is-no-longer-available-refresh-the- = Filtered row { $target } is no longer available. Refresh the filter before navigating again.
dynamic-v-archivedversion = v{ $archivedVersion }
dynamic-row-recordid = row #{ $recordId }
dynamic-sourcerecordid = #{ $sourceRecordId }
dynamic-row-rev-sourcerowrevision = · row rev { $sourceRowRevision }
dynamic-evidence-conversionevidenceid = · evidence #{ $conversionEvidenceId }
dynamic-no-record-resolves-from-navigationnumber-with-the-confi = No record resolves from :{ $navigationNumber } with the configured navigation mode.
dynamic-result-value1-of-length-selected-value3 = Result { $value1 } of { $length } selected: { $value3 }
dynamic-length-value2-hit-s-value3 = { $length }{ $value2 } hit(s){ $value3 }
dynamic-recordpath-now-uses-effective-navigation = { $recordPath } now uses { $effective } navigation.
dynamic-length-more = + { $length } more
dynamic-show-all-themes-length = Show all themes ({ $length })
dynamic-carry-settings-unavailable-because-table-metadata-is-in = Carry settings unavailable because table metadata is incomplete. { $problems }
dynamic-filtered-by-q = · filtered by "{ $q }"
dynamic-no-table-name-contains-q = No table name contains "{ $q }".
dynamic-profile-name = { $profile }/{ $name }
dynamic-label-must-be-a-non-negative-integer = { $label } must be a non-negative integer.
dynamic-pattern-line-value1-needs-position-constraint = Pattern line { $value1 } needs 'position | constraint'.
dynamic-invalid-pattern-constraint-consraw = Invalid pattern constraint '{ $consRaw }'.
dynamic-duplicate-conflict-review-datakey-datakey = Duplicate conflict-review dataKey: { $dataKey }
dynamic-allowed-directly-by-this-role = Allowed directly by this role
dynamic-allowed-through-inherited-role = Allowed through inherited role
dynamic-denied-no-effective-grant = Denied — no effective grant
dynamic-stale-unavailable = Stale/unavailable
dynamic-current = Current
dynamic-ayu-dark = Ayu Dark
dynamic-ayu-light = Ayu Light
dynamic-catppuccin-mocha = Catppuccin Mocha
dynamic-catppuccin-latte = Catppuccin Latte
dynamic-tokyo-night = Tokyo Night
dynamic-gruvbox-dark = Gruvbox Dark
dynamic-gruvbox-light = Gruvbox Light
dynamic-nord = Nord
dynamic-you-have-unsaved-changes-leave-this-record-and-discard- = You have unsaved changes. Leave this record and discard them?

# --- Remaining frontend presentation strings -----------------------------
ui-value1 = "{ $value1 }"
ui-unknown-chart-type-charttype = Unknown chart type "{ $chartType }".
ui-count-rows-in-elapsed-ms-value3 = { $count } rows in { $elapsed } ms{ $value3 }
ui-the-backend-refused-the-table = The backend refused the table.
ui-user-user-system-system = { $user } user · { $system } system
ui-structural-changes-applied = Structural changes applied.
ui-the-structural-change-was-refused = The structural change was refused.
ui-columns-added = Columns added.
ui-add-columns-refused = Add columns refused.
ui-the-rename-was-refused = The rename was refused.
ui-the-reorder-was-refused-the-table-changed-underneath = The reorder was refused — the table changed underneath.
ui-the-delete-was-refused = The delete was refused.
ui-the-copy-was-refused = The copy was refused.
ui-exported-to-path = Exported to { $path }
ui-this-archived-version-returned-no-readable-row-payload = This archived version returned no readable row payload.
ui-the-expression-must-start-with = The expression must start with '('.
ui-value1-column = { $value1 }{ $column }
ui-operation-value2-via-viatable = { $operation }{ $value2 } via { $viaTable }
ui-operation-column = { $operation } { $column }
ui-could-not-load-value1-you-can-still-enter-a-target-colu = Could not load { $value1 }. You can still enter a target column; the server will validate it.
ui-logic-saved-as-script-value1-warnings = Logic saved as script #{ $value1 }. { $warnings }
ui-logic-saved-as-script-value1 = Logic saved as script #{ $value1 }.
ui-no-inheritance = (no inheritance)
ui-loading-server-authoritative-permission-details = Loading server-authoritative permission details…
ui-the-server-did-not-expose-permission-details-for-this-s = The server did not expose permission details for this subject; access cannot be previewed here.
ui-value1-value2-value3-value4-value5-utc = { $value1 }-{ $value2 }-{ $value3 } { $value4 }:{ $value5 } UTC
ui-value1-value2-value3 = { $value1 }:{ $value2 }:{ $value3 }
ui-days-d-hours-h = { $days }d { $hours }h
ui-hours-h-minutes-m = { $hours }h { $minutes }m
ui-minutes-m-value2-s = { $minutes }m { $value2 }s
ui-s-s = { $s }s
ui-in-value1 = in { $value1 }
ui-value1-ago = { $value1 } ago
ui-value1-value2 = { $value1 }{ $value2 }
ui-value1-coverage-from-through = { $value1 } ({ $coverage }, { $from } → { $through })
ui-revision-value1-source-value2-value3-rate-date-value4-r = revision { $value1 } · source { $value2 } · { $value3 } · rate date { $value4 } · recorded { $value5 } · { $value6 }
ui-only-your-draft-changed = Only your draft changed
ui-only-the-server-changed = Only the server changed
ui-same-value-on-both-sides = Same value on both sides
ui-choose-a-value = Choose a value
ui-server-owned-value = Server-owned value
ui-unchanged = Unchanged
ui-draft-saved-locally = Draft saved locally
ui-conflict-reviewed-save-again-to-retry = Conflict reviewed — save again to retry.
ui-server-version-is-current = Server version is current.

record-position-archived-version = #{ $id } · archived v{ $version }
record-position-archived = #{ $id } · archived
record-position-unavailable = #{ $id } · position unavailable
record-filter-position = { $position }/{ $count } matches
record-filter-new-row = new row · { $count } matches
record-filter-not-loaded = current row not in loaded matches
record-filter-not-match = current row not a match
record-title-filtered = { $table } [filtered]
ui-cannot-open-name-malformed-table-metadata-fields = Cannot open { $name }: malformed table metadata — { $fields }.
ui-not-configured = Not configured
ui-unavailable = Unavailable
ui-label-selected-table-was-not-present = { $label }: selected table was not present
ui-label-state = { $label }: { $state }
ui-validation-saved = Validation saved.
ui-the-validation-was-refused = The validation was refused.
ui-reusable-rule-saved = Reusable rule saved.
ui-save-failed = Save failed.
ui-validation-set-saved = Validation set saved.
ui-go = Go
ui-text-muted-foreground-italic = text-muted-foreground italic
ui-text-emerald-700-dark-text-emerald-400 = text-emerald-700 dark:text-emerald-400
ui-text-amber-700-dark-text-amber-400 = text-amber-700 dark:text-amber-400
ui-text-fuchsia-700-dark-text-fuchsia-400-font-semibold = text-fuchsia-700 dark:text-fuchsia-400 font-semibold
ui-text-blue-700-dark-text-blue-400 = text-blue-700 dark:text-blue-400
ui-text-cyan-700-dark-text-cyan-400 = text-cyan-700 dark:text-cyan-400
ui-text-violet-700-dark-text-violet-400 = text-violet-700 dark:text-violet-400
ui-nothing-opt-the-field-out-of-a-rule = nothing — opt the field out of a rule
ui-the-value-from-the-last-saved-row = the value from the last saved row
ui-the-value-you-last-typed-in-this-field-on-any-row = the value you last typed in this field, on any row
ui-the-copied-value-trailing-number-raised-by-one = the copied value, trailing number raised by one
ui-today-s-date-written-the-way-the-field-displays-it = today's date, written the way the field displays it
ui-empty-even-where-a-new-row-installs-a-default = empty, even where a new row installs a default
ui-prefix-next = { $prefix }{ $next }
ui-value1-value2-value3-2 = { $value1 }-{ $value2 }-{ $value3 }
ui-todaydate-t00-00-00 = { $todayDate }T00:00:00
ui-unknown = Unknown
ui-all-data-tables = All data tables
ui-profile-all-tables = { $profile } / All tables
ui-profile-journal = { $profile } / Journal
ui-profile-exchange-rates = { $profile } / Exchange rates
ui-profile-table = { $profile } / { $table }
ui-allowed-directly-by-this-role-through-object = Allowed directly by this role through { $object }.
ui-allowed-through-an-inherited-effective-grant-matching-o = Allowed through an inherited effective grant matching { $object }; the source role is not exposed in this preview.
ui-denied-no-effective-grant-matches-this-object-and-actio = Denied — no effective grant matches this object and action.
ui-this-version-is-already-archived-and-is-read-only = This version is already archived and is read only.
ui-save-or-discard-the-draft-before-archiving-this-record = Save or discard the draft before archiving this record.
ui-decimal-must-contain-between-1-and-128-characters = Decimal must contain between 1 and 128 characters
ui-decimal-must-contain-digits = Decimal must contain digits
ui-decimal-must-use-canonical-base-10-notation = Decimal must use canonical base-10 notation
ui-invalid-email-address = Invalid email address
ui-invalid-iban = Invalid IBAN
ui-invalid-card-number = Invalid card number
ui-invalid-date-yyyy-mm-dd = Invalid date (YYYY-MM-DD)
ui-invalid-time-hh-mm-ss = Invalid time (HH:mm[:ss])
ui-invalid-date-time = Invalid date-time
ui-country = Country
ui-calling-code = Calling code
ui-number-type = Number type
ui-bank = Bank
ui-branch = Branch
ui-domain = Domain
ui-card-type = Card type
ui-format = Format
ui-check-digit = Check digit
ui-corrected-value = Corrected value
ui-weekday = Weekday
ui-day-of-year = Day of year
ui-visa = Visa
ui-mastercard = Mastercard
ui-american-express = American Express
ui-discover = Discover
ui-jcb = JCB
ui-diners-club = Diners Club
ui-maestro = Maestro
ui-body-value2 = { $body }{ $value2 }
ui-gtin-expectedlength-must-be-expectedlength-2-digits = GTIN-{ $expectedLength } must be { $expectedLength_2 } digits
ui-invalid-gtin-expectedlength-check-digit = Invalid GTIN-{ $expectedLength } check digit
ui-bind-a-value-or-function = Bind a value or function
ui-conditional-expression = Conditional expression
ui-multi-branch-conditional = Multi-branch conditional
ui-create-local-bindings = Create local bindings
ui-create-a-function = Create a function
ui-evaluate-expressions-in-sequence = Evaluate expressions in sequence
ui-boolean-conjunction = Boolean conjunction
ui-boolean-disjunction = Boolean disjunction
ui-boolean-negation = Boolean negation
ui-read-an-allowlisted-table-column = Read an allowlisted table column
ui-sum-a-related-column-via-an-anchor = Sum a related column via an anchor
ui-find-the-minimum-related-value-via-an-anchor = Find the minimum related value via an anchor
ui-find-the-maximum-related-value-via-an-anchor = Find the maximum related value via an anchor
ui-count-related-column-values-via-an-anchor = Count related column values via an anchor
ui-count-distinct-related-values-via-an-anchor = Count distinct related values via an anchor
ui-test-whether-any-related-boolean-is-true = Test whether any related boolean is true
ui-test-whether-every-related-boolean-is-true = Test whether every related boolean is true
ui-count-related-rows-via-an-anchor = Count related rows via an anchor
ui-test-whether-related-rows-exist-via-an-anchor = Test whether related rows exist via an anchor
ui-decimal-safe-addition = Decimal-safe addition
ui-decimal-safe-subtraction = Decimal-safe subtraction
ui-decimal-safe-multiplication = Decimal-safe multiplication
ui-decimal-safe-division = Decimal-safe division
ui-raise-to-a-power = Raise to a power
ui-square-root = Square root
ui-greater-than-comparison = Greater-than comparison
ui-less-than-comparison = Less-than comparison
ui-equality-comparison = Equality comparison
ui-greater-than-or-equal-comparison = Greater-than-or-equal comparison
ui-less-than-or-equal-comparison = Less-than-or-equal comparison
ui-minimum-value = Minimum value
ui-maximum-value = Maximum value
ui-absolute-value = Absolute value
ui-round-a-decimal-value = Round a decimal value
ui-natural-logarithm = Natural logarithm
ui-logarithm = Logarithm
ui-base-10-logarithm = Base-10 logarithm
ui-exponential = Exponential
ui-sine = Sine
ui-cosine = Cosine
ui-tangent = Tangent
ui-boolean-true = Boolean true
ui-boolean-false = Boolean false
ui-approaching-limit-count-maxlabel-characters-warning-at- = Approaching limit: { $count }/{ $maxLabel } characters (warning at { $warn_at })
ui-validation-failed-for-column-datakey-value-is-required = Validation failed for column '{ $dataKey }': value is required
ui-validation-failed-for-column-datakey-empty-value-is-not = Validation failed for column '{ $dataKey }': empty value is not allowed
ui-validation-failed-for-column-datakey-value-exceeds-mask = Validation failed for column '{ $dataKey }': value exceeds mask capacity of { $rawSlotCount } raw characters
ui-validation-failed-for-column-datakey-value-contains-mas = Validation failed for column '{ $dataKey }': value contains mask literal '{ $ch }'; submit the raw value without display separators
ui-validation-failed-for-column-datakey-character-value2-a = Validation failed for column '{ $dataKey }': character '{ $value2 }' at position { $index } violates pattern constraint
ui-validation-failed-for-column-datakey-value-is-shorter-t = Validation failed for column '{ $dataKey }': value is shorter than the minimum length { $min }
ui-validation-failed-for-column-datakey-value-exceeds-the- = Validation failed for column '{ $dataKey }': value exceeds the maximum length { $max }
ui-validation-failed-for-column-datakey-value-is-not-one-o = Validation failed for column '{ $dataKey }': value is not one of the allowed options
ui-default-cool-blue-dark = Default · cool blue dark
ui-clean-light = Clean light
ui-warm-dark-pastel-accents = Warm dark · pastel accents
ui-warm-light-same-palette = Warm light · same palette
ui-neon-blues-on-deep-navy = Neon blues on deep navy
ui-warm-amber-on-brown = Warm amber on brown
ui-warm-light-same-amber = Warm light · same amber
ui-muted-arctic-blues = Muted arctic blues
record-view-form = Form
record-view-grid = Grid
record-fields-heading = Fields
record-inspector-heading = Record
record-inspector-position = Position
record-inspector-revision = Revision
record-inspector-state = State
record-state-new = New record
record-state-read-only = Read only
record-state-modified = Modified
record-state-saved = Saved
record-validation-heading = Validation
record-all-fields-valid = ✓ All fields valid
record-calculated = Calculated
record-related-table = Related table · { $table }
record-unsaved-grid = Unsaved grid changes
record-grid-search-placeholder = Search records…
record-grid-search = Search
record-grid-columns = Columns
record-grid-compact = Compact
record-grid-comfortable = Comfortable
record-grid-new-row = New row
record-grid-refresh = Refresh
record-grid-open-form = Open in Form
record-grid-save-changes = Save changes
record-grid-saving = Saving…
record-grid-modified = { $count } modified
record-grid-records = { $count } records
record-grid-loaded-of = { $loaded } of { $total } records
record-grid-first-limit = first { $limit }
record-grid-row-error = Row { $row }: { $message }
record-grid-save-errors = { $count } row(s) could not be saved. Select a marked row for details.
record-grid-locked = Locked by validation configuration
record-read-mode-help = Read mode · Select Edit to change fields
record-edit-mode-help = Edit mode · Click selects · Enter or double-click edits · Escape cancels the field edit
