import { randomBytes } from 'node:crypto'
import { getConfigValue, setConfigValue } from '../db/app-config.js'

const TEMPLATES_KEY = 'flow_templates'
const TEMPLATE_ID_BYTES = 4

export async function listFlowTemplates() {
  return (await getConfigValue(TEMPLATES_KEY)) ?? []
}

export async function addFlowTemplate({ name, about, graph }) {
  const template = { id: randomBytes(TEMPLATE_ID_BYTES).toString('hex'), name, about, graph }

  await setConfigValue(TEMPLATES_KEY, [...(await listFlowTemplates()), template])

  return template
}

export async function removeFlowTemplate(id) {
  const templates = await listFlowTemplates()
  const kept = templates.filter(template => template.id !== id)

  if (kept.length === templates.length) return false

  await setConfigValue(TEMPLATES_KEY, kept)

  return true
}
