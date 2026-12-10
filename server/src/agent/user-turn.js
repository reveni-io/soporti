import { buildAttachmentsPrompt, buildMentionsNote, buildQuestionPrompt } from './system-prompt.js'
import { PROMPT_SECTION_SEPARATOR } from '../constants.js'

function withMentions(text, mentions) {
  if (mentions.length === 0) return text

  return `${text}\n\n${buildMentionsNote(mentions)}`
}

export function buildUserTurn(message, { commands = [], attachments = [], mentions = [] } = {}) {
  const attachmentsPrompt = buildAttachmentsPrompt(attachments)
  const prefix = commands.map(name => `/${name}`).join(' ')
  const question = withMentions(prefix ? `${prefix} ${message}` : message, mentions)

  if (!attachmentsPrompt) return question

  return [attachmentsPrompt, buildQuestionPrompt(question)].join(PROMPT_SECTION_SEPARATOR)
}
