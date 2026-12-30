import { randomBytes } from 'node:crypto'
import { FLOW_TEMPLATE_ID_BYTES } from '../constants.js'
import { getConfigValue, setConfigValue } from '../db/app-config.js'

const TEMPLATES_KEY = 'flow_templates'
const PERSONAL_VALUES = {
  zendesk_tickets: { view: null },
  schedule: { timezone: '' },
  bot: { bot: null },
  guard: { guard: null },
  shortcut_story: { team: null },
  approval: { who: '' },
  question: { who: '' },
}

let lastChange = Promise.resolve()

function withoutPersonalValues(block) {
  const cleared = PERSONAL_VALUES[block.type]

  if (!cleared) return block

  return { ...block, values: { ...block.values, ...cleared } }
}

function toTemplate(template) {
  const { graph } = template

  return { ...template, graph: { ...graph, blocks: graph.blocks.map(withoutPersonalValues) } }
}

export async function listFlowTemplates() {
  const templates = (await getConfigValue(TEMPLATES_KEY)) ?? []

  return templates.map(toTemplate)
}

function oneChangeAtATime(change) {
  const result = lastChange.then(change)

  lastChange = result.catch(() => {})

  return result
}

export function addFlowTemplate({ name, about, graph }) {
  return oneChangeAtATime(async () => {
    const template = toTemplate({ id: randomBytes(FLOW_TEMPLATE_ID_BYTES).toString('hex'), name, about, graph })

    await setConfigValue(TEMPLATES_KEY, [...(await listFlowTemplates()), template])

    return template
  })
}

export function removeFlowTemplate(id) {
  return oneChangeAtATime(async () => {
    const templates = await listFlowTemplates()
    const kept = templates.filter(template => template.id !== id)

    if (kept.length === templates.length) return false

    await setConfigValue(TEMPLATES_KEY, kept)

    return true
  })
}
