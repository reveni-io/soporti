import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))

const shortcut = await import('../shortcut/client.js')
const { describeUnreadStory, isStorySource, loadStory, resolveStory } = await import('./story.js')
const { VIDEO_SOURCE_DESCRIPTION_MAX_LENGTH, VIDEO_SOURCE_PULL_REQUEST, VIDEO_SOURCE_STORY } =
  await import('../constants.js')

const STORY_ID = 1290
const STORY_TITLE = 'Repeat an order'
const TOOL_ID = 'shortcut'
const TOOL_NAME = 'Shortcut'
const NOT_FOUND_STATUS = 404
const RATE_LIMITED_STATUS = 429
const RATE_LIMITED = 'Too many requests'
const NOT_CONFIGURED = 'Shortcut is not configured'
const SOURCE = { kind: VIDEO_SOURCE_STORY, tool: TOOL_ID, id: STORY_ID }
const BRIEF = { idea: `https://app.shortcut.com/acme/story/${STORY_ID}`, source: SOURCE }
const LONG_DESCRIPTION_LENGTH = 5000
const TASK_COUNT = 35
const MAX_TASKS = 30
const MAX_TITLE_LENGTH = 200
const MAX_TASK_LENGTH = 300
const LONG_TITLE_LENGTH = 500
const LONG_TASK_LENGTH = 1000

function storyFromApi(overrides = {}) {
  return { name: STORY_TITLE, description: '  From the account page.  ', tasks: [], ...overrides }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('isStorySource', () => {
  it('tells a story source apart from any other', () => {
    expect(isStorySource(SOURCE)).toBe(true)
    expect(isStorySource({ kind: VIDEO_SOURCE_PULL_REQUEST })).toBe(false)
    expect(isStorySource(null)).toBe(false)
  })
})

describe('resolveStory', () => {
  it('keeps the reference and returns the title, the tool name and the story', async () => {
    shortcut.getStory.mockResolvedValue(storyFromApi())

    const result = await resolveStory({ tool: TOOL_ID, id: STORY_ID })

    expect(result).toEqual({
      value: SOURCE,
      title: STORY_TITLE,
      toolName: TOOL_NAME,
      story: { title: STORY_TITLE, description: 'From the account page.', tasks: [], moreTasks: 0 },
    })
  })

  it('hands the signal to the task tool, so the caller can stop the read', async () => {
    const { signal } = new AbortController()

    shortcut.getStory.mockResolvedValue(storyFromApi())

    await resolveStory({ tool: TOOL_ID, id: STORY_ID }, { signal })

    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, { signal })
  })

  it('says it cannot open a story that does not exist, without the reason', async () => {
    shortcut.getStory.mockRejectedValue(
      Object.assign(new Error(`Shortcut API failed (${NOT_FOUND_STATUS})`), { status: NOT_FOUND_STATUS })
    )

    expect(await resolveStory({ tool: TOOL_ID, id: STORY_ID })).toEqual({
      error: 'Soporti cannot open that story. Check the link.',
    })
  })

  it('lets any other failure reach the caller', async () => {
    shortcut.getStory.mockRejectedValue(Object.assign(new Error(RATE_LIMITED), { status: RATE_LIMITED_STATUS }))

    await expect(resolveStory({ tool: TOOL_ID, id: STORY_ID })).rejects.toThrow(RATE_LIMITED)
  })
})

describe('loadStory', () => {
  it('cuts a long description and a long task list', async () => {
    const tasks = Array.from({ length: TASK_COUNT }, (_, index) => ({ description: `Task ${index}`, complete: false }))

    shortcut.getStory.mockResolvedValue(storyFromApi({ description: 'a'.repeat(LONG_DESCRIPTION_LENGTH), tasks }))

    const story = await loadStory(SOURCE)

    expect(story.description).toHaveLength(VIDEO_SOURCE_DESCRIPTION_MAX_LENGTH)
    expect(story.description.endsWith('…')).toBe(true)
    expect(story.tasks).toHaveLength(MAX_TASKS)
    expect(story.moreTasks).toBe(TASK_COUNT - MAX_TASKS)
  })

  it('cuts a long title and a long task', async () => {
    shortcut.getStory.mockResolvedValue(
      storyFromApi({
        name: 't'.repeat(LONG_TITLE_LENGTH),
        tasks: [{ description: 'x'.repeat(LONG_TASK_LENGTH), complete: false }],
      })
    )

    const story = await loadStory(SOURCE)

    expect(story.title).toHaveLength(MAX_TITLE_LENGTH)
    expect(story.tasks[0].text).toHaveLength(MAX_TASK_LENGTH)
    expect(story.tasks[0].text.endsWith('…')).toBe(true)
  })

  it('logs the reason and returns nothing when the story cannot be read', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    shortcut.getStory.mockRejectedValue(new Error(NOT_CONFIGURED))

    expect(await loadStory(SOURCE)).toBeNull()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[videos] Failed to read the story of a video:',
      `shortcut#${STORY_ID}`,
      NOT_CONFIGURED
    )

    consoleError.mockRestore()
  })

  it('hands the signal to the task tool and logs nothing when the read is stopped', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const controller = new AbortController()

    shortcut.getStory.mockImplementation(() => {
      controller.abort()

      return Promise.reject(controller.signal.reason)
    })

    expect(await loadStory(SOURCE, { signal: controller.signal })).toBeNull()
    expect(shortcut.getStory).toHaveBeenCalledTimes(1)
    expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, { signal: controller.signal })
    expect(consoleError).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })
})

describe('describeUnreadStory', () => {
  it('says the story could not be read only when it was not', () => {
    expect(describeUnreadStory(BRIEF, { story: null })).toBe(
      'Soporti could not read the story the idea links to, so it planned from the idea and the code.'
    )
    expect(describeUnreadStory(BRIEF, { story: { title: STORY_TITLE } })).toBeNull()
    expect(describeUnreadStory({ idea: 'The cart', source: null }, null)).toBeNull()
  })
})
