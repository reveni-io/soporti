import { BOT_SKILL_PART } from '../../../constants.js'

const ACTION_LABELS = {
  used: 'Used skill',
  saved: 'Saved skill',
  updated: 'Changed skill',
  forgotten: 'Forgot skill',
}

const ACTION_WEIGHT = { used: 0, saved: 1, updated: 2, forgotten: 3 }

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
