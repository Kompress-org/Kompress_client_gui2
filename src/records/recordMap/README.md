# Record Map

## What the user can do

Open Map from a record and keep the current table, selected field and record in view. Drag empty space to pan. Zoom with the wheel toward the pointer or pinch. Zoom out for tables, in for field names and further for details. Keep tables spaced apart and size them to their own fields. Curves attach to the fields they connect. Selecting a result keeps its inputs visible and dims the rest. Selecting an input follows that part of the calculation. Clear the selection to see the whole neighborhood.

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
6. Review the design for memory cost and usability, integrate the implementation, then document the exact regression cases and any remaining limits.

## Performance and memory

- Keep the closed editor free of map requests and graph caches. Reuse the active form and project only the data the visible branch needs. Release values on mode changes, page replacement and close.
- Start with one active record and bounded adjacent metadata. Limit parallel requests, branch expansion, page size and payloads. Fetch at most 20 contributors per page plus a lookahead where needed. Never copy a complete child collection into the webview. Reject stale replies after a record, profile, version, selection or page change.
- Use deterministic layout and iterative traversal. Cull offscreen content. Coalesce wheel and pointer input to a frame. Avoid per-frame DOM measurement, server calls and whole-graph reconstruction. Do not introduce a graph engine or run a physics simulation.
- Keep formula text and large fields bounded. Signal any truncation. Preserve the difference between unavailable data and a real zero. Keep server money and aggregate semantics intact.

## Acceptance and measurement plan

Exercise all four switch combinations, a direct link, a copied value with a newer version, an override, same-row and cross-table scripts, cycles, nested groups of six and four, a page boundary, two parents using the same table, denied reads, stale responses, an empty table and a draft. Check that opening and closing does not save or discard anything. Verify pointer-anchored zoom, keyboard navigation, narrow layouts and restoration of the editor.

On a constrained device measure cold open, first visible result, frame times while panning and peak and retained memory in both the webview and Tauri. Compare 10, 1,000 and 100,000 related rows at the same viewport and page size. Count requests and bytes per expansion and after repeatedly switching records. The expected behavior is no reads during camera movement and a bounded live set as total rows increase. These are acceptance targets, not benchmark results.
