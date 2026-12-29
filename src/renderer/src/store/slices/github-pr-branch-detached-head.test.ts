import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTestStore,
  makePR,
  makePRRefreshWorktree,
  mockApi,
  resetRemoteRuntimeMocks
} from './github-slice-test-harness'
import type { AppState } from '../types'
import { buildPRRefreshCandidate } from '../github/worktree-refresh'

describe('fetchPRForBranch on detached HEAD or branchless worktree', () => {
  const repoId = 'repo-1'
  const repoPath = '/workspace/repo'

  beforeEach(() => {
    vi.clearAllMocks()
    resetRemoteRuntimeMocks()
    mockApi.gh.prForBranch.mockResolvedValue(null)
    mockApi.gh.refreshPRNow.mockReset()
    mockApi.gh.refreshPRNow.mockResolvedValue({ kind: 'no-pr', fetchedAt: Date.now() })
  })

  it('skips network RPC and cleanly resolves null when branch is empty and no PR is linked', async () => {
    const store = createTestStore()
    store.setState({
      repos: [{ id: repoId, path: repoPath, name: 'repo', kind: 'git' }]
    } as unknown as Partial<AppState>)

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const result = await store.getState().fetchPRForBranch(repoPath, '', {
        force: true,
        repoId
      })

      expect(result).toBeNull()
      expect(mockApi.gh.prForBranch).not.toHaveBeenCalled()
      expect(mockApi.gh.refreshPRNow).not.toHaveBeenCalled()
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(store.getState().prCache[`${repoId}::`]?.data).toBeNull()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('performs lookup and resolves PR when linkedPRNumber is present on detached HEAD', async () => {
    const store = createTestStore()
    store.setState({
      repos: [{ id: repoId, path: repoPath, name: 'repo', kind: 'git' }]
    } as unknown as Partial<AppState>)

    mockApi.gh.refreshPRNow.mockResolvedValueOnce({
      kind: 'found',
      pr: makePR({ number: 42, title: 'Detached PR' }),
      fetchedAt: Date.now()
    })

    const result = await store.getState().fetchPRForBranch(repoPath, '', {
      force: true,
      repoId,
      linkedPRNumber: 42
    })

    expect(result).toMatchObject({ number: 42, title: 'Detached PR' })
    expect(mockApi.gh.refreshPRNow).toHaveBeenCalledWith(
      expect.objectContaining({
        candidate: expect.objectContaining({
          branch: '',
          linkedPRNumber: 42
        })
      })
    )
    expect(store.getState().prCache[`${repoId}::`]?.data).toMatchObject({ number: 42 })
  })

  it('buildPRRefreshCandidate filters branchless worktree without PR, but includes it with linkedPR', () => {
    const state = {
      repos: [{ id: repoId, path: repoPath, name: 'repo', kind: 'git' }],
      settings: {},
      prCache: {},
      hostedReviewCache: {},
      sshConnectionStates: new Map()
    } as unknown as AppState

    const detachedNoPR = makePRRefreshWorktree({
      id: `${repoId}::/workspace/detached-1`,
      repoId,
      branch: '',
      linkedPR: null
    })

    const detachedWithPR = makePRRefreshWorktree({
      id: `${repoId}::/workspace/detached-2`,
      repoId,
      branch: '',
      linkedPR: 99
    })

    expect(buildPRRefreshCandidate(state, detachedNoPR)).toBeNull()

    const candidateWithPR = buildPRRefreshCandidate(state, detachedWithPR)
    expect(candidateWithPR).not.toBeNull()
    expect(candidateWithPR?.branch).toBe('')
    expect(candidateWithPR?.linkedPRNumber).toBe(99)
  })
})
