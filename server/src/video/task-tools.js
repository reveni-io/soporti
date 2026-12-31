import * as shortcut from '../shortcut/client.js'

const SHORTCUT_STORY_LINK_RE = /https?:\/\/app\.shortcut\.com\/[\w.-]+\/story\/(\d{1,9})(?!\d)/i
const NOT_FOUND_STATUS = 404

function findShortcutStoryId(text) {
  const match = SHORTCUT_STORY_LINK_RE.exec(text)

  return match ? Number(match[1]) : null
}

async function readShortcutStory(id, { signal }) {
  const story = await shortcut.getStory(id, { signal })

  return {
    title: story.name,
    description: story.description,
    tasks: story.tasks.map(task => ({ text: task.description, isDone: task.complete })),
  }
}

const TASK_TOOLS = [
  {
    id: 'shortcut',
    name: 'Shortcut',
    isConnected: shortcut.isConfigured,
    findStoryId: findShortcutStoryId,
    readStory: readShortcutStory,
    isNotFound: err => err.status === NOT_FOUND_STATUS,
  },
]

async function listConnectedTools() {
  const connected = await Promise.all(TASK_TOOLS.map(tool => tool.isConnected()))

  return TASK_TOOLS.filter((_tool, index) => connected[index])
}

function toolOf(source) {
  const tool = TASK_TOOLS.find(entry => entry.id === source.tool)

  if (!tool) throw new Error(`No task tool is called "${source.tool}".`)

  return tool
}

export async function listStoryToolNames() {
  return (await listConnectedTools()).map(tool => tool.name)
}

export async function findStoryLink(text) {
  const tools = await listConnectedTools()
  const found = tools.map(tool => ({ tool: tool.id, id: tool.findStoryId(text) })).find(link => link.id !== null)

  return found ?? null
}

export function storyToolName(source) {
  return toolOf(source).name
}

export function readStory(source, { signal } = {}) {
  return toolOf(source).readStory(source.id, { signal })
}

export function isStoryNotFound(source, err) {
  return toolOf(source).isNotFound(err)
}
