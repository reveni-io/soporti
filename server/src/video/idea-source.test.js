import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))
vi.mock('../github/client.js', () => ({ getPullRequest: vi.fn(), getPullRequestDetails: vi.fn() }))

const shortcut = await import('../shortcut/client.js')
const { getPullRequest } = await import('../github/client.js')
const { findIdeaSource, resolveIdeaSource } = await import('./idea-source.js')
const { VIDEO_SOURCE_PULL_REQUEST, VIDEO_SOURCE_STORY } = await import('../constants.js')

const STORY_ID = 1290
const TOOL_ID = 'shortcut'
const REPO = 'acme/shop'
const PULL_REQUEST_NUMBER = 482
const PULL_REQUEST_LINK = `https://github.com/${REPO}/pull/${PULL_REQUEST_NUMBER}`
const STORY_LINK = `https://app.shortcut.com/acme/story/${STORY_ID}`
const STORY_TITLE = 'Repeat an order'
const PULL_REQUEST_TITLE = 'Add recurring orders'

beforeEach(() => {
  vi.clearAllMocks()

  shortcut.isConfigured.mockResolvedValue(true)
})

describe('findIdeaSource', () => {
  it('finds a pull request link first', async () => {
    const found = await findIdeaSource(`${PULL_REQUEST_LINK} for ${STORY_LINK}`)

    expect(found).toEqual({ kind: VIDEO_SOURCE_PULL_REQUEST, link: { repo: REPO, number: PULL_REQUEST_NUMBER } })
  })

  it('finds a story link', async () => {
    expect(await findIdeaSource(`Show ${STORY_LINK}`)).toEqual({
      kind: VIDEO_SOURCE_STORY,
      link: { tool: TOOL_ID, id: STORY_ID },
    })
  })

  it('finds nothing in a plain sentence', async () => {
    expect(await findIdeaSource('Show the cart')).toBeNull()
  })
})

describe('resolveIdeaSource', () => {
  it('opens the pull request of a pull request link with the signal of the caller', async () => {
    const { signal } = new AbortController()
    const found = { kind: VIDEO_SOURCE_PULL_REQUEST, link: { repo: REPO, number: PULL_REQUEST_NUMBER } }

    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: 'feat/recurring' } })

    const resolved = await resolveIdeaSource(found, [REPO], { signal })

    expect(resolved.title).toBe(PULL_REQUEST_TITLE)
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER, { signal })
  })

  it('opens the story of a story link with the signal of the caller', async () => {
    const { signal } = new AbortController()
    const found = { kind: VIDEO_SOURCE_STORY, link: { tool: TOOL_ID, id: STORY_ID } }

    shortcut.getStory.mockResolvedValue({ name: STORY_TITLE, description: '', tasks: [] })

    const resolved = await resolveIdeaSource(found, [REPO], { signal })

    expect(resolved.title).toBe(STORY_TITLE)
    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, { signal })
  })
})
