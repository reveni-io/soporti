import { SCHEDULE_INPUT_MAX_ATTEMPTS, SCHEDULE_INPUT_RETRY_HOURS } from '../constants.js'

const LINK_LABEL_RE = /[[\]]/g

export function linkTo({ label, url }) {
  const text = label.replace(LINK_LABEL_RE, '')

  return url ? `[${text}](${url})` : text
}

export function givenUpNotice(entries) {
  const links = entries.map(linkTo).join(', ')

  return `Given up after ${SCHEDULE_INPUT_MAX_ATTEMPTS} tries or ${SCHEDULE_INPUT_RETRY_HOURS} hours of failures, and not tried again: ${links}.`
}
