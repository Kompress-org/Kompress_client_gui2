# Page layout

Authenticated pages use `components/layout/PageLayout.tsx` for their outer layout. Login and registration keep their custom centered layout.

- `PageViewport` owns scrolling and responsive outer padding. `App` supplies it for authenticated routes.
- `PageLayout` owns full-width sizing and the spacing between page sections. Use it for the page root, including loading, empty, and access-denied branches. It accepts DOM attributes such as `data-dirty`, but no custom classes or styles.
- `PageHeader` renders the title and description. Put it and page actions in `PageHeaderRow` when actions or status accompany the heading.
- Keep field widths, grids, cards, tabs, editors, and record toolbars inside the shared frame. These content components can control their own layout without changing page geometry.

Pages that delegate to another page or workspace inherit that component's `PageLayout`; do not add another wrapper solely for delegation. Embedded settings and query pages use the same spacing without adding another viewport or outer padding.

Do not add pathname-specific scrolling or page-specific outer widths and spacing. Change the shared components when page geometry needs to change.
