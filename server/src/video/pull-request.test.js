import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../github/client.js', () => ({ getPullRequest: vi.fn(), getPullRequestDetails: vi.fn() }))

const { getPullRequest, getPullRequestDetails } = await import('../github/client.js')
const { findPullRequestLink, loadPullRequest, resolvePullRequest } = await import('./pull-request.js')
const { VIDEO_SOURCE_PULL_REQUEST } = await import('../constants.js')

const REPO = 'acme/shop'
const PULL_REQUEST_NUMBER = 482
const TITLE = 'Add recurring orders'
const BRANCH = 'feat/recurring-orders'
const SOURCE = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: REPO, number: PULL_REQUEST_NUMBER }

function details(overrides = {}) {
  return {
    title: TITLE,
    body: 'Customers can repeat an order every month.',
    state: 'open',
    mergedAt: null,
    headRef: BRANCH,
    files: [{ filename: 'src/orders/Repeat.tsx', status: 'added', additions: 120, deletions: 0, patch: '+code' }],
    filesTruncated: false,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()

  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('findPullRequestLink', () => {
  it.each([
    ['https://github.com/acme/shop/pull/482', { repo: 'acme/shop', number: 482 }],
    ['See https://www.github.com/acme/shop.web/pull/7/files please', { repo: 'acme/shop.web', number: 7 }],
    ['http://github.com/acme/my-app/pull/12#discussion', { repo: 'acme/my-app', number: 12 }],
  ])('finds the pull request in %s', (text, link) => {
    expect(findPullRequestLink(text)).toEqual(link)
  })

  it.each([
    'Add recurring orders',
    'https://github.com/acme/shop/issues/482',
    'https://gitlab.com/acme/shop/pull/482',
    'https://github.com/acme/shop/pull/1234567890',
  ])('finds none in %s', text => {
    expect(findPullRequestLink(text)).toBeNull()
  })
})

describe('resolvePullRequest', () => {
  it('matches the repo whatever its case and keeps only the reference', async () => {
    getPullRequest.mockResolvedValue({ title: TITLE, head: { ref: BRANCH } })

    const result = await resolvePullRequest({ repo: 'Acme/Shop', number: PULL_REQUEST_NUMBER }, ['acme/api', REPO])

    expect(result).toEqual({ value: SOURCE, title: 'Add recurring orders', branch: 'feat/recurring-orders' })
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER, { signal: undefined })
  })

  it('hands the signal to GitHub, so the caller can stop the lookup', async () => {
    const { signal } = new AbortController()

    getPullRequest.mockResolvedValue({ title: 'Add recurring orders', head: { ref: 'feat/recurring-orders' } })

    await resolvePullRequest({ repo: REPO, number: PULL_REQUEST_NUMBER }, [REPO], { signal })

    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER, { signal })
  })

  it('lets a refusal that is not about the link, such as a rate limit, reach the caller', async () => {
    getPullRequest.mockRejectedValue(Object.assign(new Error('API rate limit exceeded'), { status: 403 }))

    await expect(resolvePullRequest({ repo: REPO, number: PULL_REQUEST_NUMBER }, [REPO])).rejects.toThrow(
      'API rate limit exceeded'
    )
  })

  it('does not ask GitHub about a repo Soporti cannot read', async () => {
    const result = await resolvePullRequest({ repo: 'other/secret', number: 1 }, ['acme/shop'])

    expect(result.error).toMatch(/cannot open that pull request/)
    expect(getPullRequest).not.toHaveBeenCalled()
  })
})

describe('loadPullRequest', () => {
  it('returns the title, the description, the state, the branch and the changed files without their patches', async () => {
    getPullRequestDetails.mockResolvedValue(details())

    expect(await loadPullRequest(SOURCE)).toEqual({
      title: TITLE,
      description: 'Customers can repeat an order every month.',
      state: 'open',
      branch: BRANCH,
      files: [{ path: 'src/orders/Repeat.tsx', status: 'added', additions: 120, deletions: 0 }],
      moreFiles: 0,
      isFileListCut: false,
    })
    expect(getPullRequestDetails).toHaveBeenCalledTimes(1)
    expect(getPullRequestDetails).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER)
  })

  it('cuts a long description and a long list of files, and says a merged pull request is merged', async () => {
    const files = Array.from({ length: 65 }, (_, index) => {
      return { filename: `src/file-${index}.ts`, status: 'modified', additions: 1, deletions: 1 }
    })

    getPullRequestDetails.mockResolvedValue(
      details({ body: 'word '.repeat(2000), state: 'closed', mergedAt: '2026-12-01T10:00:00Z', files })
    )

    const pullRequest = await loadPullRequest(SOURCE)

    expect(pullRequest.description).toHaveLength(4000)
    expect(pullRequest.description.endsWith('…')).toBe(true)
    expect(pullRequest.state).toBe('merged')
    expect(pullRequest.files).toHaveLength(60)
    expect(pullRequest.moreFiles).toBe(5)
    expect(pullRequest.isFileListCut).toBe(false)
  })

  it('says when GitHub cut the list of changed files', async () => {
    getPullRequestDetails.mockResolvedValue(details({ files: [], filesTruncated: true }))

    expect((await loadPullRequest(SOURCE)).isFileListCut).toBe(true)
  })

  it('returns nothing when the pull request cannot be read', async () => {
    getPullRequestDetails.mockRejectedValue(new Error('Not Found'))

    expect(await loadPullRequest(SOURCE)).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to read the pull request of a video:',
      `${REPO}#${PULL_REQUEST_NUMBER}`,
      'Not Found'
    )
  })
})
