import { BOT_SKILL_PART } from '../constants.js'

export function botSkillPart({ name, action }) {
  return { type: BOT_SKILL_PART, name, action }
}

export function hasBotSkillPart(parts, { name, action }) {
  return parts.some(part => part.type === BOT_SKILL_PART && part.name === name && part.action === action)
}

export function toBotSkillParts(events) {
  return events.reduce((parts, event) => (hasBotSkillPart(parts, event) ? parts : [...parts, botSkillPart(event)]), [])
}
