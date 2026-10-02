import { ipcMain } from 'electron'
import type { MemorySnapshot } from '../../shared/process-stats-types'
import { getCanonicalUserDataPath } from '../persistence'
import { collectMemorySnapshot } from '../memory/collector'
import { callRuntimeEnvironment } from './runtime-environment-transport-routing'

export type MemoryStore = Parameters<typeof collectMemorySnapshot>[0] & {
  getSettings: () => { activeRuntimeEnvironmentId?: string | null }
}

function isMemorySnapshot(value: unknown): value is MemorySnapshot {
  return (
    typeof value === 'object' &&
    value !== null &&
    'worktrees' in value &&
    Array.isArray(value.worktrees)
  )
}

export function registerMemoryHandlers(store: MemoryStore): void {
  ipcMain.handle('memory:getSnapshot', async (): Promise<MemorySnapshot> => {
    const local = await collectMemorySnapshot(store)
    const activeEnvId = store.getSettings().activeRuntimeEnvironmentId
    if (!activeEnvId) {
      return local
    }
    try {
      const response = await callRuntimeEnvironment(
        getCanonicalUserDataPath(),
        activeEnvId,
        'diagnostics.getMemorySnapshot',
        {}
      )
      if (response.ok && isMemorySnapshot(response.result)) {
        return {
          ...local,
          worktrees: [...local.worktrees, ...response.result.worktrees]
        }
      }
    } catch {
      // Degrade gracefully if remote call fails
    }
    return local
  })
}
