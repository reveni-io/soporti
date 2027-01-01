const BOT_GROUP = { key: 'bot', title: "This bot's skills" }
const USER_GROUP = { key: 'user', title: 'Your skills' }

function toBotSkill(skill) {
  return { id: skill.id, name: skill.name, description: skill.whenToUse, isBotSkill: true }
}

export function launchableSkills(skills, botSkills) {
  const botNames = new Set(botSkills.map(skill => skill.name))

  return [...botSkills.map(toBotSkill), ...skills.filter(skill => !botNames.has(skill.name))]
}

export function launchedSkill(skill) {
  if (skill.isBotSkill) return { name: skill.name, isBotSkill: true }

  return { id: skill.id, name: skill.name }
}

function withOffsets(groups) {
  return groups.map((group, index) => {
    const offset = groups.slice(0, index).reduce((total, previous) => total + previous.skills.length, 0)

    return { ...group, offset }
  })
}

export function groupSkills(skills) {
  const groups = [
    { ...BOT_GROUP, skills: skills.filter(skill => skill.isBotSkill) },
    { ...USER_GROUP, skills: skills.filter(skill => !skill.isBotSkill) },
  ].filter(group => group.skills.length > 0)

  if (groups.length > 1) return withOffsets(groups)

  return withOffsets(groups.map(group => ({ ...group, title: null })))
}
