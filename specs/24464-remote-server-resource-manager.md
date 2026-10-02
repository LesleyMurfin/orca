# Spec: Remote Server Resource Manager Integration (#24464)

## Current State

- Local macOS Electron app measures its own processes (`1.03 GB`: Main, Renderer, Other).
- Remote headless server (`orca serve` in Linux LXC) does not run a UI renderer.
- Remote server already implements `diagnostics.getMemorySnapshot` via JSON-RPC.
- Local IPC handler (`src/main/ipc/memory.ts`) only calls local `collectMemorySnapshot`.
- Renderer (`mergeSnapshotAndSessions.ts`) drops all runtime-scoped rows with `if (isRuntimeScoped) continue`.

## Summary

Bridge remote server memory telemetry into the desktop Resource Manager popover by calling the existing `diagnostics.getMemorySnapshot` RPC when an active server is set, unblocking the renderer filter, and safely handling remote session actions.

```mermaid
graph TD
  A[Resource Manager UI] -->|fetchMemorySnapshot| B[Main: memory:getSnapshot]
  B -->|Local Desktop| C[collectMemorySnapshot]
  B -->|Active Remote Server| D[callRuntimeEnvironment: diagnostics.getMemorySnapshot]
  D -->|RPC over WebSocket| E[orca serve on Linux LXC]
  C & E -->|Merged Snapshot| B
  B -->|Unified Worktrees| A
  A -->|mergeSnapshotAndSessions| F[Render Local + Remote PTYs & OMP trees]
```

## Files to Touch

1. `src/main/ipc/memory.ts` — fetch remote snapshot when `activeRuntimeEnvironmentId` exists and merge worktree rows.
2. `src/renderer/src/components/status-bar/mergeSnapshotAndSessions.ts` — allow runtime-scoped worktrees when remote session data is present.
3. `src/renderer/src/components/status-bar/use-resource-usage-actions.ts` — route remote session kill to `terminal.close` RPC or disable kill on unowned PTYs.
4. `src/renderer/src/components/status-bar/resource-usage-popover-body.tsx` — label local desktop vs remote server resource buckets.
5. `tests/` / unit tests — verify merged snapshot hydration and remote worktree display.

## Step-by-Step

1. **IPC Bridge**: Update `src/main/ipc/memory.ts` to call `callRuntimeEnvironment(..., 'diagnostics.getMemorySnapshot')` if `activeRuntimeEnvironmentId` is set, appending remote worktrees to the local snapshot.
2. **Filter Relaxation**: In `mergeSnapshotAndSessions.ts`, relax `isRuntimeScoped` so worktrees with valid sessions from the remote snapshot are not discarded.
3. **Action Gating**: In `use-resource-usage-actions.ts`, check if a session is remote before calling `window.api.pty.kill` to avoid the `Invalid PTY provider id` crash.
4. **UI Attribution**: Add a visual host indicator in `resource-usage-popover-body.tsx` to distinguish local macOS memory from LXC container memory.
5. **Automated Testing**: Add unit tests in `src/renderer/src/components/status-bar/mergeSnapshotAndSessions.test.ts` verifying remote worktree ingestion.

## Verification

- Run: `pnpm test src/renderer/src/components/status-bar/mergeSnapshotAndSessions.test.ts`
- Run: `pnpm tc`
- Smoke check: Open Resource Manager connected to remote server; confirm remote worktrees and PTYs display alongside local ORCA app metrics.

## Notes for Next Agent

- `diagnostics.getMemorySnapshot` is already registered in `src/main/runtime/rpc/methods/diagnostics.ts` and returns full `WorktreeMemory` objects.
- Do not create a separate transport channel; use `callRuntimeEnvironment` from `src/main/ipc/runtime-environment-transport-routing.ts`.
- `pty:kill` explicitly rejects remote PTY IDs starting with `remote:`; do not attempt to kill them via local daemon.
