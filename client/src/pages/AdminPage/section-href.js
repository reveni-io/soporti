import { ROUTES } from '../../router/constants.js'

export function sectionHref(section) {
  return `${ROUTES.ADMIN}/${section.path}`
}
