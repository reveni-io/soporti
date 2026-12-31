import { z } from 'zod'

const LONG_NARRATION = 'The voiceover of these scenes takes longer to say than the scene lasts'
const LONG_NARRATION_HINT = 'Shorten their voiceover or give them more time, then generate the video.'
const MISSING_IMAGES_NOTICE = 'Not in the repositories or the attachments, so the video will show the name as text'
const MISSING_IMAGES_HINT = 'To show the real images, attach them to a message in this conversation.'
const MISSING_LIBRARIES_NOTICE =
  'Component libraries whose code is not in the repositories, so the video draws their components from how the screens use them'
const MISSING_LIBRARIES_HINT = 'To show them as they are, add their repositories in the brief.'

const NOTICES = [
  {
    field: 'missingImages',
    describe: names => {
      return `${MISSING_IMAGES_NOTICE}: ${names.join(', ')}. ${MISSING_IMAGES_HINT}`
    },
  },
  {
    field: 'missingLibraries',
    describe: names => {
      return `${MISSING_LIBRARIES_NOTICE}: ${names.join(', ')}. ${MISSING_LIBRARIES_HINT}`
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
