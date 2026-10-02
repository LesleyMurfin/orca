import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MemorySnapshot, WorktreeMemory } from '../../shared/process-stats-types'

type SnapshotHandler = (_event: unknown, args: unknown) => Promise<MemorySnapshot>
const handlers = new Map<string, SnapshotHandler>()
const { handleMock, collectMemorySnapshotMock, callRuntimeEnvironmentMock, getUserDataPathMock } =
  vi.hoisted(() => ({
    handleMock: vi.fn(),
    collectMemorySnapshotMock: vi.fn(),
    callRuntimeEnvironmentMock: vi.fn(),
    getUserDataPathMock: vi.fn(() => '/fake/userData')
  }))

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '/fake/userData')
  },
  ipcMain: {
    handle: handleMock
  }
}))

vi.mock('../memory/collector', () => ({
  collectMemorySnapshot: collectMemorySnapshotMock
}))

vi.mock('./runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: callRuntimeEnvironmentMock
}))

vi.mock('../persistence', () => ({
  getCanonicalUserDataPath: getUserDataPathMock
}))

import { registerMemoryHandlers, type MemoryStore } from './memory'

function makeMockSnapshot(worktrees: WorktreeMemory[] = []): MemorySnapshot {
  return {
    app: {
      cpu: 1,
      memory: 1000,
      main: { cpu: 1, memory: 500 },
      renderer: { cpu: 0, memory: 300 },
      other: { cpu: 0, memory: 200 },
      history: []
    },
    worktrees,
    host: {
      totalMemory: 16000,
      freeMemory: 8000,
      availableMemory: 8000,
      availableMemorySource: 'free-memory',
      usedMemory: 8000,
      memoryUsagePercent: 50,
      cpuCoreCount: 8,
      loadAverage1m: 0.5
    },
    processMemoryMetric: 'rss',
    totalCpu: 1,
    totalMemory: 1000,
    collectedAt: 12345
  }
}

describe('registerMemoryHandlers', () => {
  beforeEach(() => {
    handlers.clear()
    handleMock.mockReset()
    handleMock.mockImplementation((channel: string, fn: SnapshotHandler) => {
      handlers.set(channel, fn)
    })
    collectMemorySnapshotMock.mockReset()
    callRuntimeEnvironmentMock.mockReset()
  })

  it('returns local snapshot when activeRuntimeEnvironmentId is null', async () => {
    const store: MemoryStore = {
      getSettings: () => ({ activeRuntimeEnvironmentId: null })
    }
    const localSnap = makeMockSnapshot([])
    collectMemorySnapshotMock.mockResolvedValueOnce(localSnap)

    registerMemoryHandlers(store)
    const handler = handlers.get('memory:getSnapshot')
    expect(handler).toBeDefined()
    if (!handler) {
      throw new Error('handler missing')
    }

    const result = await handler(null, undefined)
    expect(result).toEqual(localSnap)
    expect(callRuntimeEnvironmentMock).not.toHaveBeenCalled()
  })

  it('merges remote server worktrees when activeRuntimeEnvironmentId is present', async () => {
    const store: MemoryStore = {
      getSettings: () => ({ activeRuntimeEnvironmentId: 'remote-lxc-1' })
    }
    const localSnap = makeMockSnapshot([])
    const remoteWorktree: WorktreeMemory = {
      worktreeId: 'repo-remote::/workspace/lxc',
      worktreeName: 'lxc',
      repoId: 'repo-remote',
      repoName: 'REMOTE',
      cpu: 4.5,
      memory: 250_000_000,
      history: [],
      sessions: [
        {
          sessionId: 'remote-pty-1',
          paneKey: null,
          pid: 1234,
          cpu: 4.5,
          memory: 250_000_000
        }
      ]
    }
    const remoteSnap = makeMockSnapshot([remoteWorktree])

    collectMemorySnapshotMock.mockResolvedValueOnce(localSnap)
    callRuntimeEnvironmentMock.mockResolvedValueOnce({
      ok: true,
      result: remoteSnap
    })

    registerMemoryHandlers(store)
    const handler = handlers.get('memory:getSnapshot')
    expect(handler).toBeDefined()
    if (!handler) {
      throw new Error('handler missing')
    }
    const result = await handler(null, undefined)
    expect(callRuntimeEnvironmentMock).toHaveBeenCalledWith(
      '/fake/userData',
      'remote-lxc-1',
      'diagnostics.getMemorySnapshot',
      {}
    )
    expect(result.worktrees).toEqual([remoteWorktree])
  })

  it('falls back to local snapshot if remote server call rejects', async () => {
    const store: MemoryStore = {
      getSettings: () => ({ activeRuntimeEnvironmentId: 'remote-lxc-1' })
    }
    const localSnap = makeMockSnapshot([])
    collectMemorySnapshotMock.mockResolvedValueOnce(localSnap)
    callRuntimeEnvironmentMock.mockRejectedValueOnce(new Error('Connection failed'))

    registerMemoryHandlers(store)
    const handler = handlers.get('memory:getSnapshot')
    expect(handler).toBeDefined()
    if (!handler) {
      throw new Error('handler missing')
    }
    const result = await handler(null, undefined)

    expect(result).toEqual(localSnap)
  })
})
