import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))
vi.mock('../github/client.js', () => ({ getPullRequest: vi.fn(), getPullRequestDetails: vi.fn() }))

const shortcut = await import('../shortcut/client.js')
const { getPullRequest } = await import('../github/client.js')
const { findIdeaSource, resolveIdeaSource } = await import('./idea-source.js')

const PULL_REQUEST_LINK = 'https://github.com/acme/shop/pull/482'
const STORY_LINK = 'https://app.shortcut.com/acme/story/1290'

beforeEach(() => {
  vi.clearAllMocks()

  shortcut.isConfigured.mockResolvedValue(true)
})

describe('findIdeaSource', () => {
  it('finds a pull request link first', async () => {
    const found = await findIdeaSource(`${PULL_REQUEST_LINK} for ${STORY_LINK}`)

    expect(found).toEqual({ kind: 'pull-request', link: { repo: 'acme/shop', number: 482 } })
  })

  it('finds a story link', async () => {
    expect(await findIdeaSource(`Show ${STORY_LINK}`)).toEqual({ kind: 'story', link: { tool: 'shortcut', id: 1290 } })
  })

  it('finds nothing in a plain sentence', async () => {
    expect(await findIdeaSource('Show the cart')).toBeNull()
  })
})

describe('resolveIdeaSource', () => {
  it('opens the pull request of a pull request link with the signal of the caller', async () => {
    const { signal } = new AbortController()
    const found = { kind: 'pull-request', link: { repo: 'acme/shop', number: 482 } }

    getPullRequest.mockResolvedValue({ title: 'Add recurring orders', head: { ref: 'feat/recurring' } })

    const resolved = await resolveIdeaSource(found, ['acme/shop'], { signal })

    expect(resolved.title).toBe('Add recurring orders')
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith('acme/shop', 482, { signal })
  })

  it('opens the story of a story link with the signal of the caller', async () => {
    const { signal } = new AbortController()

    shortcut.getStory.mockResolvedValue({ name: 'Repeat an order', description: '', tasks: [] })

    const resolved = await resolveIdeaSource({ kind: 'story', link: { tool: 'shortcut', id: 1290 } }, ['acme/shop'], {
      signal,
    })

    expect(resolved.title).toBe('Repeat an order')
    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(1290, { signal })
  })
})
