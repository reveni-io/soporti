import {
  buildAttachmentsPrompt,
  buildMentionsNote,
  buildQuestionPrompt,
  buildSkillRequestPrompt,
} from './system-prompt.js'
import { PROMPT_SECTION_SEPARATOR } from '../constants.js'

function withMentions(text, mentions) {
  if (mentions.length === 0) return text

  return `${text}\n\n${buildMentionsNote(mentions)}`
}

function withSkills(text, { skills, botSkills }, message) {
  const skillsPrompt = buildSkillRequestPrompt(skills, message, { botSkills })
  if (!skillsPrompt) return text

  return `${text}${PROMPT_SECTION_SEPARATOR}${skillsPrompt}`
}

export function buildUserTurn(
  message,
  { commands = [], attachments = [], mentions = [], skills = [], botSkills = [] } = {}
) {
  const attachmentsPrompt = buildAttachmentsPrompt(attachments)
  const prefix = commands.map(name => `/${name}`).join(' ')
  const command = withMentions(prefix ? `${prefix} ${message}` : message, mentions)
  const question = withSkills(command, { skills, botSkills }, message)

  if (!attachmentsPrompt) return question

  return [attachmentsPrompt, buildQuestionPrompt(question)].join(PROMPT_SECTION_SEPARATOR)
}
