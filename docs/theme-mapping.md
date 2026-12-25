# GUI theme mapping

Theme files are the color source. The Rust adapter resolves inheritance and maps editor scopes to GUI roles. The frontend fills missing GUI roles by aliasing supplied colors; it never mixes, brightens, darkens, or chooses an arbitrary first color.

- Content backgrounds/text use `ui.background` and `ui.text`. Missing terminal defaults are resolved from explicit help, popup, status-line, and menu colors. A background-only mode or cursor scope is the last background fallback. A theme without a usable GUI pair is rejected.
- Popup/menu, status-line, selection, and diagnostic foreground/background values stay paired. A partial style inherits the foreground of its original content context. `reversed` swaps the completed pair, including modifier-only styles.
- Navigation selection uses the editor selection pair on the content context, not status-line text. This avoids combining unrelated sidebar and selection colors.
- Muted content surfaces use the card background. Secondary controls may use cursor-line/selection colors, but must use `secondary-foreground` with them. Syntax comment colors are not general UI label colors.
- GUI borders and input outlines prefer `ui.virtual.whitespace` (including its inherited `ui.virtual` style), then `ui.window`, then the cursor-line/selection surface. Editor window separators can be too dark to distinguish GUI controls.
- Primary fills and primary text are separate roles. Links/icons use `primary-text`; filled controls use `primary` plus `primary-foreground`.
- Diagnostic fills use an explicit diagnostic background when supplied. A foreground-only diagnostic uses that color for the fill and its original background for text. Diagnostic panels retain the original surface pair.
- Named/indexed terminal colors require the adapter's RGB interpretation because they do not specify RGB values in the theme file.

Components that paint an opaque surface must select its foreground too. Secondary labels on selected/status surfaces inherit that surface's text role. Surface opacity and color mixing are prohibited; overlay/shadow transparency and disabled-state opacity remain presentation effects.

Incomplete, malformed, or identical core color pairs fail loading instead of replacing the current palette. Settings records a theme selection only after successful resolution. Cached palettes are versioned; switching clears properties absent from the next palette.

## T3 Code themes

The GUI embeds the light and dark palettes in [palettes.toml](../src-tauri/src/commands/ux/t3/palettes.toml). Each palette uses the same editor scopes. A local theme file with the same name takes precedence. Custom themes can also use `inherits = "t3_code_dark"` and override individual palette entries.

The optional `gui.muted` background, `gui.input` foreground, and `gui.sidebar.border` foreground let these surfaces and outlines differ from the card and border defaults. The sidebar can supply its own muted text with `gui.sidebar.inactive` and its own selection pair with `gui.sidebar.selected`.

## Regression checks

The edited frontend suite is artifact-free:

```sh
node --test --experimental-strip-types client-gui2/src/lib/theme.test.ts
```

The Rust suite exercises the real parser, inheritance resolver, and mapper against every bundled theme. It checks complete, distinct core pairs and that every output color came from the input theme. It also covers Acme diagnostics, terminal defaults, reversed styles, and invalid custom themes.

Run the Rust tests using the existing cached package/features/profile/target configuration only. The test filter is `commands::ux::tests` in package `client-gui2` (library target). This work did not run Cargo because exact artifact reuse was not established.

Runtime review remains necessary after rebuilding: Acme, base16_terminal, base16_transparent, Seoul dark variants, and a dark/light theme pair; inspect record editing, selected grid rows, sidebar/tabs, menus, nested buttons in alerts, failed theme loads, and rapid switching. Distinct colors are not a promise of a particular contrast ratio: the theme's original low-contrast choices are preserved.
