# GUI theme mapping

Theme files are the color source. The Rust adapter resolves inheritance and maps editor scopes to GUI roles. The frontend fills missing GUI roles by aliasing supplied colors; it never mixes, brightens, darkens, or chooses an arbitrary first color.

- Content backgrounds/text use `ui.background` and `ui.text`. Missing terminal defaults are resolved from explicit help, popup, status-line, and menu colors. A background-only mode or cursor scope is the last background fallback. A theme without a usable GUI pair is rejected.
- Popup/menu, status-line, selection, and diagnostic foreground/background values stay paired. A partial style inherits the foreground of its original content context. `reversed` swaps the completed pair, including modifier-only styles. Cards and menus must also support the shared fallback text color. If a pair cannot, the mapper tries the other panel style and then the page.
- Navigation uses the gutter, buffer line, inactive status line or card. The current item uses the menu selection or editor selection pair on the content context. Hover prefers a separate cursor-line surface. The active row, tab and record have a marker on their own background.
- Muted surfaces use the inactive status line, gutter or card when page text remains readable there. Secondary controls use the cursor-line pair. Muted labels draw from inactive text, line numbers and bar labels.
- Separators prefer a quieter theme color. Input outlines and keyboard focus aim for at least 3:1 contrast on the page, cards and popups.
- Primary buttons prefer a distinct mode color, then the cursor or a link color. A mode with just colored text can supply the fill. The label must reach 4.5:1 on that fill. Links and diagnostic text need 4.5:1 on the page, cards, menus and muted totals rows. Active field labels need the same contrast on the cursor line. Keyboard focus can use the normal cursor color independently.
- Information, success, warning and error messages each have a surface, text and marker. Their text uses a readable pair on the message surface. A separate marker can retain a diagnostic hue when the hue is too faint for body text. The record status bar chooses its text against its own background.
- Named/indexed terminal colors require the adapter's RGB interpretation because they do not specify RGB values in the theme file.

Components that paint an opaque surface must select its foreground too. Secondary labels on selected/status surfaces inherit that surface's text role. Surface opacity and color mixing are prohibited; overlay/shadow transparency and disabled-state opacity remain presentation effects.

Incomplete, malformed, or identical core color pairs fail loading instead of replacing the current palette. Settings records a theme selection only after successful resolution. Cached palettes are versioned; switching clears properties absent from the next palette.

## T3 Code themes

The GUI embeds the light and dark palettes in [palettes.toml](../src-tauri/src/commands/ux/t3/palettes.toml). Each palette uses the same editor scopes. A local theme file with the same name takes precedence. Custom themes can also use `inherits = "t3_code_dark"` and override individual palette entries.

The T3 palettes supply explicit `gui.primary`, `gui.selection` and `gui.sidebar` pairs. These take precedence over editor-derived colors when the text is readable. The `gui.ring` foreground supplies the focus color when it reaches 3:1 against the page.

The optional `gui.muted` background, `gui.input` foreground, and `gui.sidebar.border` foreground let these surfaces and outlines differ from the card and border defaults. The sidebar can supply its own muted text with `gui.sidebar.inactive` and its own selection pair with `gui.sidebar.selected`.

## Regression checks

The edited frontend suite is artifact-free:

```sh
node --test --experimental-strip-types client-gui2/src/shared/theme/theme.test.ts
```

The Rust suite exercises the parser, inheritance resolver and mapper against the bundled themes. It checks readable pairs, visible markers and that every output color came from the input theme. The light and dark Modus cases also pin the expected primary, focus and selected sidebar colors.

Run the Rust tests using the existing cached package/features/profile/target configuration only. The test filter is `commands::ux::tests` in package `client-gui2` (library target). This work did not run Cargo because exact artifact reuse was not established.

Runtime review remains necessary for Acme, base16_terminal, base16_transparent, Seoul dark variants, and a dark/light theme pair. Inspect record editing, selected grid rows, sidebar/tabs, menus, nested buttons in alerts, failed theme loads, and rapid switching.
