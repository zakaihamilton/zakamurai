# UI design audit

Run `pnpm health:ui` to compare computed margins, padding, gaps, typography, colors and corner radii against `ui-preview.baseline.json`. RepNix also runs the audit through `pnpm health`. The audit starts the configured isolated preview server and uses synthetic fixtures.

For an intentional design change, inspect the preview and record a new baseline with `pnpm exec ui-preview record --write`. Record in the same Linux Playwright image as CI, review the changes, then rerun `pnpm health:ui`.

The existing Playwright visual suites remain available through `pnpm health:visual` and `pnpm test:visual`.

Generate references with the existing `pnpm test:visual:update` command and review them before committing.

The pinned UI Preview Kit patch handles requests closing during browser teardown, retries temporary-directory cleanup, and compares font-family values using the current browser’s serialization. Remove the patch after adopting a release containing these fixes.
