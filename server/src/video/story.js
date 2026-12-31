import { isStoryNotFound, readStory, storyToolName } from './task-tools.js'
import { truncateText } from './truncate.js'
import { VIDEO_SOURCE_DESCRIPTION_MAX_LENGTH, VIDEO_SOURCE_STORY } from '../constants.js'

const MAX_TITLE_LENGTH = 200
const MAX_TASKS = 30
const MAX_TASK_LENGTH = 300
const STORY_UNAVAILABLE_ERROR = 'Soporti cannot open that story. Check the link.'
const UNREAD_STORY_NOTE =
  'Soporti could not read the story the idea links to, so it planned from the idea and the code.'

function trimTask(task) {
  return { ...task, text: truncateText(task.text.trim(), MAX_TASK_LENGTH) }
}

function trimStory(story) {
  return {
    title: truncateText(story.title.trim(), MAX_TITLE_LENGTH),
    description: truncateText(story.description.trim(), VIDEO_SOURCE_DESCRIPTION_MAX_LENGTH),
    tasks: story.tasks.slice(0, MAX_TASKS).map(trimTask),
    moreTasks: Math.max(story.tasks.length - MAX_TASKS, 0),
  }
}

export function isStorySource(source) {
  return source?.kind === VIDEO_SOURCE_STORY
}

export async function resolveStory(link, { signal } = {}) {
  const source = { kind: VIDEO_SOURCE_STORY, tool: link.tool, id: link.id }

  try {
    const story = trimStory(await readStory(source, { signal }))

    return { value: source, title: story.title, toolName: storyToolName(source), story }
  } catch (err) {
    if (isStoryNotFound(source, err)) return { error: STORY_UNAVAILABLE_ERROR }

    throw err
  }
}

export function describeUnreadStory(brief, context) {
  if (!isStorySource(brief.source) || context.story) return null

  return UNREAD_STORY_NOTE
}

export async function loadStory(source, { signal } = {}) {
  try {
    return trimStory(await readStory(source, { signal }))
  } catch (err) {
    if (signal?.aborted) return null

    console.error('[videos] Failed to read the story of a video:', `${source.tool}#${source.id}`, err.message)

    return null
  }
}
