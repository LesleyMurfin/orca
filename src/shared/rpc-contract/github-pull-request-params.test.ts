import { describe, expect, it } from 'vitest'
import { PrForBranch } from './github-pull-request-params'
import { HostedReviewCreationEligibility, HostedReviewForBranch } from './hosted-review-params'

describe('PrForBranch schema', () => {
  it('parses a standard branch lookup request', () => {
    const parsed = PrForBranch.parse({ repo: 'repo-1', branch: 'feature/login' })

    expect(parsed.branch).toBe('feature/login')
  })

  it('allows an empty branch string when linkedPRNumber is present on detached HEAD', () => {
    const parsed = PrForBranch.parse({ repo: 'repo-1', branch: '', linkedPRNumber: 42 })

    expect(parsed.branch).toBe('')
    expect(parsed.linkedPRNumber).toBe(42)
  })

  it('defaults an omitted or null branch to an empty string', () => {
    const omitted = PrForBranch.parse({ repo: 'repo-1', linkedPRNumber: 42 })
    const nulled = PrForBranch.parse({ repo: 'repo-1', branch: null, linkedPRNumber: 42 })

    expect(omitted.branch).toBe('')
    expect(nulled.branch).toBe('')
  })
})

describe('HostedReview params schemas', () => {
  it('allows an empty or omitted branch on HostedReviewForBranch', () => {
    const withEmpty = HostedReviewForBranch.parse({ repo: 'repo-1', branch: '', linkedGitHubPR: 42 })
    const omitted = HostedReviewForBranch.parse({ repo: 'repo-1', linkedGitHubPR: 42 })
    const nulled = HostedReviewForBranch.parse({ repo: 'repo-1', branch: null, linkedGitHubPR: 42 })

    expect(withEmpty.branch).toBe('')
    expect(omitted.branch).toBe('')
    expect(nulled.branch).toBe('')
  })

  it('allows an empty or omitted branch on HostedReviewCreationEligibility for detached HEAD', () => {
    const withEmpty = HostedReviewCreationEligibility.parse({ repo: 'repo-1', branch: '' })
    const omitted = HostedReviewCreationEligibility.parse({ repo: 'repo-1' })
    const nulled = HostedReviewCreationEligibility.parse({ repo: 'repo-1', branch: null })

    expect(withEmpty.branch).toBe('')
    expect(omitted.branch).toBe('')
    expect(nulled.branch).toBe('')
  })
})
