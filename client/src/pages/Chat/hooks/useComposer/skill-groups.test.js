import { describe, it, expect } from 'vitest'
import { groupSkills, launchableSkills, launchedSkill } from './skill-groups.js'

const USER_SKILLS = [
  { id: 1, name: 'triage-ticket', description: 'Triage a ticket' },
  { id: 2, name: 'refund-reply', description: 'My own refund reply' },
]
const BOT_SKILLS = [{ id: 1, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: 'x' }]

describe('launchableSkills', () => {
  it('puts the skills of the bot first and leaves out a skill of the user with the same name', () => {
    expect(launchableSkills(USER_SKILLS, BOT_SKILLS)).toEqual([
      { id: 1, name: 'refund-reply', description: 'Answer a refund request.', isBotSkill: true },
      { id: 1, name: 'triage-ticket', description: 'Triage a ticket' },
    ])
  })

  it('keeps the skills of the user as they are outside the chat of a bot', () => {
    expect(launchableSkills(USER_SKILLS, [])).toEqual(USER_SKILLS)
  })
})

describe('launchedSkill', () => {
  it('sends a skill of the bot by name and a skill of the user by id', () => {
    expect(launchedSkill({ id: 1, name: 'refund-reply', isBotSkill: true, description: 'x' })).toEqual({
      name: 'refund-reply',
      isBotSkill: true,
    })
    expect(launchedSkill({ id: 1, name: 'triage-ticket', description: 'x' })).toEqual({ id: 1, name: 'triage-ticket' })
  })
})

describe('groupSkills', () => {
  it('titles the two groups when both have skills', () => {
    const skills = launchableSkills(USER_SKILLS, BOT_SKILLS)

    expect(groupSkills(skills).map(group => [group.key, group.title, group.skills.length, group.offset])).toEqual([
      ['bot', "This bot's skills", 1, 0],
      ['user', 'Your skills', 1, 1],
    ])
  })

  it('leaves the title out when there is a single group', () => {
    expect(groupSkills(USER_SKILLS)).toEqual([{ key: 'user', title: null, offset: 0, skills: USER_SKILLS }])
  })

  it('returns no group without skills', () => {
    expect(groupSkills([])).toEqual([])
  })
})
