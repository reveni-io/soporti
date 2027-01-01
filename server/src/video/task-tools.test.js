import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))

const shortcut = await import('../shortcut/client.js')
const { findStoryLink, isStoryNotFound, listStoryToolNames, readStory, storyToolName } = await import('./task-tools.js')
const { VIDEO_SOURCE_STORY } = await import('../constants.js')

const STORY_ID = 1290
const TOOL_ID = 'shortcut'
const TOOL_NAME = 'Shortcut'
const STORY_TITLE = 'Repeat an order'
const SOURCE = { kind: VIDEO_SOURCE_STORY, tool: TOOL_ID, id: STORY_ID }
const STORY_URL_PREFIX = 'https://app.shortcut.com/acme/story/'
const UNKNOWN_TOOL_ID = 'nowhere'

beforeEach(() => {
  vi.clearAllMocks()

  shortcut.isConfigured.mockResolvedValue(true)
})

describe('listStoryToolNames', () => {
  it('names the task tools that are connected', async () => {
    expect(await listStoryToolNames()).toEqual([TOOL_NAME])
  })

  it('names none when no task tool is connected', async () => {
    shortcut.isConfigured.mockResolvedValue(false)

    expect(await listStoryToolNames()).toEqual([])
  })
})

describe('findStoryLink', () => {
  it('recognises the link of a story in the text', async () => {
    const link = await findStoryLink(`Show ${STORY_URL_PREFIX}${STORY_ID}/repeat-an-order on phones`)

    expect(link).toEqual({ tool: TOOL_ID, id: STORY_ID })
  })

  it('finds nothing in a text without a story link', async () => {
    expect(await findStoryLink('Show the cart on phones')).toBeNull()
  })

  it('ignores the links of a task tool that is not connected', async () => {
    shortcut.isConfigured.mockResolvedValue(false)

    expect(await findStoryLink(`${STORY_URL_PREFIX}${STORY_ID}`)).toBeNull()
  })
})

describe('readStory', () => {
  it('reads the title, description and tasks of the story', async () => {
    shortcut.getStory.mockResolvedValue({
      name: STORY_TITLE,
      description: 'From the account page.',
      tasks: [{ description: 'Add a button', complete: true }],
    })

    const story = await readStory(SOURCE)

    expect(story).toEqual({
      title: STORY_TITLE,
      description: 'From the account page.',
      tasks: [{ text: 'Add a button', isDone: true }],
    })
    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, { signal: undefined })
  })

  it('hands the signal to the task tool, so the caller can stop the read', async () => {
    const { signal } = new AbortController()

    shortcut.getStory.mockResolvedValue({ name: STORY_TITLE, description: '', tasks: [] })

    await readStory(SOURCE, { signal })

    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, { signal })
  })

  it('refuses a source of a task tool it does not know', () => {
    expect(() => readStory({ kind: VIDEO_SOURCE_STORY, tool: UNKNOWN_TOOL_ID, id: 1 })).toThrow(
      `No task tool is called "${UNKNOWN_TOOL_ID}".`
    )
  })
})

describe('storyToolName', () => {
  it('names the task tool of a source', () => {
    expect(storyToolName(SOURCE)).toBe(TOOL_NAME)
  })
})

describe('isStoryNotFound', () => {
  it('tells a missing story apart from any other failure', () => {
    expect(isStoryNotFound(SOURCE, { status: 404 })).toBe(true)
    expect(isStoryNotFound(SOURCE, { status: 429 })).toBe(false)
  })
})
