import {
  BOT_SKILL_FORGOTTEN,
  BOT_SKILL_PART,
  BOT_SKILL_SAVED,
  BOT_SKILL_UPDATED,
  BOT_SKILL_USED,
} from '../../../constants.js'

const ACTION_LABELS = {
  [BOT_SKILL_USED]: 'Used skill',
  [BOT_SKILL_SAVED]: 'Saved skill',
  [BOT_SKILL_UPDATED]: 'Changed skill',
  [BOT_SKILL_FORGOTTEN]: 'Forgot skill',
}

const ACTION_WEIGHT = { [BOT_SKILL_USED]: 0, [BOT_SKILL_SAVED]: 1, [BOT_SKILL_UPDATED]: 2, [BOT_SKILL_FORGOTTEN]: 3 }

function strongerAction(current, next) {
  return ACTION_WEIGHT[next] > ACTION_WEIGHT[current] ? next : current
}

function addLabel(labels, { name, action }) {
  const existing = labels.find(label => label.name === name)
  if (!existing) return [...labels, { name, action }]

  return labels.map(label => (label === existing ? { name, action: strongerAction(label.action, action) } : label))
}

export function botSkillLabels(parts) {
  return parts
    .filter(part => part.type === BOT_SKILL_PART && part.action in ACTION_LABELS)
    .reduce(addLabel, [])
    .map(({ name, action }) => ({ name, text: ACTION_LABELS[action] }))
}
