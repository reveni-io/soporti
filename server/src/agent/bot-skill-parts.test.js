import { describe, it, expect } from 'vitest'
import { botSkillPart, hasBotSkillPart, toBotSkillParts } from './bot-skill-parts.js'

describe('botSkillPart', () => {
  it('builds the part that labels an answer with a skill and what the bot did with it', () => {
    expect(botSkillPart({ name: 'ticket-triage', action: 'used' })).toEqual({
      type: 'bot_skill',
      name: 'ticket-triage',
      action: 'used',
    })
  })
})

describe('hasBotSkillPart', () => {
  it('finds the same skill with the same action among other parts', () => {
    const parts = [{ type: 'text', content: 'ticket-triage' }, botSkillPart({ name: 'ticket-triage', action: 'used' })]

    expect(hasBotSkillPart(parts, { name: 'ticket-triage', action: 'used' })).toBe(true)
    expect(hasBotSkillPart(parts, { name: 'ticket-triage', action: 'updated' })).toBe(false)
    expect(hasBotSkillPart(parts, { name: 'refund-reply', action: 'used' })).toBe(false)
  })
})

describe('toBotSkillParts', () => {
  it('keeps each skill and action once, in the order they first happened', () => {
    const events = [
      { name: 'ticket-triage', action: 'used' },
      { name: 'refund-reply', action: 'saved' },
      { name: 'ticket-triage', action: 'used' },
      { name: 'ticket-triage', action: 'updated' },
    ]

    expect(toBotSkillParts(events)).toEqual([
      { type: 'bot_skill', name: 'ticket-triage', action: 'used' },
      { type: 'bot_skill', name: 'refund-reply', action: 'saved' },
      { type: 'bot_skill', name: 'ticket-triage', action: 'updated' },
    ])
  })
})
