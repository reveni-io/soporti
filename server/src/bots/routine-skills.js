import { BOT_SKILL_USED, MAX_SKILLS_PER_REQUEST, SKILL_NAME_RE } from '../constants.js'
import { getBotSkill } from '../db/bot-skills.js'

const SKILL_COMMAND_RE = /(?<=^|[\s([{"'`“‘«])\/([a-z0-9-]+)(?=$|[\s.,;:!?)\]}"'`”’»])/g

export function findSkillCommands(instruction) {
  const names = [...instruction.matchAll(SKILL_COMMAND_RE)]
    .map(match => match[1])
    .filter(name => SKILL_NAME_RE.test(name))

  return [...new Set(names)].slice(0, MAX_SKILLS_PER_REQUEST)
}

export async function loadRoutineSkills({ question, botId, userId }) {
  const names = findSkillCommands(question)
  const found = await Promise.all(names.map(name => getBotSkill(name, { botId, userId })))

  return {
    skills: found.filter(Boolean),
    missing: names.filter((_, index) => !found[index]),
  }
}

function missingSkillLine(name) {
  return `_The routine names /${name}, but this bot has no skill with that name: it may have been forgotten or renamed._`
}

export function describeMissingSkills(missing) {
  return missing.map(name => `\n\n${missingSkillLine(name)}`).join('')
}

export function usedSkillEvents(skills) {
  return skills.map(skill => ({ name: skill.name, action: BOT_SKILL_USED }))
}
