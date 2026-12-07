import { buildAttachmentsPrompt, buildQuestionPrompt } from './system-prompt.js'
import { PROMPT_SECTION_SEPARATOR } from '../constants.js'

export function buildUserTurn(message, { commands = [], attachments = [] } = {}) {
  const attachmentsPrompt = buildAttachmentsPrompt(attachments)
  const prefix = commands.map(name => `/${name}`).join(' ')
  const question = prefix ? `${prefix} ${message}` : message

  if (!attachmentsPrompt) return question

  return [attachmentsPrompt, buildQuestionPrompt(question)].join(PROMPT_SECTION_SEPARATOR)
}
