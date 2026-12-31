import { z } from 'zod'

const LONG_NARRATION = 'The voiceover of these scenes takes longer to say than the scene lasts'
const LONG_NARRATION_HINT = 'Shorten their voiceover or give them more time, then generate the video.'

const NOTICES = [
  {
    field: 'missingImages',
    describe: names => {
      return `Not in the repositories or the attachments, so the video will show the name as text: ${names.join(', ')}. To show the real images, create a new video with them attached.`
    },
  },
  {
    field: 'missingLibraries',
    describe: names => {
      return `Component libraries whose code is not in the repositories, so the video draws their components from how the screens use them: ${names.join(', ')}. To show them as they are, create a new video that also picks their repositories.`
    },
  },
]

export const STORYBOARD_NOTICE_FIELDS = Object.fromEntries(NOTICES.map(notice => [notice.field, z.array(z.string())]))

function uniqueNames(names) {
  return [...new Set(names.map(name => name.trim()).filter(Boolean))]
}

function findUnnamed(names, reply) {
  const text = reply.toLocaleLowerCase()

  return uniqueNames(names).filter(name => !text.includes(name.toLocaleLowerCase()))
}

function describeUnnamed(notice, output) {
  const unnamed = findUnnamed(output[notice.field], output.reply)

  if (unnamed.length === 0) return null

  return notice.describe(unnamed)
}

export function storyboardNotices(output) {
  return Object.fromEntries(NOTICES.map(notice => [notice.field, uniqueNames(output[notice.field])]))
}

export function completeReply(output) {
  const lines = NOTICES.map(notice => describeUnnamed(notice, output))

  return [output.reply.trim(), ...lines].filter(Boolean).join('\n\n')
}

export function describeLongNarrations(names) {
  return `${LONG_NARRATION}, even after giving them the time the other scenes had to spare: ${names.join(', ')}. ${LONG_NARRATION_HINT}`
}

export function describeUnfitNarrations(names) {
  return `${LONG_NARRATION}: ${names.join(', ')}. ${LONG_NARRATION_HINT}`
}
