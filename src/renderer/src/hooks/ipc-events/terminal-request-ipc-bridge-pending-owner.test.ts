// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import type { PreloadApi } from '../../../../preload/api-types'

type MockAppState = {
  activeWorktreeId: string | undefined
  repos: readonly unknown[]
  worktreesByRepo: Record<string, readonly unknown[]>
  detectedWorktreesByRepo: Record<string, { worktrees: readonly unknown[] }>
  runtimeEnvironments: readonly { id: string }[]
  runtimeEnvironmentCatalogHydrated: boolean
  startupWorktreeRefreshCompleted: boolean
  createTab: ReturnType<typeof vi.fn>
  setActiveTabType: ReturnType<typeof vi.fn>
  setActiveTab: ReturnType<typeof vi.fn>
  revealWorktreeInSidebar: ReturnType<typeof vi.fn>
  setTabCustomTitle: ReturnType<typeof vi.fn>
  queueTabStartupCommand: ReturnType<typeof vi.fn>
  unifiedTabsByWorktree: Record<string, readonly unknown[]>
}

type RequestTerminalCreatePayload = Parameters<Parameters<typeof window.api.ui.onRequestTerminalCreate>[0]>[0]

const mocks = vi.hoisted(() => {
  const storeSubscribers = new Set<(state: AppState) => void>()
  const mockState: MockAppState = {
    activeWorktreeId: undefined,
    repos: [],
    worktreesByRepo: {},
    detectedWorktreesByRepo: {},
    runtimeEnvironments: [{ id: 'env-remote' }],
    runtimeEnvironmentCatalogHydrated: false,
    startupWorktreeRefreshCompleted: true,
    createTab: vi.fn((worktreeId: string) => ({ id: `tab-created-${worktreeId}` })),
    setActiveTabType: vi.fn(),
    setActiveTab: vi.fn(),
    revealWorktreeInSidebar: vi.fn(),
    setTabCustomTitle: vi.fn(),
    queueTabStartupCommand: vi.fn(),
    unifiedTabsByWorktree: {}
  }

  return {
    storeSubscribers,
    mockState,
    requestBackgroundTerminalWorktreeMount: vi.fn(),
    replyTerminalCreate: vi.fn(),
    onRequestTerminalCreate: vi.fn()
  }
})

vi.mock('../../store', () => ({
  useAppStore: {
    getState: () => mocks.mockState,
    subscribe: (listener: (state: AppState) => void) => {
      mocks.storeSubscribers.add(listener)
      return () => mocks.storeSubscribers.delete(listener)
    }
  }
}))

vi.mock('@/components/terminal/background-terminal-worktree-mount', () => ({
  requestBackgroundTerminalWorktreeMount: mocks.requestBackgroundTerminalWorktreeMount
}))

vi.mock('@/i18n/i18n', () => ({
  translate: (_key: string, fallback: string) => fallback
}))

import { registerTerminalRequestIpcBridge } from './terminal-request-ipc-bridge'

describe('terminal-request-ipc-bridge pending owner hydration', () => {
  let unsubs: (() => void)[]
  let triggerRequestTerminalCreate: (data: RequestTerminalCreatePayload) => void

  beforeEach(() => {
    vi.useFakeTimers()
    unsubs = []
    mocks.storeSubscribers.clear()
    mocks.requestBackgroundTerminalWorktreeMount.mockReset()
    mocks.replyTerminalCreate.mockReset()
    mocks.mockState.createTab.mockClear()
    mocks.mockState.setActiveTab.mockClear()

    mocks.mockState.runtimeEnvironments = [{ id: 'env-remote' }]
    mocks.mockState.runtimeEnvironmentCatalogHydrated = false
    mocks.mockState.repos = []
    mocks.mockState.worktreesByRepo = {}
    mocks.mockState.detectedWorktreesByRepo = {}

    const uiApiMock: Partial<PreloadApi['ui']> = {
      ...window.api?.ui,
      onRequestTerminalCreate: vi.fn((callback: (data: RequestTerminalCreatePayload) => void) => {
        triggerRequestTerminalCreate = callback
        return () => {}
      }),
      replyTerminalCreate: mocks.replyTerminalCreate
    }

    window.api = {
      ...window.api,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture mock state
      ui: uiApiMock as PreloadApi['ui']
    }

    registerTerminalRequestIpcBridge(unsubs)
  })

  afterEach(() => {
    for (const unsub of unsubs) {
      unsub()
    }
    vi.useRealTimers()
  })

  it('awaits hydration instead of immediately replying with unresolved owner error when worktree owner is pending', async () => {
    triggerRequestTerminalCreate({
      requestId: 'req-pending-1',
      worktreeId: 'repo-remote::/worktree-pending'
    })

    // Immediately, it should neither reply with error nor create tab yet
    expect(mocks.replyTerminalCreate).not.toHaveBeenCalled()
    expect(mocks.mockState.createTab).not.toHaveBeenCalled()
  })

  it('mounts and creates terminal when hydration succeeds and route resolves', async () => {
    triggerRequestTerminalCreate({
      requestId: 'req-pending-2',
      worktreeId: 'repo-remote::/worktree-pending'
    })

    expect(mocks.replyTerminalCreate).not.toHaveBeenCalled()
    expect(mocks.mockState.createTab).not.toHaveBeenCalled()

    // Simulate catalog arrival / store update that resolves the route
    mocks.mockState.runtimeEnvironmentCatalogHydrated = true
    mocks.mockState.repos = [{ id: 'repo-remote', executionHostId: 'local' }]
    mocks.mockState.worktreesByRepo = {
      'repo-remote': [
        {
          id: 'repo-remote::/worktree-pending',
          repoId: 'repo-remote',
          hostId: 'local'
        }
      ]
    }

    // Notify store subscribers of the state change
    for (const subscriber of mocks.storeSubscribers) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture mock state
      subscriber(mocks.mockState as unknown as AppState)
    }
    await Promise.resolve()

    // Now terminal creation should have proceeded
    expect(mocks.mockState.createTab).toHaveBeenCalledWith(
      'repo-remote::/worktree-pending',
      undefined,
      undefined,
      {
        activate: false,
        recordInteraction: false
      }
    )
    expect(mocks.replyTerminalCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'req-pending-2',
        tabId: 'tab-created-repo-remote::/worktree-pending'
      })
    )
  })

  it('replies with unresolved owner error if hydration times out without resolution', async () => {
    triggerRequestTerminalCreate({
      requestId: 'req-pending-3',
      worktreeId: 'repo-remote::/worktree-pending'
    })

    expect(mocks.replyTerminalCreate).not.toHaveBeenCalled()

    // Advance timers past the hydration timeout window
    await vi.runAllTimersAsync()

    expect(mocks.mockState.createTab).not.toHaveBeenCalled()
    expect(mocks.replyTerminalCreate).toHaveBeenCalledWith({
      requestId: 'req-pending-3',
      error: 'Terminal creation is unavailable because the worktree owner could not be resolved'
    })
  })
})
