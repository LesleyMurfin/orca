# Spec: Debounce startViewTransition and Absorb Abort Errors (#21345)

## Current State
PR #21358 exists on branch `fix/21345-view-transitions-debouncing`. Initial commit `31afc390ef` added basic `try/catch` and `.catch()` on `transition.finished` in `src/renderer/src/components/dashboard-popout/useDashboardSnapshot.ts`. However:
1. `pnpm run check:code-quality:changed` fails with 5 type assertion errors (`typescript(consistent-type-assertions)`).
2. Overlapping view transitions are not actively guarded: calling `startViewTransition` while another is animating still risks collisions and rapid consecutive invocations.
3. Tests use type assertions (`document as unknown as ...`) instead of type-safe overrides.

## Summary
Make `useDashboardSnapshot.ts` resilient against View Transition abort storms by:
1. Actively tracking in-flight transitions (`activeTransitionRef` or active guard) so rapid successive updates skip the animation and apply DOM updates directly without colliding.
2. Catching synchronous `InvalidStateError` and asynchronous promise rejections on both `.finished` and `.ready` without any TypeScript type assertions (`as`).
3. Wrapping `flushSync` in `try/catch` fallback to direct `setSnapshot(next)` to prevent React Error 185 under nested execution.
4. Updating unit tests to mock `document.startViewTransition` using `Object.defineProperty` and adding concurrency collision tests.

## Files to Touch
- `src/renderer/src/components/dashboard-popout/useDashboardSnapshot.ts`
- `src/renderer/src/components/dashboard-popout/useDashboardSnapshot.test.tsx`

## Step-by-Step
1. **Test Phase (TDD Red)**: Add a new test in `useDashboardSnapshot.test.tsx` verifying that when a transition is already in-flight, rapid successive snapshot updates apply state immediately without re-invoking `document.startViewTransition`. Remove all type assertions (`as unknown as`) in the tests.
2. **Build Phase (TDD Green)**:
   - In `useDashboardSnapshot.ts`:
     - Maintain an active transition tracker (`activeTransitionRef`).
     - If `activeTransitionRef.current !== null`, apply `setSnapshot(next)` directly and return.
     - When starting a transition, assign `activeTransitionRef.current = transition`.
     - In `transition.finished.finally()`, clear `activeTransitionRef.current = null`.
     - Eliminate all `as` type assertions using type narrowing and `instanceof Promise`.
3. **Verify Phase**:
   - Run vitest: `pnpm exec vitest run src/renderer/src/components/dashboard-popout/useDashboardSnapshot.test.tsx` -> all tests pass.
   - Run code quality gate: `pnpm run check:code-quality:changed` -> 0 findings.
   - Run typecheck: `NODE_OPTIONS="--max-old-space-size=8192" pnpm run typecheck:web` -> pass.
4. **Review Phase**:
   - `riley-pr-agent`: Review code diff for security, contracts, and style.
   - `riley-pr-check`: Execute test sequencing and check changed lines.
   - `riley-the-maintainer`: Expert maintainer evaluation and final sign-off.

## Verification
- `pnpm exec vitest run src/renderer/src/components/dashboard-popout/useDashboardSnapshot.test.tsx`
- `pnpm run check:code-quality:changed`
- `NODE_OPTIONS="--max-old-space-size=8192" pnpm run typecheck:web`

## Notes for Next Agent
- Strictly follow `AGENTS.md`: NO type assertions (`as`) allowed unless marked with line-specific `SAFETY:` rationale. Avoid casts completely by using `instanceof Promise` and `Object.defineProperty(document, 'startViewTransition', ...)`.
- Do not introduce new files in `utils/`.
