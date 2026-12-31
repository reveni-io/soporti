import {
  BOT_SKILL_WHEN_TO_USE_MAX_LENGTH,
  MAX_INSTRUCTIONS_LENGTH,
  SKILL_NAME_RE,
  SKILL_NAME_RULE,
} from '../constants.js'
import { parseRequiredText } from './input.js'

const WHITESPACE_RE = /\s+/g

function asText(value) {
  return typeof value === 'string' ? value : ''
}

function parseName(value) {
  const name = asText(value).trim()

  if (!SKILL_NAME_RE.test(name)) return { error: `"${name}" is not a valid skill name: use only ${SKILL_NAME_RULE}.` }

  return { value: name }
}

export function parseBotSkill({ name, whenToUse, instructions } = {}) {
  const parsedName = parseName(name)

  if (parsedName.error) return parsedName

  const parsedWhen = parseRequiredText(asText(whenToUse).replace(WHITESPACE_RE, ' '), {
    label: 'When to use',
    maxLength: BOT_SKILL_WHEN_TO_USE_MAX_LENGTH,
  })

  if (parsedWhen.error) return parsedWhen

  const parsedInstructions = parseRequiredText(instructions, {
    label: 'The text of the instructions',
    maxLength: MAX_INSTRUCTIONS_LENGTH,
  })

  if (parsedInstructions.error) return parsedInstructions

  return { value: { name: parsedName.value, whenToUse: parsedWhen.value, instructions: parsedInstructions.value } }
}
