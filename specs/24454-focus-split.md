## Current State
Resolved issue #24454: split pane shortcut does not focus the new pane. Synchronous focus immediately during split was susceptible to failing or resetting before DOM layout settled. Deferred focus was added via `requestPaneReparentFrame` (or rAF fallback) using `focusPanePreservingOverlays(newPane)` in `openSplitPane`, preserving the synchronous `newPane.terminal.focus()` for ordering-safety before `publishPaneCreated`. Acceptance tests written and proven RED first, then GREEN after builder implementation. All 882 pane-manager tests pass and `pnpm run check:code-quality:changed` passes with 0 findings.

## Summary
Add deferred focus restoration on split panes via `requestPaneReparentFrame` / `focusPanePreservingOverlays` in `openSplitPane`. Wrote unit tests in `pane-split-close.test.ts` verifying immediate focus as well as deferred focus call on settled DOM, implemented the change in `pane-split-close.ts` and plumbed `requestPaneReparentFrame` through `PaneManagerHost` callers.

## Files to Touch
- `src/renderer/src/lib/pane-manager/pane-split-close.test.ts`
- `src/renderer/src/lib/pane-manager/pane-split-close.ts`
- `src/renderer/src/lib/pane-manager/pane-manager-tree-mutations.ts`
- `src/renderer/src/lib/pane-manager/pane-subtree-split.ts`

## Step-by-Step
1. Write acceptance tests in `pane-split-close.test.ts` for deferred focus scheduling and destruction check. Verified RED.
2. In `pane-split-close.ts`:
   - Added `requestPaneReparentFrame?: (callback: FrameRequestCallback) => void` to `SplitManagedPaneArgs`.
   - Imported `focusPanePreservingOverlays` from `./pane-overlay-focus`.
   - In `openSplitPane`, kept `newPane.terminal.focus()` and added deferred frame execution calling `focusPanePreservingOverlays(newPane)` if `!args.isDestroyed()`.
3. In `pane-manager-tree-mutations.ts` and `pane-subtree-split.ts`, passed `requestPaneReparentFrame` through to `splitManagedPane`.
4. Verified all unit tests and quality checks pass GREEN.

## Verification
- `pnpm test src/renderer/src/lib/pane-manager/pane-split-close.test.ts` (4/4 passed)
- `pnpm test src/renderer/src/lib/pane-manager/` (81 files, 882 tests passed)
- `pnpm tc:web` (0 errors)
- `pnpm run check:code-quality:changed` (0 findings)

## Notes for Next Agent
Work is completed in worktree `/data/projects/.worktrees/orca-24454-focus-split` on branch `fix/24454-focus-split`. Ready for commit and PR authoring per repo guidelines.
