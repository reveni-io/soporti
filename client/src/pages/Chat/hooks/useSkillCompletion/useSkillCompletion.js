import { groupSkills, launchableSkills } from '../../skill-groups.js'
import { useCaretMenu } from '../useCaretMenu/useCaretMenu.js'

const SKILL_QUERY_RE = /(?:^|[\s([{"'`“‘«])\/([a-z0-9-]*)$/
const SKILL_TAIL_RE = /^[a-z0-9-]*/

function commandText(skill) {
  return `/${skill.name}`
}

export function useSkillCompletion({ skills, value, onChange, textareaRef }) {
  const options = launchableSkills([], skills)

  function findCandidates(query) {
    return options.filter(skill => skill.name.startsWith(query))
  }

  const menu = useCaretMenu({
    value,
    onChange,
    textareaRef,
    queryRe: SKILL_QUERY_RE,
    tailRe: SKILL_TAIL_RE,
    textFor: commandText,
    findCandidates,
  })

  return { ...menu, groups: groupSkills(menu.candidates) }
}
