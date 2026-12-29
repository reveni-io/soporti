import {
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_MAX_ATTEMPTS,
  SCHEDULE_INPUT_RETRY_HOURS,
  SCHEDULE_INPUT_ZENDESK,
} from '../constants.js'

const LINK_LABEL_RE = /[[\]]/g
const GIVEN_UP_REASONS = {
  [SCHEDULE_INPUT_ZENDESK]: `${SCHEDULE_INPUT_MAX_ATTEMPTS} tries`,
  [SCHEDULE_INPUT_GMAIL]: `${SCHEDULE_INPUT_MAX_ATTEMPTS} tries or ${SCHEDULE_INPUT_RETRY_HOURS} hours of failures`,
}

export function linkTo({ label, url }) {
  const text = label.replace(LINK_LABEL_RE, '')

  return url ? `[${text}](${url})` : text
}

export function givenUpNotice(entries, source) {
  const links = entries.map(linkTo).join(', ')

  return `Given up after ${GIVEN_UP_REASONS[source]}, and not tried again: ${links}.`
}
