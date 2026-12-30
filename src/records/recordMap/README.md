# Record Map

## What the user can do

Use the map icon beside AI on the record page to start at the open record and its focused field. The selected grid row works too. Values starts on when a record is available. The map icon in table search opens the table definition directly. You can trace links and toggle Formulas there. Values stays off until you open a record. Escape or Android Back clears a selection first, then returns to the editor or search.

Drag empty space to pan. Zoom with the wheel toward the pointer or pinch. Zoom out for tables, in for field names and further for details. Keep tables spaced apart and size them to their own fields. Curves attach to the fields they connect. Selecting a result keeps its inputs visible and dims the rest. Selecting an input follows that part of the calculation. Clear the selection to see the whole neighborhood.

Values and Formulas are independent. With both off, explore definitions without fetching record values. Formulas adds the readable expression where available and the original script otherwise. Values shows actual record values. With both on, read the expression beside the inputs and result. Keep the map read-only. Opening, exploring and leaving it must preserve the editor's record, unsaved work and keyboard focus.

## Ten detail rows, one result

Follow the configured script dependencies. A relationship alone does not establish that a value contributed to a result. Distinguish a script's declared inputs from a runtime execution trace. Never evaluate scripts or sum the visible rows to manufacture an authoritative total.

In the sample sales profile, start at `Zakazka.Spolu bez DPH`. It sums `DPH_zakazky.Zaklad`. Each base sums `DPH_polozka.PC` in that group. Each detail points to a `Tovar` row where `PC` comes from `JPC × PocetMJ`. Preserve the two grouping steps. With six rows in one group and four in another, selecting one subtotal must isolate just its members. Selecting one member must expose its own source row and inputs. Two groups must remain distinct even when their table and column names are identical.

Show one compact group of contributors per relationship, with a way to open the individual rows. Show more contributors by replacing a page, keeping the aggregate result independent of that page. Distinguish no rows, absent values, denied access, unavailable data and incomplete pages. Do not silently substitute a current source for a saved copy or a historical record. A manual override should be recognizable as such.

## Implementation plan

1. Put the read-only entry point beside the existing record views and support entry from the focused field. Load the feature only when needed. Scope transient state to the active editor.
2. Build the map from typed column, script, link and child metadata. Keep endpoints unique by path, table, column and record context. Stop cycles. Expand the connected neighborhood on demand without walking the entire database.
3. Use a small Rust feature crate and thin Tauri commands for bounded data reads. Reuse authenticated services and existing permissions. Request contributors using the actual parent link and identifier. Refuse an ambiguous relationship. Preserve exact identifiers and revisions across the IPC boundary.
4. Render plain tables with an independent pair of switches and thin curves. Keep geometry independent of data loading. Group crowded edges, preserve the camera, and make essential actions available by keyboard.
5. Keep canonical values until display. Use the existing formatting and translation paths. Never infer a field type from its content.
6. Review the design, integrate the implementation and document regression cases and any remaining limits.

Subagents should favor solutions that save memory and run well on slower CPUs.

## Acceptance cases

Exercise all four switch combinations, a direct link, a copied value with a newer version, an override, same-row and cross-table scripts, cycles, nested groups of six and four, a page boundary, two parents using the same table, denied reads, stale responses, an empty table and a draft. Check that opening and closing does not save or discard anything. Verify pointer-anchored zoom, keyboard navigation, narrow layouts and restoration of the editor.
